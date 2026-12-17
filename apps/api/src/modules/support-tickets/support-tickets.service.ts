import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GuestTicketStatus, Prisma } from '@prisma/client';
import { PermissionKey } from '@pms/shared';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AddSupportTicketCommentDto,
  PeerCallSignalDto,
  SupportTicketCallAction,
  SupportTicketCallSignalDto,
  UpdateSupportTicketDto,
} from './dto/support-ticket.dto';
import { FreeFromTaskService } from '../notifications/free-from-task.service';
import {
  acceptPeerCall,
  addPeerCallIce,
  endPeerCall,
  getActivePeerCallForUser,
  getPeerCall,
  heartbeatPeerCall,
  invitePeerCall,
  listIncomingPeerCalls,
} from '../../common/peer-call.store';
import {
  acceptTicketCall,
  addTicketCallIce,
  endTicketCall,
  getTicketCall,
  heartbeatTicketCall,
  inviteTicketCall,
  listIncomingStaffCalls,
} from '../../common/ticket-call.store';
import {
  markTicketRead,
  staffReaderKey,
  unreadCountsForTickets,
} from '../../common/ticket-read.util';
import { getTicketTyping, setTicketTyping } from '../../common/ticket-typing.store';

const ELEVATED_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'IT_MANAGER',
  'PROJECT_MANAGER',
  'TEAM_LEADER',
];

@Injectable()
export class SupportTicketsService {
  constructor(
    private prisma: PrismaService,
    private freeFromTask: FreeFromTaskService,
  ) {}

  private canSeeAll(user: AuthUser) {
    // Assignees + Project Managers (tickets.read, view-only) can list the full desk.
    if (user.permissions.includes(PermissionKey.TICKETS_ASSIGN)) return true;
    return (
      user.roles.includes('PROJECT_MANAGER') &&
      user.permissions.includes(PermissionKey.TICKETS_READ)
    );
  }

  private isElevated(user: AuthUser) {
    return user.roles.some((r) => ELEVATED_ROLES.includes(r));
  }

