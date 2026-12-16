import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import {
  AddSupportTicketCommentDto,
  PeerCallSignalDto,
  SupportTicketCallSignalDto,
  SupportTicketTypingDto,
  UpdateSupportTicketDto,
} from './dto/support-ticket.dto';
import { SupportTicketsService } from './support-tickets.service';

@Controller('support')
@UseGuards(PermissionsGuard)
export class SupportTicketsController {
  constructor(private supportTickets: SupportTicketsService) {}

  @Get('tickets/stats')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  stats(@CurrentUser() user: AuthUser) {
    return this.supportTickets.stats(user);
  }

  @Get('calls/incoming')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  incomingCalls(@CurrentUser() user: AuthUser) {
    return this.supportTickets.incomingCalls(user);
  }

  @Get('webrtc-ice')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  webrtcIce() {
    return this.supportTickets.webrtcIceConfig();
  }

  @Get('peer-calls/:callId')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  getPeerCall(@CurrentUser() user: AuthUser, @Param('callId') callId: string) {
    return this.supportTickets.getPeerCallState(user, callId);
  }

  @Post('peer-calls')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  signalPeerCall(@CurrentUser() user: AuthUser, @Body() dto: PeerCallSignalDto) {
    return this.supportTickets.signalPeerCall(user, dto);
  }

  @Get('tickets/assignees')
  @RequirePermissions(PermissionKey.TICKETS_ASSIGN)
  assignees(@CurrentUser() user: AuthUser) {
    return this.supportTickets.assignees(user);
  }

  @Get('tickets')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
    @Query('mine') mine?: string,
  ) {
    return this.supportTickets.list(user, { status, priority, category, q, mine });
  }

  @Get('tickets/:id')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.supportTickets.get(user, id);
  }

  @Patch('tickets/:id')
  @RequirePermissions(PermissionKey.TICKETS_WRITE)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateSupportTicketDto,
  ) {
    return this.supportTickets.update(user, id, dto);
  }

  @Post('tickets/:id/comments')
  @RequirePermissions(PermissionKey.TICKETS_WRITE)
  comment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AddSupportTicketCommentDto,
  ) {
    return this.supportTickets.addComment(user, id, dto);
  }

  @Post('tickets/:id/typing')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  setTyping(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SupportTicketTypingDto,
  ) {
    return this.supportTickets.setTyping(user, id, Boolean(dto.typing));
  }

  @Post('tickets/:id/call')
  @RequirePermissions(PermissionKey.TICKETS_READ)
  signalCall(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SupportTicketCallSignalDto,
  ) {
    return this.supportTickets.signalCall(user, id, dto);
  }

  @Post('tickets/:id/timer/start')
  @RequirePermissions(PermissionKey.TICKETS_WRITE)
  startTimer(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.supportTickets.startTimer(user, id);
  }

  @Post('tickets/:id/timer/stop')
  @RequirePermissions(PermissionKey.TICKETS_WRITE)
  stopTimer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body?: { reason?: string },
  ) {
    return this.supportTickets.stopTimer(user, id, body?.reason);
  }
}
