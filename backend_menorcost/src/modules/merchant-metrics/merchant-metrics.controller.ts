import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface.js';
import { MerchantMetricsQueryDto } from './dto/merchant-metrics-query.dto.js';
import { MerchantMetricsService } from './merchant-metrics.service.js';

@Controller('merchant-metrics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COMERCIANTE')
export class MerchantMetricsController {
  constructor(private readonly merchantMetricsService: MerchantMetricsService) {}

  @Get('overview')
  getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MerchantMetricsQueryDto,
  ) {
    return this.merchantMetricsService.getOverview(user.id, query);
  }
}
