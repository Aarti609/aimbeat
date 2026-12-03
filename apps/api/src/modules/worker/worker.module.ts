import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { OutboxWorker } from './outbox.worker';

@Module({
  imports: [DashboardModule],
  providers: [OutboxWorker],
})
export class WorkerModule {}
