
import {
  Body,
  Controller,
  Param,
  Patch,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/auth.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/current-user.decorator';
import { CurrentTenant } from '../tenant/current-tenant.decorator';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Patch('products/:productId/stock')
  @Auth(Role.OWNER, Role.INVENTORY)
  adjustStock(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.inventoryService.adjustStock(
      organizationId,
      user.userId,
      productId,
      dto,
    );
  }
}
