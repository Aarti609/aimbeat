import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { DashboardCacheService } from './dashboard-cache.service';
import { DashboardService } from './dashboard.service';

@Module({
  controllers: [DashboardController],
  providers: [DashboardService, DashboardCacheService],
  exports: [DashboardCacheService],
})
export class DashboardModule {}
