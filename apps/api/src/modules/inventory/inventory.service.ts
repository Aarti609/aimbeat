
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async adjustStock(
    organizationId: string,
    userId: string,
    productId: string,
    dto: AdjustStockDto,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Lock the product row to prevent concurrent stock adjustments.
      const products = await tx.$queryRaw<
        { id: string; reservedStock: number }[]
      >`
        SELECT "id", "reservedStock"
        FROM "Product"
        WHERE "id" = ${productId}::uuid
          AND "organizationId" = ${organizationId}::uuid
        FOR UPDATE
      `;

      if (products.length === 0) {
        throw new NotFoundException('Product not found');
      }

      // availableStock means sellable, unreserved stock.
      // reservedStock is tracked separately.
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          availableStock: dto.availableStock,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'STOCK_ADJUSTED',
          entityType: 'PRODUCT',
          entityId: productId,
        },
      });

      return {
        success: true,
        message: 'Stock adjusted successfully',
        product,
        reason: dto.reason,
      };
    });
    await this.dashboardCache.invalidate(organizationId);
    return result;
  }
}
