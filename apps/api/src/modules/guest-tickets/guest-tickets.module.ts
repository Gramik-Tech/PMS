import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { GuestTicketsController } from './guest-tickets.controller';
import { GuestTicketsService } from './guest-tickets.service';

@Module({
  imports: [AuthModule, DashboardModule],
  controllers: [GuestTicketsController],
  providers: [GuestTicketsService],
  exports: [GuestTicketsService],
})
export class GuestTicketsModule {}
