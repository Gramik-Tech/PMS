import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { GuestOtpPurpose, GuestTicketPriority } from '@prisma/client';
import { createHash, randomInt } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  AddGuestTicketCommentDto,
  CreateGuestTicketDto,
  RequestGuestOtpDto,
  VerifyGuestOtpDto,
} from './dto/guest-ticket.dto';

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
    const expiresIn = this.config.get('JWT_GUEST_EXPIRES_IN', '30m');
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
    } catch {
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
      // Local/dev convenience when SMTP is not configured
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
    const prefix = `PMS-${y}${m}${d}-`;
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
    const guest = this.verifyGuestToken(
      guestToken,
      GuestOtpPurpose.CREATE_TICKET,
    );

    const ticketNumber = await this.nextTicketNumber();
    const ticket = await this.prisma.guestTicket.create({
      data: {
        ticketNumber,
        email: guest.email,
        requesterName: dto.requesterName?.trim() || null,
        title: dto.title.trim(),
        description: dto.description.trim(),
        priority: dto.priority || GuestTicketPriority.MEDIUM,
      },
    });

    return this.serializeTicket(ticket);
  }

  async listTickets(guestToken: string | undefined) {
    const guest = this.verifyGuestToken(
      guestToken,
      GuestOtpPurpose.OPEN_TICKETS,
    );
    const tickets = await this.prisma.guestTicket.findMany({
      where: { email: guest.email },
      orderBy: { createdAt: 'desc' },
      include: {
        comments: { orderBy: { createdAt: 'asc' }, take: 1 },
        _count: { select: { comments: true } },
      },
    });
    return tickets.map((t) => this.serializeTicket(t));
  }

  async getTicket(guestToken: string | undefined, id: string) {
    const guest = this.verifyGuestToken(guestToken);
    const ticket = await this.prisma.guestTicket.findFirst({
      where: { id, email: guest.email },
      include: {
        comments: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return this.serializeTicket(ticket);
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

    return this.getTicket(guestToken, id);
  }

  private serializeTicket(ticket: {
    id: string;
    ticketNumber: string;
    email: string;
    requesterName: string | null;
    title: string;
    description: string;
    status: string;
    priority: string;
    createdAt: Date;
    updatedAt: Date;
    resolvedAt: Date | null;
    comments?: Array<{
      id: string;
      body: string;
      authorEmail: string | null;
      isStaff: boolean;
      createdAt: Date;
    }>;
    _count?: { comments: number };
  }) {
    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      email: ticket.email,
      requesterName: ticket.requesterName,
      title: ticket.title,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      resolvedAt: ticket.resolvedAt,
      commentCount: ticket._count?.comments ?? ticket.comments?.length ?? 0,
      comments: ticket.comments?.map((c) => ({
        id: c.id,
        body: c.body,
        authorEmail: c.authorEmail,
        isStaff: c.isStaff,
        createdAt: c.createdAt,
      })),
    };
  }
}
