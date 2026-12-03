
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async create(organizationId: string, userId: string, dto: CreateProductDto) {
    try {
      const product = await this.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            organizationId,
            sku: dto.sku.trim().toUpperCase(),
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            price: new Prisma.Decimal(dto.price),
            availableStock: dto.availableStock,
            reservedStock: 0,
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PRODUCT_CREATED',
            entityType: 'PRODUCT',
            entityId: created.id,
          },
        });
        return created;
      });
      await this.dashboardCache.invalidate(organizationId);
      return product;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A product with this SKU already exists in your organization',
        );
      }
      throw error;
    }
  }

  async findAll(
    organizationId: string,
    search?: string,
    page = 1,
    limit = 20,
  ) {
    const safePage = Number.isInteger(page) && page > 0 ? page : 1;
    const safeLimit =
      Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 20;
    const where = {
      organizationId,
      ...(search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' as const } },
              { sku: { contains: search.trim(), mode: 'insensitive' as const } },
              { description: { contains: search.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return {
      items,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    };
  }

  async findOne(organizationId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  async update(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateProductDto,
  ) {
    await this.findOne(organizationId, id);

    try {
      const product = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.product.update({
          where: { id },
          data: {
            ...(dto.sku !== undefined && {
              sku: dto.sku.trim().toUpperCase(),
            }),
            ...(dto.name !== undefined && {
              name: dto.name.trim(),
            }),
            ...(dto.description !== undefined && {
              description: dto.description.trim() || null,
            }),
            ...(dto.price !== undefined && {
              price: new Prisma.Decimal(dto.price),
            }),
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PRODUCT_UPDATED',
            entityType: 'PRODUCT',
            entityId: id,
          },
        });
        return updated;
      });
      await this.dashboardCache.invalidate(organizationId);
      return product;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A product with this SKU already exists in your organization',
        );
      }
      throw error;
    }
  }

  async remove(organizationId: string, userId: string, id: string) {
    await this.findOne(organizationId, id);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.product.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'PRODUCT_DELETED',
            entityType: 'PRODUCT',
            entityId: id,
          },
        });
      });
      await this.dashboardCache.invalidate(organizationId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'This product cannot be deleted because it is used in existing orders',
        );
      }
      throw error;
    }

    return {
      success: true,
      message: 'Product deleted successfully',
    };
  }
}
