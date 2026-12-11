import { Module } from '@nestjs/common';
import { KpisService } from './kpis.service';
import { KpiDashboardService } from './kpi-dashboard.service';
import { KpisController } from './kpis.controller';

@Module({
  controllers: [KpisController],
  providers: [KpisService, KpiDashboardService],
})
export class KpisModule {}
