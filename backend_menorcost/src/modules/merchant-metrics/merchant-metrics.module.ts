import { Module } from '@nestjs/common';
import { MerchantMetricsController } from './merchant-metrics.controller.js';
import { MerchantMetricsService } from './merchant-metrics.service.js';

@Module({
  controllers: [MerchantMetricsController],
  providers: [MerchantMetricsService],
})
export class MerchantMetricsModule {}
