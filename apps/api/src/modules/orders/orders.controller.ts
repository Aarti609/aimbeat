
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/auth.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/current-user.decorator';
import { CurrentTenant } from '../tenant/current-tenant.decorator';
import { ConfirmOrderDto } from './dto/confirm-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @Auth(Role.OWNER, Role.SALES)
  createDraft(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createDraft(
      organizationId,
      user.userId,
      dto,
    );
  }

  @Get()
  @Auth()
  findAll(
    @CurrentTenant() organizationId: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.ordersService.findAll(
      organizationId,
      status,
      search,
      Number(page),
      Number(limit),
    );
  }

  @Get(':id')
  @Auth()
  findOne(
    @CurrentTenant() organizationId: string,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.findOne(organizationId, orderId);
  }

  @Get(':id/invoice')
  @Auth()
  invoice(
    @CurrentTenant() organizationId: string,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.findInvoice(organizationId, orderId);
  }

  @Post(':id/confirm')
  @Auth(Role.OWNER, Role.SALES)
  confirm(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') orderId: string,
    @Body() dto: ConfirmOrderDto,
  ) {
    return this.ordersService.confirmOrder(
      organizationId,
      user.userId,
      orderId,
      dto,
    );
  }

  @Post(':id/cancel')
  @Auth(Role.OWNER, Role.SALES)
  cancel(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.cancelOrder(
      organizationId,
      user.userId,
      orderId,
    );
  }

  @Post(':id/fulfill')
  @Auth(Role.OWNER, Role.INVENTORY)
  fulfill(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.fulfillOrder(
      organizationId,
      user.userId,
      orderId,
    );
  }
}
