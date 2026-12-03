
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @Auth(Role.OWNER, Role.SALES)
  create(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomerDto,
  ) {
    return this.customersService.create(organizationId, user.userId, dto);
  }

  @Get()
  @Auth()
  findAll(
    @CurrentTenant() organizationId: string,
    @Query('search') search?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.customersService.findAll(
      organizationId,
      search,
      Number(page),
      Number(limit),
    );
  }

  @Get(':id')
  @Auth()
  findOne(
    @CurrentTenant() organizationId: string,
    @Param('id') id: string,
  ) {
    return this.customersService.findOne(organizationId, id);
  }

  @Patch(':id')
  @Auth(Role.OWNER, Role.SALES)
  update(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.update(organizationId, user.userId, id, dto);
  }

  @Delete(':id')
  @Auth(Role.OWNER)
  remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.customersService.remove(organizationId, user.userId, id);
  }
}
