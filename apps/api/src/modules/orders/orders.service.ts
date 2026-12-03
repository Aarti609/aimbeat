
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { ConfirmOrderDto } from './dto/confirm-order.dto';
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async createDraft(
    organizationId: string,
    userId: string,
    dto: CreateOrderDto,
  ) {
    const order = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: {
          id: dto.customerId,
          organizationId,
        },
        select: { id: true },
      });

      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      const productIds = dto.items.map((item) => item.productId);

      if (new Set(productIds).size !== productIds.length) {
        throw new BadRequestException(
          'A product can only appear once in an order',
        );
      }

      const products = await tx.product.findMany({
        where: {
          id: { in: productIds },
          organizationId,
        },
      });

      if (products.length !== productIds.length) {
        throw new NotFoundException(
          'One or more products were not found in your organization',
        );
      }

      const productMap = new Map(
        products.map((product) => [product.id, product]),
      );

      let subtotal = new Prisma.Decimal(0);

      const orderItems = dto.items.map((item) => {
        const product = productMap.get(item.productId);

        if (!product) {
          throw new NotFoundException('Product not found');
        }

        if (product.availableStock < item.quantity) {
          throw new BadRequestException(
            `Insufficient available stock for ${product.name}`,
          );
        }

        const unitPrice = new Prisma.Decimal(product.price);
        const lineTotal = unitPrice.mul(item.quantity);

        subtotal = subtotal.add(lineTotal);

        return {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: item.quantity,
          unitPrice,
          lineTotal,
        };
      });

      const order = await tx.order.create({
        data: {
          organizationId,
          customerId: customer.id,
          status: 'DRAFT',
          subtotal,
          total: subtotal,
          items: {
            create: orderItems,
          },
        },
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          items: true,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'ORDER_CREATED',
          entityType: 'ORDER',
          entityId: order.id,
        },
      });
      return order;
    });
    await this.dashboardCache.invalidate(organizationId);
    return order;
  }

  async findAll(
    organizationId: string,
    status?: string,
    search?: string,
    page = 1,
    limit = 20,
  ) {
    const safePage = Number.isInteger(page) && page > 0 ? page : 1;
    const safeLimit =
      Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 20;
    const validStatuses = new Set([
      'DRAFT',
      'CONFIRMED',
      'PAID',
      'FULFILLED',
      'CANCELLED',
    ]);
    const where = {
      organizationId,
      ...(status && validStatuses.has(status)
        ? { status: status as OrderStatus }
        : {}),
      ...(search?.trim()
        ? {
            OR: [
              {
                customer: {
                  name: { contains: search.trim(), mode: 'insensitive' as const },
                },
              },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: {
          customer: { select: { id: true, name: true } },
          items: true,
          payment: true,
        },
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      items,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    };
  }

  async findOne(organizationId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        organizationId,
      },
      include: {
        customer: true,
        items: true,
        payment: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return order;
  }

  async findInvoice(organizationId: string, orderId: string) {
    const order = await this.findOne(organizationId, orderId);
    return {
      id: order.id,
      createdAt: order.createdAt,
      status: order.status,
      customer: order.customer,
      items: order.items.map((item) => ({
        id: item.id,
        productName: item.productName,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      subtotal: order.subtotal,
      total: order.total,
      payment: order.payment,
    };
  }

  async confirmOrder(
    organizationId: string,
    userId: string,
    orderId: string,
    dto: ConfirmOrderDto,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Lock the order so it cannot be confirmed concurrently.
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

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      if (order.status !== 'DRAFT') {
        throw new BadRequestException(
          'Only draft orders can be confirmed',
        );
      }

      if (order.items.length === 0) {
        throw new BadRequestException(
          'An order must contain at least one item',
        );
      }

      const productIds = order.items
        .map((item) => item.productId)
        .sort();

      // Lock products in a consistent order to reduce deadlocks.
      const products = await tx.$queryRaw<
        { id: string; availableStock: number }[]
      >`
        SELECT "id", "availableStock"
        FROM "Product"
        WHERE "organizationId" = ${organizationId}::uuid
          AND "id" IN (${Prisma.join(productIds.map((id) => Prisma.sql`${id}::uuid`))})
        ORDER BY "id"
        FOR UPDATE
      `;

      if (products.length !== productIds.length) {
        throw new BadRequestException(
          'One or more order products are no longer available',
        );
      }

      const stockMap = new Map(
        products.map((product) => [product.id, product.availableStock]),
      );

      // Validate all stock before changing anything.
      for (const item of order.items) {
        const availableStock = stockMap.get(item.productId);

        if (
          availableStock === undefined ||
          availableStock < item.quantity
        ) {
          throw new BadRequestException(
            `Insufficient stock for product ${item.productName}`,
          );
        }
      }

      // Reserve stock inside the same transaction.
      for (const item of order.items) {
        const result = await tx.product.updateMany({
          where: {
            id: item.productId,
            organizationId,
            availableStock: { gte: item.quantity },
          },
          data: {
            availableStock: { decrement: item.quantity },
            reservedStock: { increment: item.quantity },
          },
        });

        if (result.count !== 1) {
          throw new BadRequestException(
            `Unable to reserve stock for ${item.productName}`,
          );
        }
      }

      const confirmedOrder = await tx.order.update({
        where: { id: orderId },
        data: { status: 'CONFIRMED' },
        include: { items: true },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'ORDER_CONFIRMED',
          entityType: 'ORDER',
          entityId: orderId,
        },
      });

      // Save the event in the outbox in the same transaction.
      await tx.outboxEvent.create({
        data: {
          organizationId,
          orderId,
          eventType: 'ORDER_CONFIRMED',
          payload: {
            orderId,
            organizationId,
            confirmedBy: userId,
            note: dto.note ?? null,
          },
        },
      });

      return {
        success: true,
        message: 'Order confirmed and stock reserved successfully',
        order: confirmedOrder,
      };
    });
    await this.dashboardCache.invalidate(organizationId);
    return result;
  }

  async cancelOrder(
    organizationId: string,
    userId: string,
    orderId: string,
  ) {
    const order = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${orderId}::uuid
          AND "organizationId" = ${organizationId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Order not found');

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payment: true },
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status !== 'DRAFT' && order.status !== 'CONFIRMED') {
        throw new BadRequestException('Only draft or confirmed unpaid orders can be cancelled');
      }
      if (order.status === 'CONFIRMED') {
        if (order.payment && order.payment.status === 'CAPTURED') {
          throw new BadRequestException('Paid orders cannot be cancelled');
        }
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: {
              availableStock: { increment: item.quantity },
              reservedStock: { decrement: item.quantity },
            },
          });
        }
      }

      const cancelled = await tx.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED' },
        include: { items: true, payment: true },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'ORDER_CANCELLED',
          entityType: 'ORDER',
          entityId: orderId,
        },
      });
      return cancelled;
    });
    await this.dashboardCache.invalidate(organizationId);
    return order;
  }

  async fulfillOrder(
    organizationId: string,
    userId: string,
    orderId: string,
  ) {
    const order = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${orderId}::uuid
          AND "organizationId" = ${organizationId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Order not found');

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, payment: true },
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status !== 'PAID') {
        throw new BadRequestException('Only paid orders can be fulfilled');
      }
      if (!order.payment || order.payment.status !== 'CAPTURED') {
        throw new BadRequestException('A captured payment is required');
      }

      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { reservedStock: { decrement: item.quantity } },
        });
      }

      const fulfilled = await tx.order.update({
        where: { id: orderId },
        data: { status: 'FULFILLED' },
        include: { items: true, payment: true },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'ORDER_FULFILLED',
          entityType: 'ORDER',
          entityId: orderId,
        },
      });
      return fulfilled;
    });
    await this.dashboardCache.invalidate(organizationId);
    return order;
  }

}
