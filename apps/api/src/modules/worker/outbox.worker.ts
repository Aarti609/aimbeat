import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Kafka, logLevel } from 'kafkajs';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';

@Injectable()
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxWorker.name);
  private timer?: NodeJS.Timeout;
  private consumerStarted = false;
  private readonly kafka = new Kafka({
    clientId: 'aimbeat-api',
    brokers: (process.env.KAFKA_BROKERS || 'localhost:9092')
      .split(',')
      .map((broker) => broker.trim()),
    logLevel: logLevel.ERROR,
  });

  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async onModuleInit() {
    this.timer = setInterval(() => void this.publishOutbox(), 5000);
    await this.startConsumer();
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async publishOutbox() {
    try {
      const producer = this.kafka.producer();
      await producer.connect();
      const events = await this.prisma.outboxEvent.findMany({
        where: { publishedAt: null },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      for (const event of events) {
        await producer.send({
          topic: 'order.confirmed',
          messages: [
            {
              key: event.orderId,
              value: JSON.stringify({
                eventId: event.id,
                eventType: event.eventType,
                schemaVersion: 1,
                organizationId: event.organizationId,
                orderId: event.orderId,
                payload: event.payload,
                occurredAt: event.createdAt.toISOString(),
              }),
            },
          ],
        });
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { publishedAt: new Date() },
        });
      }
      await producer.disconnect();
    } catch (error) {
      this.logger.warn(
        `Kafka unavailable or outbox publish failed: ${(error as Error).message}`,
      );
    }
  }

  private async startConsumer() {
    if (this.consumerStarted) return;
    this.consumerStarted = true;
    try {
      const consumer = this.kafka.consumer({
        groupId: 'aimbeat-order-activity',
      });
      await consumer.connect();
      await consumer.subscribe({
        topic: 'order.confirmed',
        fromBeginning: false,
      });
      await consumer.run({
        eachMessage: async ({ message }) => {
          try {
            if (!message.value) return;
            const event = JSON.parse(message.value.toString()) as {
              eventId: string;
              organizationId: string;
              orderId: string;
              payload: Record<string, unknown>;
              schemaVersion: number;
            };
            if (event.schemaVersion !== 1) return;

            const created = await this.prisma.$transaction(async (tx) => {
              const processed = await tx.processedEvent.createMany({
                data: [{ eventId: event.eventId }],
                skipDuplicates: true,
              });
              if (processed.count === 0) return false;
              await tx.notification.create({
                data: {
                  organizationId: event.organizationId,
                  type: 'ORDER_CONFIRMED',
                  title: 'Order confirmed',
                  message: `Order ${event.orderId} was confirmed`,
                  entityId: event.orderId,
                },
              });
              return true;
            });
            if (created) {
              await this.dashboardCache.invalidate(event.organizationId);
            }
          } catch (error) {
            this.logger.error(
              `Poison or retryable event: ${(error as Error).message}`,
            );
            throw error;
          }
        },
      });
    } catch (error) {
      this.consumerStarted = false;
      this.logger.warn(
        `Kafka consumer unavailable: ${(error as Error).message}`,
      );
      setTimeout(() => void this.startConsumer(), 15000);
    }
  }
}
