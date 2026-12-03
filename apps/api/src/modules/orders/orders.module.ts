
import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [DashboardModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
