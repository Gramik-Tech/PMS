import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { WorkforceLiveService } from '../dashboard/workforce-live.service';
import {
  AddGuestTicketCommentDto,
  CreateGuestTicketDto,
  RequestGuestOtpDto,
  TicketCallSignalDto,
  TicketTypingDto,
  VerifyGuestOtpDto,
} from './dto/guest-ticket.dto';
import { GuestTicketsService } from './guest-tickets.service';

function extractGuestToken(authorization?: string, guestToken?: string) {
  if (guestToken?.trim()) return guestToken.trim();
  if (!authorization) return undefined;
  const [scheme, token] = authorization.split(' ');
  if (scheme?.toLowerCase() === 'bearer' && token) return token.trim();
  return undefined;
}

@Public()
@Controller('guest')
export class GuestTicketsController {
  constructor(
    private guestTickets: GuestTicketsService,
    private workforceLive: WorkforceLiveService,
  ) {}

  /** Public Tech Team Status board for Support Desk guests (My Ticket / landing). */
  @Get('tech-team-status')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  techTeamStatus() {
    return this.workforceLive.publicTechTeamStatus();
  }

  @Post('otp/request')
  @Throttle({ default: { ttl: 60_000, limit: 8 } })
  requestOtp(@Body() dto: RequestGuestOtpDto) {
    return this.guestTickets.requestOtp(dto);
  }

  @Post('otp/verify')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  verifyOtp(@Body() dto: VerifyGuestOtpDto) {
    return this.guestTickets.verifyOtp(dto);
  }

  @Get('profile')
  profile(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
  ) {
    return this.guestTickets.getProfile(
      extractGuestToken(authorization, guestHeader),
    );
  }

  @Post('tickets')
  createTicket(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
    @Body() dto: CreateGuestTicketDto,
  ) {
    return this.guestTickets.createTicket(
      extractGuestToken(authorization, guestHeader),
      dto,
    );
  }

  @Get('tickets')
  listTickets(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
  ) {
    return this.guestTickets.listTickets(
      extractGuestToken(authorization, guestHeader),
    );
  }

  @Get('tickets/stats')
  ticketStats(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
  ) {
    return this.guestTickets.stats(
      extractGuestToken(authorization, guestHeader),
    );
  }

  @Get('tickets/:id')
  getTicket(
    @Param('id') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
  ) {
    return this.guestTickets.getTicket(
      extractGuestToken(authorization, guestHeader),
      id,
    );
  }

  @Post('tickets/:id/comments')
  addComment(
    @Param('id') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
    @Body() dto: AddGuestTicketCommentDto,
  ) {
    return this.guestTickets.addComment(
      extractGuestToken(authorization, guestHeader),
      id,
      dto,
    );
  }

  @Post('tickets/:id/typing')
  @Throttle({ default: { ttl: 10_000, limit: 40 } })
  setTyping(
    @Param('id') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
    @Body() dto: TicketTypingDto,
  ) {
    return this.guestTickets.setTyping(
      extractGuestToken(authorization, guestHeader),
      id,
      Boolean(dto.typing),
    );
  }

  @Get('calls/incoming')
  @Throttle({ default: { ttl: 10_000, limit: 60 } })
  incomingCalls(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
  ) {
    return this.guestTickets.incomingCalls(
      extractGuestToken(authorization, guestHeader),
    );
  }

  @Post('tickets/:id/call')
  @Throttle({ default: { ttl: 10_000, limit: 60 } })
  signalCall(
    @Param('id') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-guest-token') guestHeader: string | undefined,
    @Body() dto: TicketCallSignalDto,
  ) {
    return this.guestTickets.signalCall(
      extractGuestToken(authorization, guestHeader),
      id,
      dto,
    );
  }
}
