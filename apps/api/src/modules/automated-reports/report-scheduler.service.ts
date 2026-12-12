import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AutomatedReportsService } from './automated-reports.service';

@Injectable()
export class ReportSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReportSchedulerService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private reports: AutomatedReportsService) {}

  onModuleInit() {
    // Check every 20s so HH:mm IST matches are not missed.
    this.timer = setInterval(() => {
      void this.reports.runScheduledIfDue().catch((err) => {
        this.logger.error(
          `Scheduler tick failed: ${err instanceof Error ? err.message : err}`,
        );
      });
    }, 20_000);
    this.logger.log('Automated report scheduler started (Asia/Kolkata)');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
