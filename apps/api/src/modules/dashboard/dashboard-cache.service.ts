import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class DashboardCacheService {
  private readonly logger = new Logger(DashboardCacheService.name);

  async invalidate(organizationId: string) {
    const redis = new Redis(
      process.env.REDIS_URL || 'redis://localhost:6379',
      {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 1000,
        retryStrategy: () => null,
      },
    );

    try {
      await redis.connect();
      await redis.del(`dashboard:${organizationId}`);
      await redis.quit();
    } catch (error) {
      redis.disconnect();
      this.logger.warn(
        `Dashboard cache invalidation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
