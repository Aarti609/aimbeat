
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  checkHealth() {
    return {
      success: true,
      application: 'Aimbeat Platform API',
      status: 'running',
      timestamp: new Date().toISOString(),
    };
  }
}
