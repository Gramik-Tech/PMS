import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { GuestTicketsController } from './guest-tickets.controller';
import { InventoryTicketIngestController } from './inventory-ticket-ingest.controller';
import { GuestTicketsService } from './guest-tickets.service';

@Module({
  imports: [AuthModule, DashboardModule],
  controllers: [GuestTicketsController, InventoryTicketIngestController],
  providers: [GuestTicketsService],
  exports: [GuestTicketsService],
})
export class GuestTicketsModule {}
