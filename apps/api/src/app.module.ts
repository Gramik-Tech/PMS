import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { AgentModule } from './modules/agent/agent.module';
import { ReportsModule } from './modules/reports/reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { StorageModule } from './modules/storage/storage.module';
import { ActivityModule } from './modules/activity/activity.module';
import { MailModule } from './modules/mail/mail.module';
import { GuestTicketsModule } from './modules/guest-tickets/guest-tickets.module';
import { SupportTicketsModule } from './modules/support-tickets/support-tickets.module';
import { KpisModule } from './modules/kpis/kpis.module';
import { AutomatedReportsModule } from './modules/automated-reports/automated-reports.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    MailModule,
    StorageModule,
    AuthModule,
    EmployeesModule,
    ProjectsModule,
    TasksModule,
    MonitoringModule,
    AgentModule,
    ReportsModule,
    NotificationsModule,
    DashboardModule,
    ActivityModule,
    GuestTicketsModule,
    SupportTicketsModule,
    KpisModule,
    AutomatedReportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
