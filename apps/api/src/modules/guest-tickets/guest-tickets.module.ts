import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GuestTicketsController } from './guest-tickets.controller';
import { GuestTicketsService } from './guest-tickets.service';

@Module({
  imports: [AuthModule],
  controllers: [GuestTicketsController],
  providers: [GuestTicketsService],
  exports: [GuestTicketsService],
})
export class GuestTicketsModule {}
