import {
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
  UpdateSupportTicketDto,
} from './dto/support-ticket.dto';

@Injectable()
export class SupportTicketsService {
  constructor(private prisma: PrismaService) {}

  private canSeeAll(user: AuthUser) {
    return user.permissions.includes(PermissionKey.TICKETS_ASSIGN);
  }

  private ticketInclude = {
    assignedTo: { select: { id: true, fullName: true, email: true } },
    comments: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        authorUser: { select: { id: true, fullName: true, email: true } },
      },
    },
    _count: { select: { comments: true } },
  };

  private serialize(ticket: any) {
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
    if (query.status) where.status = query.status as GuestTicketStatus;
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
    return tickets.map((t) => this.serialize(t));
  }

  async get(user: AuthUser, id: string) {
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: this.ticketInclude,
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return this.serialize(ticket);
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
        roles: { some: { role: { key: { in: ['EMPLOYEE', 'TEAM_LEADER', 'IT_MANAGER', 'ADMIN'] } } } },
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
}
