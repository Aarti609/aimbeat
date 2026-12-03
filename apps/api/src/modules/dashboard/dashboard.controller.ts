import { Controller, Get } from '@nestjs/common';
import { Auth } from '../auth/auth.decorator';
import { CurrentTenant } from '../tenant/current-tenant.decorator';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @Auth()
  get(@CurrentTenant() organizationId: string) {
    return this.dashboardService.get(organizationId);
  }
}
