import { ConflictException } from '@nestjs/common';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentsService } from './payments.service';

describe('PaymentsService simulated payment', () => {
  const organizationId = 'org-1';
  const userId = 'user-1';
  const orderId = 'order-1';
  let tx: {
    $queryRaw: jest.Mock;
    order: {
      findFirst: jest.Mock;
      update: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    payment: { create: jest.Mock; update: jest.Mock };
    auditLog: { create: jest.Mock };
  };
  let prisma: {
    payment: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let cache: { invalidate: jest.Mock };
  let service: PaymentsService;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: orderId }]),
      order: {
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        findUniqueOrThrow: jest.fn(),
      },
      payment: {
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = {
      payment: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(
        (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    };
    cache = { invalidate: jest.fn().mockResolvedValue(undefined) };
    service = new PaymentsService(
      prisma as unknown as PrismaService,
      cache as unknown as DashboardCacheService,
    );
  });

  it('captures one payment and advances the order in a transaction', async () => {
    tx.order.findFirst.mockResolvedValue({
      id: orderId,
      organizationId,
      status: 'CONFIRMED',
      total: '12.50',
      items: [],
      payment: null,
    });
    const paidOrder = {
      id: orderId,
      status: 'PAID',
      payment: { status: 'CAPTURED', provider: 'SIMULATED' },
    };
    tx.order.findUniqueOrThrow.mockResolvedValue(paidOrder);

    await expect(
      service.simulatePayment(organizationId, userId, orderId, 'retry-123'),
    ).resolves.toBe(paidOrder);

    expect(tx.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId,
        provider: 'SIMULATED',
        status: 'CAPTURED',
        idempotencyKey: 'retry-123',
      }),
    });
    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { status: 'PAID' },
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(cache.invalidate).toHaveBeenCalledWith(organizationId);
  });

  it('returns the original capture when the idempotency key is replayed', async () => {
    const paidOrder = {
      id: orderId,
      organizationId,
      status: 'PAID',
      items: [],
      payment: {
        status: 'CAPTURED',
        provider: 'SIMULATED',
        idempotencyKey: 'retry-123',
      },
    };
    prisma.payment.findUnique.mockResolvedValue({
      orderId,
      order: { organizationId },
    });
    tx.order.findFirst.mockResolvedValue(paidOrder);

    await expect(
      service.simulatePayment(organizationId, userId, orderId, 'retry-123'),
    ).resolves.toBe(paidOrder);

    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('rejects reuse of an idempotency key for another order', async () => {
    prisma.payment.findUnique.mockResolvedValue({
      orderId: 'another-order',
      order: { organizationId },
    });

    await expect(
      service.simulatePayment(organizationId, userId, orderId, 'retry-123'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
