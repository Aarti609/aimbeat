
import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [DashboardModule],
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
