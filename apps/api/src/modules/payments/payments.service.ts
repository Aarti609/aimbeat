import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async createCheckout(
    organizationId: string,
    userId: string,
    orderId: string,
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, organizationId },
      include: { payment: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'CONFIRMED') {
      throw new BadRequestException('Only confirmed orders can be paid');
    }
    if (order.payment?.status === 'CAPTURED') {
      throw new BadRequestException('Order is already paid');
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret || keyId.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay test credentials are not configured');
    }

    const amountPaise = new Prisma.Decimal(order.total).mul(100).toDecimalPlaces(0).toString();
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        amount: Number(amountPaise),
        currency: 'INR',
        receipt: orderId,
        notes: { organizationId, orderId },
      }),
    });
    if (!response.ok) {
      throw new BadRequestException('Payment gateway rejected the order');
    }
    const gatewayOrder = (await response.json()) as {
      id: string;
      amount: number;
      currency: string;
    };
    if (
      gatewayOrder.amount !== Number(amountPaise) ||
      gatewayOrder.currency !== 'INR'
    ) {
      throw new BadRequestException('Gateway order amount or currency mismatch');
    }

    const payment = await this.prisma.payment.upsert({
      where: { orderId },
      update: { providerOrderId: gatewayOrder.id, amount: order.total, status: 'PENDING' },
      create: {
        orderId,
        provider: 'RAZORPAY',
        providerOrderId: gatewayOrder.id,
        amount: order.total,
        currency: 'INR',
        status: 'PENDING',
      },
    });
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorUserId: userId,
        action: 'PAYMENT_CHECKOUT_CREATED',
        entityType: 'PAYMENT',
        entityId: payment.id,
      },
    });

    return {
      gatewayOrderId: gatewayOrder.id,
      amount: Number(amountPaise),
      currency: 'INR',
      keyId,
    };
  }

  async simulatePayment(
    organizationId: string,
    userId: string,
    orderId: string,
    idempotencyKey?: string,
  ) {
    const key = idempotencyKey?.trim() || `simulated-payment-${orderId}`;
    if (key.length > 255) {
      throw new BadRequestException('Idempotency key is too long');
    }

    const keyedPayment = await this.prisma.payment.findUnique({
      where: { idempotencyKey: key },
      select: {
        orderId: true,
        order: { select: { organizationId: true } },
      },
    });
    if (
      keyedPayment &&
      (keyedPayment.orderId !== orderId ||
        keyedPayment.order.organizationId !== organizationId)
    ) {
      throw new ConflictException(
        'This idempotency key has already been used',
      );
    }

    try {
      const order = await this.prisma.$transaction(async (tx) => {
        const lockedOrders = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Order"
          WHERE "id" = ${orderId}::uuid
            AND "organizationId" = ${organizationId}::uuid
          FOR UPDATE
        `;
        if (lockedOrders.length === 0) {
          throw new NotFoundException('Order not found');
        }

        const current = await tx.order.findFirst({
          where: { id: orderId, organizationId },
          include: { items: true, payment: true },
        });
        if (!current) throw new NotFoundException('Order not found');

        if (
          current.payment?.provider === 'SIMULATED' &&
          current.payment.idempotencyKey === key &&
          (current.payment.status === 'CAPTURED' ||
            current.payment.status === 'REFUNDED')
        ) {
          return current;
        }
        if (current.status !== 'CONFIRMED') {
          throw new BadRequestException(
            'Only confirmed orders can be paid',
          );
        }
        if (current.payment && current.payment.provider !== 'SIMULATED') {
          throw new BadRequestException(
            'This order already has an external payment in progress',
          );
        }
        if (current.payment?.status === 'CAPTURED') {
          throw new ConflictException('This order has already been paid');
        }

        const paymentData = {
          provider: 'SIMULATED',
          providerPaymentId: `simulated_${orderId}`,
          amount: current.total,
          currency: 'INR',
          status: 'CAPTURED' as const,
          idempotencyKey: key,
        };
        if (current.payment) {
          await tx.payment.update({
            where: { id: current.payment.id },
            data: paymentData,
          });
        } else {
          await tx.payment.create({
            data: { orderId, ...paymentData },
          });
        }
        await tx.order.update({
          where: { id: orderId },
          data: { status: 'PAID' },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PAYMENT_SIMULATED',
            entityType: 'ORDER',
            entityId: orderId,
          },
        });
        return tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: { items: true, payment: true },
        });
      });

      await this.dashboardCache.invalidate(organizationId);
      return order;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This idempotency key has already been used',
        );
      }
      throw error;
    }
  }

  verifySignature(
    payload: string,
    signature: string | undefined,
    secret: string,
  ) {
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    const supplied = Buffer.from(signature, 'hex');
    const calculated = Buffer.from(expected, 'hex');
    return (
      supplied.length === calculated.length &&
      timingSafeEqual(supplied, calculated)
    );
  }

  async verifyCheckout(
    organizationId: string,
    userId: string,
    body: {
      orderId: string;
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    },
  ) {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret || secret.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay secret is not configured');
    }
    const payload = `${body.razorpay_order_id}|${body.razorpay_payment_id}`;
    if (!this.verifySignature(payload, body.razorpay_signature, secret)) {
      throw new BadRequestException('Invalid Razorpay signature');
    }
    const keyId = process.env.RAZORPAY_KEY_ID;
    if (!keyId || keyId.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay key is not configured');
    }
    const gatewayResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(body.razorpay_payment_id)}`,
      {
        headers: {
          authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
        },
      },
    );
    if (!gatewayResponse.ok) {
      throw new BadRequestException('Unable to verify payment with gateway');
    }
    const gatewayPayment = (await gatewayResponse.json()) as {
      order_id: string;
      status: string;
      amount: number;
      currency: string;
    };
    if (
      gatewayPayment.order_id !== body.razorpay_order_id ||
      gatewayPayment.status !== 'captured'
    ) {
      throw new BadRequestException('Gateway payment is not captured for this order');
    }

    const order = await this.prisma.$transaction(async (tx) => {
      const lockedOrder = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${body.orderId}::uuid
          AND "organizationId" = ${organizationId}::uuid
        FOR UPDATE
      `;
      if (lockedOrder.length === 0) {
        throw new NotFoundException('Order not found');
      }
      const order = await tx.order.findFirst({
        where: { id: body.orderId, organizationId },
        include: { payment: true },
      });
      if (!order || !order.payment) throw new NotFoundException('Payment not found');
      if (order.payment.providerOrderId !== body.razorpay_order_id) {
        throw new BadRequestException('Gateway order ID mismatch');
      }
      if (
        gatewayPayment.amount !==
          new Prisma.Decimal(order.payment.amount).mul(100).toNumber() ||
        gatewayPayment.currency !== order.payment.currency
      ) {
        throw new BadRequestException('Gateway payment amount or currency mismatch');
      }
      if (order.payment.status === 'CAPTURED') return order;
      if (order.status !== 'CONFIRMED') {
        throw new BadRequestException('Order is no longer awaiting payment');
      }

      const payment = await tx.payment.update({
        where: { id: order.payment.id },
        data: {
          providerPaymentId: body.razorpay_payment_id,
          status: 'CAPTURED',
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'PAID' },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'PAYMENT_CAPTURED',
          entityType: 'PAYMENT',
          entityId: payment.id,
        },
      });
      return tx.order.findUnique({
        where: { id: order.id },
        include: { items: true, payment: true },
      });
    });
    await this.dashboardCache.invalidate(organizationId);
    return order;
  }

  async processWebhook(signature: string | undefined, rawBody: unknown) {
    const secret =
      process.env.RAZORPAY_WEBHOOK_SECRET ||
      process.env.RAZORPAY_KEY_SECRET;
    if (!secret || secret.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay secret is not configured');
    }
    const bodyText =
      Buffer.isBuffer(rawBody)
        ? rawBody.toString('utf8')
        : typeof rawBody === 'string'
          ? rawBody
          : JSON.stringify(rawBody ?? {});
    if (!this.verifySignature(bodyText, signature, secret)) {
      throw new BadRequestException('Invalid Razorpay webhook signature');
    }
    let event: {
      event?: string;
      payload?: {
        payment?: { entity?: Record<string, unknown> };
        refund?: { entity?: Record<string, unknown> };
      };
    };
    try {
      event = JSON.parse(bodyText);
    } catch {
      throw new BadRequestException('Invalid webhook JSON body');
    }
    const paymentEntity = event.payload?.payment?.entity;
    const refundEntity = event.payload?.refund?.entity;
    if (event.event === 'payment.captured' && paymentEntity) {
      const paymentId = String(paymentEntity.id || '');
      const orderId = String(paymentEntity.order_id || '');
      if (!paymentId || !orderId) {
        throw new BadRequestException('Payment webhook is missing identifiers');
      }
      await this.prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { providerOrderId: orderId },
          include: { order: true },
        });
        if (!payment) return;
        const lockedOrder = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "Order"
          WHERE "id" = ${payment.orderId}::uuid
          FOR UPDATE
        `;
        if (lockedOrder.length === 0) return;
        const currentOrder = await tx.order.findUnique({
          where: { id: payment.orderId },
        });
        if (!currentOrder) return;
        if (
          currentOrder.status !== 'CONFIRMED' &&
          currentOrder.status !== 'PAID'
        ) {
          throw new BadRequestException(
            'Captured payment belongs to an order that is not payable',
          );
        }
        if (
          payment.amount.toFixed(2) !==
          (Number(paymentEntity.amount || 0) / 100).toFixed(2)
        ) {
          throw new BadRequestException('Webhook amount mismatch');
        }
        if (String(paymentEntity.currency || 'INR') !== payment.currency) {
          throw new BadRequestException('Webhook currency mismatch');
        }
        if (payment.status === 'CAPTURED') return;
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            providerPaymentId: paymentId,
            status: 'CAPTURED',
          },
        });
        await tx.order.update({
          where: { id: payment.orderId },
          data: { status: 'PAID' },
        });
      });
      const payment = await this.prisma.payment.findUnique({
        where: { providerOrderId: orderId },
        select: { order: { select: { organizationId: true } } },
      });
      if (payment) {
        await this.dashboardCache.invalidate(payment.order.organizationId);
      }
    }
    if (
      refundEntity?.id &&
      (event.event === 'refund.processed' ||
        event.event === 'payment.refunded')
    ) {
      await this.prisma.payment.updateMany({
        where: {
          providerPaymentId: String(refundEntity.payment_id || ''),
          providerRefundId: null,
          status: { in: ['CAPTURED', 'REFUND_PENDING'] },
        },
        data: {
          providerRefundId: String(refundEntity.id),
          refundAmount: new Prisma.Decimal(
            Number(refundEntity.amount || 0) / 100,
          ),
          status: 'REFUNDED',
          refundedAt: new Date(),
        },
      });
      const payment = await this.prisma.payment.findUnique({
        where: { providerPaymentId: String(refundEntity.payment_id || '') },
        select: { order: { select: { organizationId: true } } },
      });
      if (payment) {
        await this.dashboardCache.invalidate(payment.order.organizationId);
      }
    }
    return { success: true, received: true };
  }

  async refund(
    organizationId: string,
    userId: string,
    orderId: string,
  ) {
    const payment = await this.prisma.payment.findFirst({
      where: { order: { id: orderId, organizationId } },
      include: { order: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (
      (payment.status !== 'CAPTURED' &&
        payment.status !== 'REFUND_PENDING') ||
      !payment.providerPaymentId
    ) {
      throw new BadRequestException('Only captured payments can be refunded');
    }
    if (payment.providerRefundId) {
      throw new BadRequestException('Payment has already been refunded');
    }
    if (payment.provider === 'SIMULATED') {
      const refund = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT "id"
          FROM "Payment"
          WHERE "id" = ${payment.id}::uuid
          FOR UPDATE
        `;
        const current = await tx.payment.findUnique({
          where: { id: payment.id },
        });
        if (!current || current.status !== 'CAPTURED') {
          throw new BadRequestException(
            'This simulated payment is no longer refundable',
          );
        }
        const updated = await tx.payment.update({
          where: { id: current.id },
          data: {
            providerRefundId: `simulated_refund_${current.id}`,
            refundAmount: current.amount,
            status: 'REFUNDED',
            refundedAt: new Date(),
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PAYMENT_REFUNDED',
            entityType: 'PAYMENT',
            entityId: current.id,
          },
        });
        return updated;
      });
      await this.dashboardCache.invalidate(organizationId);
      return {
        success: true,
        refundId: refund.providerRefundId,
        status: refund.status,
      };
    }
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret || keyId.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay test credentials are not configured');
    }
    const amountPaise = new Prisma.Decimal(payment.amount)
      .mul(100)
      .toDecimalPlaces(0)
      .toString();
    const idempotencyKey = payment.idempotencyKey || `refund-${payment.id}`;
    if (payment.status === 'CAPTURED') {
      const claimed = await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'CAPTURED', providerRefundId: null },
        data: {
          status: 'REFUND_PENDING',
          idempotencyKey,
          refundAmount: payment.amount,
        },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Payment refund is already in progress');
      }
    } else if (payment.providerRefundId) {
      throw new BadRequestException('Payment refund is already processing');
    }
    let response: Response;
    try {
      response = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.providerPaymentId)}/refund`,
        {
          method: 'POST',
          headers: {
            authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
            'content-type': 'application/json',
            'X-Razorpay-Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({ amount: Number(amountPaise), speed: 'normal' }),
        },
      );
    } catch (error) {
      throw error;
    }
    if (!response.ok) {
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'REFUND_PENDING' },
        data: { status: 'CAPTURED', refundAmount: null },
      });
      throw new BadRequestException('Refund request failed');
    }
    const refund = (await response.json()) as {
      id: string;
      amount: number;
      status: string;
    };
    const processed = refund.status === 'processed';
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          providerRefundId: refund.id,
          refundAmount: new Prisma.Decimal(refund.amount / 100),
          status: processed ? 'REFUNDED' : 'REFUND_PENDING',
          refundedAt: processed ? new Date() : null,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'PAYMENT_REFUNDED',
          entityType: 'PAYMENT',
          entityId: payment.id,
        },
      });
    });
    await this.dashboardCache.invalidate(organizationId);
    return {
      success: true,
      refundId: refund.id,
      status: processed ? 'REFUNDED' : 'REFUND_PENDING',
    };
  }

  async reconcilePending(
    organizationId: string,
    userId: string,
  ) {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret || keyId.includes('replace')) {
      throw new ServiceUnavailableException('Razorpay test credentials are not configured');
    }
    const payments = await this.prisma.payment.findMany({
      where: {
        status: 'PENDING',
        order: { organizationId },
      },
    });
    let reconciled = 0;
    for (const payment of payments) {
      if (!payment.providerOrderId) continue;
      const response = await fetch(
        `https://api.razorpay.com/v1/orders/${payment.providerOrderId}/payments`,
        {
          headers: {
            authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          },
        },
      );
      if (!response.ok) continue;
      const result = (await response.json()) as {
        items?: Array<{ id: string; status: string; amount: number; currency: string }>;
      };
      const captured = result.items?.find((item) => item.status === 'captured');
      if (
        !captured ||
        captured.amount !==
          new Prisma.Decimal(payment.amount).mul(100).toNumber()
      ) continue;
      await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            providerPaymentId: captured.id,
            status: 'CAPTURED',
          },
        });
        await tx.order.update({
          where: { id: payment.orderId },
          data: { status: 'PAID' },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PAYMENT_RECONCILED',
            entityType: 'PAYMENT',
            entityId: payment.id,
          },
        });
      });
      reconciled++;
    }
    if (reconciled > 0) {
      await this.dashboardCache.invalidate(organizationId);
    }
    return { success: true, reconciled };
  }
}