  private ticketInclude = {
    assignedTo: { select: { id: true, fullName: true, email: true } },
    comments: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        authorUser: { select: { id: true, fullName: true, email: true } },
      },
    },
    workSessions: {
      where: { isActive: true },
      orderBy: { startedAt: 'desc' as const },
      take: 5,
      select: {
        id: true,
        employeeId: true,
        startedAt: true,
        durationSec: true,
        isActive: true,
      },
    },
    _count: { select: { comments: true } },
  };

  private serialize(ticket: any, viewerEmployeeId?: string | null) {
    const sessions = ticket.workSessions || [];
    const myActive =
      (viewerEmployeeId &&
        sessions.find((s: any) => s.isActive && s.employeeId === viewerEmployeeId)) ||
      sessions.find((s: any) => s.isActive) ||
      null;

    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      email: ticket.email,
      requesterName: ticket.requesterName,
      title: ticket.title,
      description: ticket.description,
      category: ticket.category,
      status: ticket.status,
      priority: ticket.priority,
      assignedToId: ticket.assignedToId,
      assignedAt: ticket.assignedAt,
      actualHours: ticket.actualHours ?? 0,
      assignedTo: ticket.assignedTo
        ? {
            id: ticket.assignedTo.id,
            fullName: ticket.assignedTo.fullName,
            email: ticket.assignedTo.email,
          }
        : null,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      resolvedAt: ticket.resolvedAt,
      commentCount: ticket._count?.comments ?? ticket.comments?.length ?? 0,
      unreadCount: ticket.unreadCount ?? 0,
      workSessions: sessions.map((s: any) => ({
        id: s.id,
        employeeId: s.employeeId,
        startedAt: s.startedAt,
        durationSec: s.durationSec,
        isActive: s.isActive,
      })),
      activeTimer: myActive
        ? {
            id: myActive.id,
            employeeId: myActive.employeeId,
            startedAt: myActive.startedAt,
            durationSec: myActive.durationSec,
            isActive: true,
          }
        : null,
      comments: ticket.comments?.map((c: any) => ({
        id: c.id,
        body: c.body,
        authorEmail: c.authorEmail,
        authorUserId: c.authorUserId,
        authorName: c.authorUser?.fullName || c.authorEmail || (c.isStaff ? 'Support' : 'Guest'),
        isStaff: c.isStaff,
        createdAt: c.createdAt,
      })),
    };
  }

  private scopeWhere(user: AuthUser): Prisma.GuestTicketWhereInput {
    if (this.canSeeAll(user)) return {};
    return { assignedToId: user.userId };
  }

  private async assertNoOverlappingTimer(employeeId: string) {
    const [taskTimer, ticketTimer] = await Promise.all([
      this.prisma.itTaskWorkSession.findFirst({
        where: { employeeId, isActive: true },
      }),
      this.prisma.guestTicketWorkSession.findFirst({
        where: { employeeId, isActive: true },
      }),
    ]);
    if (taskTimer || ticketTimer) {
      throw new BadRequestException(
        'Overlapping timers are disabled. Stop the active timer first.',
      );
    }
  }

  async stats(user: AuthUser) {
    const base = this.scopeWhere(user);
    const [total, open, inProgress, waiting, resolved, closed] = await Promise.all([
      this.prisma.guestTicket.count({ where: base }),
      this.prisma.guestTicket.count({ where: { ...base, status: GuestTicketStatus.OPEN } }),
      this.prisma.guestTicket.count({
        where: { ...base, status: GuestTicketStatus.IN_PROGRESS },
      }),
      this.prisma.guestTicket.count({
        where: { ...base, status: GuestTicketStatus.WAITING_ON_GUEST },
      }),
      this.prisma.guestTicket.count({
        where: { ...base, status: GuestTicketStatus.RESOLVED },
      }),
      this.prisma.guestTicket.count({ where: { ...base, status: GuestTicketStatus.CLOSED } }),
    ]);
    return {
      total,
      open,
      inProgress,
      waitingOnGuest: waiting,
      resolved,
      closed,
      scope: this.canSeeAll(user) ? 'all' : 'assigned',
    };
  }

  async list(
    user: AuthUser,
    query: {
      status?: string;
      priority?: string;
      category?: string;
      q?: string;
      mine?: string;
    },
  ) {
    const where: Prisma.GuestTicketWhereInput = {
      ...this.scopeWhere(user),
    };
    if (query.mine === '1' || query.mine === 'true') {
      where.assignedToId = user.userId;
    }
    // Default list hides CLOSED until the Closed status filter is applied.
    if (query.status) {
      where.status = query.status as GuestTicketStatus;
    } else {
      where.status = { not: GuestTicketStatus.CLOSED };
    }
    if (query.priority) where.priority = query.priority as any;
    if (query.category) where.category = query.category;
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const tickets = await this.prisma.guestTicket.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: this.ticketInclude,
    });
    const unread = await unreadCountsForTickets(
      this.prisma,
      tickets.map((t) => t.id),
      staffReaderKey(user.userId),
      false, // guest messages are unread for staff
    );
    return tickets.map((t) =>
      this.serialize({ ...t, unreadCount: unread.get(t.id) || 0 }, user.employeeId),
    );
  }

  async get(user: AuthUser, id: string) {
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: this.ticketInclude,
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    await markTicketRead(this.prisma, id, staffReaderKey(user.userId));
    return {
      ...this.serialize({ ...ticket, unreadCount: 0 }, user.employeeId),
      typing: getTicketTyping(id, 'staff'),
      call: getTicketCall(id, 'staff', user.userId),
    };
  }

  /** Assigned ticket rings + staff↔staff peer rings (Employees Call). */
  async incomingCalls(user: AuthUser) {
    return {
      calls: [
        ...listIncomingStaffCalls(user.userId),
        ...listIncomingPeerCalls(user.userId),
      ],
    };
  }

  async getPeerCallState(user: AuthUser, callId: string) {
    return { call: getPeerCall(callId, user.userId) };
  }

  /** Browser WebRTC ICE servers (STUN + optional TURN from env). */
  webrtcIceConfig() {
    type IceServer = {
      urls: string | string[];
      username?: string;
      credential?: string;
    };
    const stun: IceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    const urls = (process.env.TURN_URLS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const username = process.env.TURN_USERNAME?.trim();
    const credential = process.env.TURN_CREDENTIAL?.trim();
    if (!urls.length || !username || !credential) {
      return { iceServers: stun };
    }
    return {
      iceServers: [
        ...stun,
        {
          urls,
          username,
          credential,
        },
      ],
    };
  }

  async signalPeerCall(user: AuthUser, dto: PeerCallSignalDto) {
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: {
        fullName: true,
        employeeProfile: { select: { designation: true } },
      },
    });
    const name = me?.fullName || user.email?.split('@')[0] || 'Team';
    const title = me?.employeeProfile?.designation || null;

    try {
      switch (dto.action) {
        case SupportTicketCallAction.INVITE: {
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Offer SDP required');
          }
          if (!dto.calleeUserId) {
            throw new BadRequestException('calleeUserId required');
          }
          if (dto.calleeUserId === user.userId) {
            throw new BadRequestException('Cannot call yourself');
          }
          const callee = await this.prisma.user.findUnique({
            where: { id: dto.calleeUserId },
            select: { id: true, fullName: true, isActive: true },
          });
          if (!callee?.isActive) throw new NotFoundException('Employee not found');
          const call = invitePeerCall({
            callerUserId: user.userId,
            callerName: name,
            callerTitle: title,
            calleeUserId: callee.id,
            calleeName: callee.fullName || 'Team',
            offer: dto.sdp,
          });
          return { success: true, call };
        }
        case SupportTicketCallAction.ACCEPT: {
          if (!dto.callId) throw new BadRequestException('callId required');
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Answer SDP required');
          }
          acceptPeerCall(dto.callId, user.userId, dto.sdp);
          break;
        }
        case SupportTicketCallAction.ICE: {
          if (!dto.callId) throw new BadRequestException('callId required');
          if (!dto.ice?.candidate) throw new BadRequestException('ICE candidate required');
          addPeerCallIce(dto.callId, user.userId, dto.ice);
          break;
        }
        case SupportTicketCallAction.REJECT:
        case SupportTicketCallAction.HANGUP: {
          const id =
            dto.callId || getActivePeerCallForUser(user.userId)?.ticketId || null;
          if (id) endPeerCall(id, user.userId);
          break;
        }
        case SupportTicketCallAction.HEARTBEAT: {
          if (!dto.callId) throw new BadRequestException('callId required');
          heartbeatPeerCall(dto.callId, user.userId);
          break;
        }
        default:
          throw new BadRequestException('Unknown call action');
      }
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new BadRequestException(err instanceof Error ? err.message : 'Call failed');
    }

    return {
      success: true,
      call: dto.callId ? getPeerCall(dto.callId, user.userId) : getPeerCall('', user.userId),
    };
  }

  async signalCall(user: AuthUser, id: string, dto: SupportTicketCallSignalDto) {
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: {
        id: true,
        ticketNumber: true,
        title: true,
        assignedToId: true,
        email: true,
        requesterName: true,
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: {
        fullName: true,
        employeeProfile: { select: { designation: true } },
      },
    });
    const name = me?.fullName || user.email?.split('@')[0] || 'Support';
    const title = me?.employeeProfile?.designation || null;

    try {
      switch (dto.action) {
        case SupportTicketCallAction.INVITE: {
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Offer SDP required');
          }
          // Tech team call always rings the ticket creator (guest email).
          inviteTicketCall({
            ticketId: id,
            ticketNumber: ticket.ticketNumber,
            title: ticket.title,
            caller: 'staff',
            callerUserId: user.userId,
            callerName: name,
            callerTitle: title,
            callee: 'guest',
            guestEmail: ticket.email,
            offer: dto.sdp,
          });
          break;
        }
        case SupportTicketCallAction.ACCEPT: {
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Answer SDP required');
          }
          acceptTicketCall(id, dto.sdp);
          break;
        }
        case SupportTicketCallAction.ICE: {
          if (!dto.ice?.candidate) throw new BadRequestException('ICE candidate required');
          addTicketCallIce(id, 'staff', user.userId, dto.ice);
          break;
        }
        case SupportTicketCallAction.REJECT:
        case SupportTicketCallAction.HANGUP:
          endTicketCall(id);
          break;
        case SupportTicketCallAction.HEARTBEAT:
          heartbeatTicketCall(id, 'staff', user.userId);
          break;
        default:
          throw new BadRequestException('Unknown call action');
      }
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      throw new BadRequestException(err instanceof Error ? err.message : 'Call failed');
    }

    return { success: true, call: getTicketCall(id, 'staff', user.userId) };
  }

  async setTyping(user: AuthUser, id: string, typing: boolean) {
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const me = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { fullName: true },
    });
    const name = me?.fullName || user.email?.split('@')[0] || 'Support';
    setTicketTyping(id, 'staff', name, typing);
    return { success: true, typing: getTicketTyping(id, 'staff') };
  }

  async update(user: AuthUser, id: string, dto: UpdateSupportTicketDto) {
    const existing = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
    });
    if (!existing) throw new NotFoundException('Ticket not found');

    if (dto.assignedToId !== undefined) {
      if (!user.permissions.includes(PermissionKey.TICKETS_ASSIGN)) {
        throw new ForbiddenException('You cannot assign tickets');
      }
      if (dto.assignedToId) {
        const assignee = await this.prisma.user.findFirst({
          where: { id: dto.assignedToId, deletedAt: null, isActive: true },
        });
        if (!assignee) throw new NotFoundException('Assignee not found');
      }
    }

    const data: Prisma.GuestTicketUpdateInput = {};
    if (dto.status) {
      data.status = dto.status;
      if (
        dto.status === GuestTicketStatus.RESOLVED ||
        dto.status === GuestTicketStatus.CLOSED
      ) {
        data.resolvedAt = existing.resolvedAt || new Date();
      }
      if (
        dto.status === GuestTicketStatus.OPEN ||
        dto.status === GuestTicketStatus.IN_PROGRESS ||
        dto.status === GuestTicketStatus.WAITING_ON_GUEST
      ) {
        data.resolvedAt = null;
      }
    }
    if (dto.priority) data.priority = dto.priority;
    if (dto.category !== undefined) data.category = dto.category.trim() || null;
    if (dto.assignedToId !== undefined) {
      if (dto.assignedToId) {
        data.assignedTo = { connect: { id: dto.assignedToId } };
        data.assignedAt = new Date();
        if (existing.status === GuestTicketStatus.OPEN && !dto.status) {
          data.status = GuestTicketStatus.IN_PROGRESS;
        }
      } else {
        data.assignedTo = { disconnect: true };
        data.assignedAt = null;
      }
    }

    await this.prisma.guestTicket.update({ where: { id }, data });
    return this.get(user, id);
  }

  async addComment(user: AuthUser, id: string, dto: AddSupportTicketCommentDto) {
    const existing = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
    });
    if (!existing) throw new NotFoundException('Ticket not found');

    await this.prisma.guestTicketComment.create({
      data: {
        ticketId: id,
        body: dto.body.trim(),
        authorEmail: user.email,
        authorUserId: user.userId,
        isStaff: true,
      },
    });
    setTicketTyping(id, 'staff', '', false);

    if (existing.status === GuestTicketStatus.WAITING_ON_GUEST) {
      await this.prisma.guestTicket.update({
        where: { id },
        data: { status: GuestTicketStatus.IN_PROGRESS },
      });
    }

    return this.get(user, id);
  }

  async assignees(user: AuthUser) {
    if (!user.permissions.includes(PermissionKey.TICKETS_ASSIGN)) {
      throw new ForbiddenException('You cannot assign tickets');
    }
    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        roles: {
          some: { role: { key: { in: ['EMPLOYEE', 'TEAM_LEADER', 'IT_MANAGER', 'ADMIN'] } } },
        },
      },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        roles: { select: { role: { select: { key: true } } } },
      },
    });
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      roles: u.roles.map((r) => r.role.key),
    }));
  }

  async startTimer(user: AuthUser, id: string) {
    if (!user.employeeId) {
      throw new ForbiddenException('Employee profile required to run timer');
    }

    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    if (
      !this.canSeeAll(user) &&
      ticket.assignedToId &&
      ticket.assignedToId !== user.userId
    ) {
      throw new ForbiddenException('Only the assignee can start this timer');
    }

    await this.assertNoOverlappingTimer(user.employeeId);

    await this.prisma.guestTicketWorkSession.create({
      data: {
        ticketId: id,
        employeeId: user.employeeId,
        startedAt: new Date(),
        isActive: true,
      },
    });

    await this.freeFromTask.lockFree(user.employeeId);

    if (ticket.status === GuestTicketStatus.OPEN) {
      await this.prisma.guestTicket.update({
        where: { id },
        data: { status: GuestTicketStatus.IN_PROGRESS },
      });
    }

    return this.get(user, id);
  }

  async stopTimer(user: AuthUser, id: string, reason?: string) {
    if (!user.employeeId) {
      throw new ForbiddenException('Employee profile required to run timer');
    }

    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const session = await this.prisma.guestTicketWorkSession.findFirst({
      where: { ticketId: id, employeeId: user.employeeId, isActive: true },
    });
    if (!session) throw new BadRequestException('No active timer for this ticket');

    const endedAt = new Date();
    const durationSec =
      session.durationSec +
      Math.max(0, Math.floor((endedAt.getTime() - session.startedAt.getTime()) / 1000));

    await this.prisma.guestTicketWorkSession.update({
      where: { id: session.id },
      data: { endedAt, isActive: false, durationSec },
    });

    const total = await this.prisma.guestTicketWorkSession.aggregate({
      where: { ticketId: id },
      _sum: { durationSec: true },
    });
    await this.prisma.guestTicket.update({
      where: { id },
      data: { actualHours: Number(((total._sum.durationSec || 0) / 3600).toFixed(2)) },
    });

    if (String(reason || '').toUpperCase() === 'BREAK') {
      await this.freeFromTask.markBreak(user.employeeId);
    } else {
      await this.freeFromTask.markFree(user.employeeId);
    }

    return this.get(user, id);
  }
}
