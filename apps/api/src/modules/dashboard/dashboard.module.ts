import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { WorkforceLiveService } from './workforce-live.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [DashboardController],
  providers: [DashboardService, WorkforceLiveService],
  exports: [WorkforceLiveService],
})
export class DashboardModule {}
