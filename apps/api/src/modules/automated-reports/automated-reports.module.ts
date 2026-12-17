import { Module } from '@nestjs/common';
import { DashboardModule } from '../dashboard/dashboard.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AutomatedReportsController } from './automated-reports.controller';
import { AutomatedReportsService } from './automated-reports.service';
import { ReportSchedulerService } from './report-scheduler.service';

@Module({
  imports: [AuthModule, DashboardModule, NotificationsModule],
  controllers: [AutomatedReportsController],
  providers: [AutomatedReportsService, ReportSchedulerService],
  exports: [AutomatedReportsService],
})
export class AutomatedReportsModule {}
