
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardCacheService } from '../dashboard/dashboard-cache.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardCache: DashboardCacheService,
  ) {}

  async create(organizationId: string, userId: string, dto: CreateCustomerDto) {
    const customer = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          organizationId,
          name: dto.name.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          phone: dto.phone?.trim() || null,
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId: created.id,
        },
      });
      return created;
    });
    await this.dashboardCache.invalidate(organizationId);
    return customer;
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
              { email: { contains: search.trim(), mode: 'insensitive' as const } },
              { phone: { contains: search.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.customer.count({ where }),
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
    const customer = await this.prisma.customer.findFirst({
      where: {
        id,
        organizationId,
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return customer;
  }

  async update(
    organizationId: string,
    userId: string,
    id: string,
    dto: UpdateCustomerDto,
  ) {
    await this.findOne(organizationId, id);

    const customer = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id },
        data: {
          ...(dto.name !== undefined && { name: dto.name.trim() }),
          ...(dto.email !== undefined && {
            email: dto.email.trim().toLowerCase() || null,
          }),
          ...(dto.phone !== undefined && {
            phone: dto.phone.trim() || null,
          }),
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'CUSTOMER_UPDATED',
          entityType: 'CUSTOMER',
          entityId: id,
        },
      });
      return updated;
    });
    await this.dashboardCache.invalidate(organizationId);
    return customer;
  }

  async remove(organizationId: string, userId: string, id: string) {
    await this.findOne(organizationId, id);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.customer.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: userId,
            action: 'CUSTOMER_DELETED',
            entityType: 'CUSTOMER',
            entityId: id,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'This customer cannot be deleted because it has existing orders',
        );
      }
      throw error;
    }
    await this.dashboardCache.invalidate(organizationId);

    return {
      success: true,
      message: 'Customer deleted successfully',
    };
  }
}
