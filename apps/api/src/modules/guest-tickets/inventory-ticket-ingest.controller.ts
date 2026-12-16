import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { CreateInventoryTicketDto } from './dto/guest-ticket.dto';
import { GuestTicketsService } from './guest-tickets.service';

@Public()
@Controller('internal/inventory-tickets')
export class InventoryTicketIngestController {
  constructor(private guestTickets: GuestTicketsService) {}

  @Post()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  create(
    @Headers('x-inventory-ticket-secret') secret: string | string[] | undefined,
    @Body() dto: CreateInventoryTicketDto,
  ) {
    const header = Array.isArray(secret) ? secret[0] : secret;
    if (!header?.trim()) {
      throw new UnauthorizedException('Invalid inventory ticket secret');
    }
    this.guestTickets.assertIngestSecret(header);
    return this.guestTickets.createInventoryTicket(dto);
  }
}
