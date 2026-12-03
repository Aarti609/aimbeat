
import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  imports: [DashboardModule],
  controllers: [InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}
