
import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [DashboardModule],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsModule {}
