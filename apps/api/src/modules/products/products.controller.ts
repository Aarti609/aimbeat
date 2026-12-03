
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
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @Auth(Role.OWNER, Role.INVENTORY)
  create(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(organizationId, user.userId, dto);
  }

  @Get()
  @Auth()
  findAll(
    @CurrentTenant() organizationId: string,
    @Query('search') search?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    return this.productsService.findAll(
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
    return this.productsService.findOne(organizationId, id);
  }

  @Patch(':id')
  @Auth(Role.OWNER, Role.INVENTORY)
  update(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(organizationId, user.userId, id, dto);
  }

  @Delete(':id')
  @Auth(Role.OWNER)
  remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.productsService.remove(organizationId, user.userId, id);
  }
}
