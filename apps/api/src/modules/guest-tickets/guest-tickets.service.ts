import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  GuestOtpPurpose,
  GuestTicketPriority,
  GuestTicketStatus,
  NotificationType,
} from '@prisma/client';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  AddGuestTicketCommentDto,
  CreateGuestTicketDto,
  CreateInventoryTicketDto,
  RequestGuestOtpDto,
  TicketCallAction,
  TicketCallSignalDto,
  VerifyGuestOtpDto,
} from './dto/guest-ticket.dto';
import {
  acceptTicketCall,
  addTicketCallIce,
  endTicketCall,
  heartbeatTicketCall,
  getTicketCall,
  inviteTicketCall,
  listIncomingGuestCalls,
} from '../../common/ticket-call.store';
import {
  guestReaderKey,
  markTicketRead,
  unreadCountsForTickets,
} from '../../common/ticket-read.util';
import { getTicketTyping, setTicketTyping } from '../../common/ticket-typing.store';

type GuestTokenPayload = {
  typ: 'guest';
  email: string;
  purpose: GuestOtpPurpose;
};

@Injectable()
export class GuestTicketsService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private jwt: JwtService,
    private config: ConfigService,
  ) {}

  private normalizeEmail(email: string) {
    return email.trim().toLowerCase();
  }

  /** Derive a display name from org email, e.g. administrator@gramik.in → Administrator */
  private suggestedNameFromEmail(email: string) {
    const local = email.split('@')[0] || '';
    return local
      .replace(/[._+-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  async resolveRequesterName(email: string, provided?: string | null) {
    const trimmed = provided?.trim();
    if (trimmed) return trimmed;

    const user = await this.prisma.user.findFirst({
      where: { email: this.normalizeEmail(email), deletedAt: null },
      select: { fullName: true },
    });
    if (user?.fullName?.trim()) return user.fullName.trim();

    return this.suggestedNameFromEmail(email) || null;
  }

  async getProfile(guestToken: string | undefined) {
    const guest = this.verifyGuestToken(guestToken);
    const suggestedName = await this.resolveRequesterName(guest.email);
    return {
      email: guest.email,
      suggestedName,
    };
  }

  private hashOtp(code: string) {
    return createHash('sha256').update(code).digest('hex');
  }

  private purposeLabel(purpose: GuestOtpPurpose) {
    return purpose === GuestOtpPurpose.CREATE_TICKET
      ? 'Create Ticket'
      : 'Open Tickets';
  }

  private guestSecret() {
    return (
      this.config.get<string>('JWT_GUEST_SECRET') ||
      this.config.getOrThrow<string>('JWT_ACCESS_SECRET')
    );
  }

  private issueGuestToken(email: string, purpose: GuestOtpPurpose) {
    const expiresIn = this.config.get('JWT_GUEST_EXPIRES_IN', '14d');
    const token = this.jwt.sign(
      { typ: 'guest', email, purpose } satisfies GuestTokenPayload,
      { secret: this.guestSecret(), expiresIn },
    );
    return token;
  }

  verifyGuestToken(
    token: string | undefined,
    expectedPurpose?: GuestOtpPurpose,
  ): GuestTokenPayload {
    if (!token) throw new UnauthorizedException('Guest session required');
    try {
      const payload = this.jwt.verify<GuestTokenPayload>(token, {
        secret: this.guestSecret(),
      });
      if (payload.typ !== 'guest' || !payload.email) {
        throw new UnauthorizedException('Invalid guest session');
      }
      if (expectedPurpose && payload.purpose !== expectedPurpose) {
        throw new UnauthorizedException('Guest session purpose mismatch');
      }
      return {
        typ: 'guest',
        email: this.normalizeEmail(payload.email),
        purpose: payload.purpose,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Guest session expired or invalid');
    }
  }

  async requestOtp(dto: RequestGuestOtpDto) {
    const email = this.normalizeEmail(dto.email);
    const purpose = dto.purpose;

    const recent = await this.prisma.guestEmailOtp.findFirst({
      where: {
        email,
        purpose,
        createdAt: { gt: new Date(Date.now() - 45_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) {
      throw new BadRequestException('Please wait before requesting another OTP');
    }

    const otp = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60_000);

    await this.prisma.guestEmailOtp.create({
      data: {
        email,
        purpose,
        codeHash: this.hashOtp(otp),
        expiresAt,
      },
    });

    const sendResult = await this.mail.sendOtpEmail(
      email,
      otp,
      this.purposeLabel(purpose),
    );

    const isDev = this.config.get('NODE_ENV') !== 'production';
    if (!sendResult.delivered && !isDev) {
      throw new BadRequestException(
        'Could not send OTP email right now. Please try again in a minute.',
      );
    }
    return {
      success: true,
      email,
      purpose,
      expiresInSeconds: 600,
      delivered: sendResult.delivered,
      ...(isDev && !sendResult.delivered ? { devOtp: otp } : {}),
    };
  }

  async verifyOtp(dto: VerifyGuestOtpDto) {
    const email = this.normalizeEmail(dto.email);
    const purpose = dto.purpose;
    const otp = dto.otp.trim();

    const record = await this.prisma.guestEmailOtp.findFirst({
      where: {
        email,
        purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new BadRequestException('OTP expired or not found. Request a new one.');
    }

    if (record.attempts >= 5) {
      throw new BadRequestException('Too many invalid attempts. Request a new OTP.');
    }

    const ok = record.codeHash === this.hashOtp(otp);
    if (!ok) {
      await this.prisma.guestEmailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Invalid OTP');
    }

    await this.prisma.guestEmailOtp.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });

    const guestToken = this.issueGuestToken(email, purpose);
    return { success: true, email, purpose, guestToken };
  }

  private async nextTicketNumber() {
    const day = new Date();
    const y = day.getFullYear();
    const m = String(day.getMonth() + 1).padStart(2, '0');
    const d = String(day.getDate()).padStart(2, '0');
    const prefix = `GRT-${y}${m}${d}-`;
    const latest = await this.prisma.guestTicket.findFirst({
      where: { ticketNumber: { startsWith: prefix } },
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true },
    });
    const next = latest
      ? Number(latest.ticketNumber.slice(prefix.length)) + 1
      : 1;
    return `${prefix}${String(next).padStart(4, '0')}`;
  }

  async createTicket(guestToken: string | undefined, dto: CreateGuestTicketDto) {
    // Any verified guest session can create (create or track OTP).
    const guest = this.verifyGuestToken(guestToken);

    const ticketNumber = await this.nextTicketNumber();
    const requesterName = await this.resolveRequesterName(
      guest.email,
      dto.requesterName,
    );
    const ticket = await this.prisma.guestTicket.create({
      data: {
        ticketNumber,
        email: guest.email,
        requesterName,
        title: dto.title.trim(),
        description: dto.description.trim(),
        category: dto.category?.trim() || null,
        priority: dto.priority || GuestTicketPriority.MEDIUM,
      },
      include: {
        _count: { select: { comments: true } },
        assignedTo: { select: { id: true, fullName: true, email: true } },
      },
    });

    return this.serializeTicket(ticket);
  }

  async listTickets(guestToken: string | undefined) {
    const guest = this.verifyGuestToken(guestToken);
    const tickets = await this.prisma.guestTicket.findMany({
      where: { email: guest.email },
      orderBy: { updatedAt: 'desc' },
      include: {
        comments: { orderBy: { createdAt: 'asc' }, take: 1 },
        assignedTo: { select: { id: true, fullName: true, email: true } },
        _count: { select: { comments: true } },
      },
    });
    const unread = await unreadCountsForTickets(
      this.prisma,
      tickets.map((t) => t.id),
      guestReaderKey(guest.email),
      true, // staff replies are unread for guest
    );
    return tickets.map((t) => {
      const call = getTicketCall(t.id, 'guest');
      return {
        ...this.serializeTicket(t),
        unreadCount: unread.get(t.id) || 0,
        call: call.status === 'idle' ? undefined : call,
      };
    });
  }

  async stats(guestToken: string | undefined) {
    const guest = this.verifyGuestToken(guestToken);
    const base = { email: guest.email };
    const [total, open, inProgress, waiting, resolved, closed] = await Promise.all([
      this.prisma.guestTicket.count({ where: base }),
      this.prisma.guestTicket.count({ where: { ...base, status: 'OPEN' } }),
      this.prisma.guestTicket.count({ where: { ...base, status: 'IN_PROGRESS' } }),
      this.prisma.guestTicket.count({ where: { ...base, status: 'WAITING_ON_GUEST' } }),
      this.prisma.guestTicket.count({ where: { ...base, status: 'RESOLVED' } }),
      this.prisma.guestTicket.count({ where: { ...base, status: 'CLOSED' } }),
    ]);
    return { total, open, inProgress, waitingOnGuest: waiting, resolved, closed };
  }

  async getTicket(guestToken: string | undefined, id: string) {
    const guest = this.verifyGuestToken(guestToken);
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, email: guest.email },
      include: {
        comments: {
          orderBy: { createdAt: 'asc' },
          include: {
            authorUser: { select: { id: true, fullName: true, email: true } },
          },
        },
        assignedTo: { select: { id: true, fullName: true, email: true } },
        _count: { select: { comments: true } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    await markTicketRead(this.prisma, id, guestReaderKey(guest.email));
    const serialized = this.serializeTicket(ticket);
    return {
      ...serialized,
      unreadCount: 0,
      typing: getTicketTyping(id, 'guest'),
      call: getTicketCall(id, 'guest'),
    };
  }

  async signalCall(
    guestToken: string | undefined,
    id: string,
    dto: TicketCallSignalDto,
  ) {
    const guest = this.verifyGuestToken(guestToken);
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, email: guest.email },
      select: {
        id: true,
        ticketNumber: true,
        title: true,
        requesterName: true,
        email: true,
        assignedToId: true,
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const name = ticket.requesterName || ticket.email.split('@')[0] || 'Guest';

    try {
      switch (dto.action) {
        case TicketCallAction.INVITE: {
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Offer SDP required');
          }
          if (!ticket.assignedToId) {
            throw new BadRequestException(
              'Ticket is not assigned yet. Wait for support assignment, then call.',
            );
          }
          inviteTicketCall({
            ticketId: id,
            ticketNumber: ticket.ticketNumber,
            title: ticket.title,
            caller: 'guest',
            callerName: name,
            guestEmail: ticket.email,
            callee: 'staff',
            calleeUserId: ticket.assignedToId,
            offer: dto.sdp,
          });
          break;
        }
        case TicketCallAction.ACCEPT: {
          if (!dto.sdp?.type || !dto.sdp?.sdp) {
            throw new BadRequestException('Answer SDP required');
          }
          acceptTicketCall(id, dto.sdp);
          break;
        }
        case TicketCallAction.ICE: {
          if (!dto.ice?.candidate) throw new BadRequestException('ICE candidate required');
          addTicketCallIce(id, 'guest', null, dto.ice);
          break;
        }
        case TicketCallAction.REJECT:
        case TicketCallAction.HANGUP:
          endTicketCall(id);
          break;
        case TicketCallAction.HEARTBEAT:
          heartbeatTicketCall(id, 'guest');
          break;
        default:
          throw new BadRequestException('Unknown call action');
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(err instanceof Error ? err.message : 'Call failed');
    }

    return { success: true, call: getTicketCall(id, 'guest') };
  }

  /** Ticket creator sees ringing calls on any pre-login support page. */
  async incomingCalls(guestToken: string | undefined) {
    const guest = this.verifyGuestToken(guestToken);
    return { calls: listIncomingGuestCalls(guest.email) };
  }

  async setTyping(guestToken: string | undefined, id: string, typing: boolean) {
    const guest = this.verifyGuestToken(guestToken);
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, email: guest.email },
      select: { id: true, requesterName: true, email: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const name = ticket.requesterName || ticket.email.split('@')[0] || 'Guest';
    setTicketTyping(id, 'guest', name, typing);
    return { success: true, typing: getTicketTyping(id, 'guest') };
  }

  async addComment(
    guestToken: string | undefined,
    id: string,
    dto: AddGuestTicketCommentDto,
  ) {
    const guest = this.verifyGuestToken(guestToken);
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, email: guest.email },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    await this.prisma.guestTicketComment.create({
      data: {
        ticketId: ticket.id,
        body: dto.body.trim(),
        authorEmail: guest.email,
        isStaff: false,
      },
    });
    setTicketTyping(id, 'guest', '', false);

    if (ticket.status === 'RESOLVED' || ticket.status === 'IN_PROGRESS') {
      await this.prisma.guestTicket.update({
        where: { id: ticket.id },
        data: { status: 'WAITING_ON_GUEST' },
      });
    }

    return this.getTicket(guestToken, id);
  }

  private serializeTicket(ticket: any) {
    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      email: ticket.email,
      requesterName: ticket.requesterName,
      title: ticket.title,
      description: ticket.description,
      category: ticket.category ?? null,
      status: ticket.status,
      priority: ticket.priority,
      assignedToId: ticket.assignedToId ?? null,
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
      comments: ticket.comments?.map((c: any) => ({
        id: c.id,
        body: c.body,
        authorEmail: c.authorEmail,
        authorName:
          c.authorUser?.fullName || c.authorEmail || (c.isStaff ? 'Support team' : 'You'),
        isStaff: c.isStaff,
        createdAt: c.createdAt,
      })),
    };
  }

  assertIngestSecret(provided?: string) {
    const expected = String(
      this.config.get<string>('INVENTORY_TICKET_INGEST_SECRET') || '',
    ).trim();
    const got = String(provided || '').trim();
    if (expected.length < 16) {
      throw new UnauthorizedException('Inventory ticket ingest is not configured');
    }
    const a = Buffer.from(expected);
    const b = Buffer.from(got);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid inventory ticket secret');
    }
  }

  private async findInventoryAssignee() {
    const configured = this.config
      .get<string>('INVENTORY_TICKET_ASSIGNEE_EMAIL')
      ?.trim()
      .toLowerCase();
    if (configured) {
      const byEmail = await this.prisma.user.findFirst({
        where: { email: configured, deletedAt: null, isActive: true },
        select: { id: true, fullName: true },
      });
      if (byEmail) return byEmail;
    }

    const matches = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { fullName: { contains: 'manoj', mode: 'insensitive' } },
          { email: { contains: 'manoj', mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        roles: { select: { role: { select: { key: true } } } },
      },
      take: 20,
    });
    const named = matches.find((row) => row.fullName.trim().toLowerCase() === 'manoj verma');
    if (named) return { id: named.id, fullName: named.fullName };
    const rank = (keys: string[]) => {
      if (keys.includes('IT_MANAGER')) return 0;
      if (keys.includes('TEAM_LEADER')) return 1;
      if (keys.includes('ADMIN')) return 2;
      if (keys.includes('SUPER_ADMIN')) return 3;
      return 4;
    };
    matches.sort((a, b) => {
      const delta =
        rank(a.roles.map((row) => String(row.role.key))) -
        rank(b.roles.map((row) => String(row.role.key)));
      if (delta) return delta;
      return a.fullName.localeCompare(b.fullName);
    });
    return matches[0] ? { id: matches[0].id, fullName: matches[0].fullName } : null;
  }

  /** SKU transferred to Tech on Lens → Inventory Ticket assigned to Manoj. */
  async createInventoryTicket(dto: CreateInventoryTicketDto) {
    const lensTicketId = dto.lensTicketId.trim();
    const marker = `Lens ticket: ${lensTicketId}`;
    const existing = await this.prisma.guestTicket.findFirst({
      where: {
        category: 'Inventory Ticket',
        description: { contains: marker },
        status: { notIn: [GuestTicketStatus.RESOLVED, GuestTicketStatus.CLOSED] },
      },
      include: {
        assignedTo: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return {
        created: false,
        id: existing.id,
        ticketNumber: existing.ticketNumber,
        assignedToName: existing.assignedTo?.fullName ?? null,
        category: 'Inventory Ticket',
      };
    }

    const assignee = await this.findInventoryAssignee();
    if (!assignee) {
      throw new BadRequestException(
        'Manoj was not found on ticket.gramik.in, so the inventory ticket could not be assigned',
      );
    }

    const auditUrl =
      `https://lens.gramik.in/darkstore-v2-inventory-register/sku-audit` +
      `?store_id=${dto.storeId}&variant_id=${dto.variantId}`;
    const product = dto.productLabel?.trim();
    const reason = dto.transferReason?.trim();
    const lines = [
      'SKU audit',
      auditUrl,
      '',
      `Store: ${dto.storeName.trim()} (#${dto.storeId})`,
    ];
    if (product) lines.push(`SKU: ${product}`);
    lines.push(`Variant ID: ${dto.variantId}`);
    if (dto.auditDate?.trim()) lines.push(`Audit date: ${dto.auditDate.trim()}`);
    lines.push(`Transfer reason: ${reason || '—'}`);
    lines.push(marker);

    const titleSource = product || `${dto.storeName.trim()} inventory mismatch`;
    const ticketNumber = await this.nextTicketNumber();
    const requesterEmail =
      dto.requesterEmail?.trim().toLowerCase() || 'inventory-audit@gramik.in';
    const ticket = await this.prisma.guestTicket.create({
      data: {
        ticketNumber,
        email: requesterEmail,
        requesterName:
          dto.requesterName?.trim() ||
          requesterEmail.split('@')[0] ||
          'Lens Inventory Audit',
        title: titleSource.slice(0, 160),
        description: lines.join('\n'),
        category: 'Inventory Ticket',
        priority: GuestTicketPriority.HIGH,
        status: GuestTicketStatus.OPEN,
        assignedToId: assignee.id,
        assignedAt: new Date(),
      },
    });

    try {
      await this.prisma.notification.create({
        data: {
          userId: assignee.id,
          type: NotificationType.SYSTEM,
          title: `Inventory ticket ${ticket.ticketNumber}`,
          body: `${titleSource.slice(0, 160)}\n${auditUrl}`,
          meta: {
            ticketId: ticket.id,
            ticketNumber: ticket.ticketNumber,
            category: 'Inventory Ticket',
            auditUrl,
          },
        },
      });
    } catch {
      // The ticket is already assigned. A missed bell should not fail the transfer.
    }

    return {
      created: true,
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      assignedToName: assignee.fullName,
      category: 'Inventory Ticket',
    };
  }
}
