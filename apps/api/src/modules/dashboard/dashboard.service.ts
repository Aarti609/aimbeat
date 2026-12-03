import { Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string) {
    const cacheKey = `dashboard:${organizationId}`;
    const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    try {
      await redis.connect();
      const cached = await redis.get(cacheKey);
      if (cached) {
        await redis.quit();
        return JSON.parse(cached);
      }
    } catch {
      // PostgreSQL remains authoritative when Redis is unavailable.
    }

    const [
      orderCount,
      paidRevenue,
      lowStock,
      recentOrders,
      notifications,
    ] = await Promise.all([
      this.prisma.order.count({ where: { organizationId } }),
      this.prisma.payment.aggregate({
        where: {
          order: { organizationId },
          status: 'CAPTURED',
        },
        _sum: { amount: true },
      }),
      this.prisma.product.findMany({
        where: { organizationId, availableStock: { lte: 5 } },
        take: 10,
        orderBy: { availableStock: 'asc' },
      }),
      this.prisma.order.findMany({
        where: { organizationId },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true } }, items: true },
      }),
      this.prisma.notification.findMany({
        where: { organizationId },
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const dashboard = {
      orderCount,
      paidRevenue: paidRevenue._sum.amount?.toString() ?? '0.00',
      lowStock,
      recentOrders,
      notifications,
    };
    try {
      await redis.set(cacheKey, JSON.stringify(dashboard), 'EX', 30);
      await redis.quit();
    } catch {
      redis.disconnect();
    }
    return dashboard;
  }
}
