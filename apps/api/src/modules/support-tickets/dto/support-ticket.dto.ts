import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GuestTicketPriority, GuestTicketStatus } from '@prisma/client';

export class UpdateSupportTicketDto {
  @IsOptional()
  @IsEnum(GuestTicketStatus)
  status?: GuestTicketStatus;

  @IsOptional()
  @IsEnum(GuestTicketPriority)
  priority?: GuestTicketPriority;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  /** Pass null/empty to unassign. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  assignedToId?: string | null;
}

export class AddSupportTicketCommentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  body!: string;
}

export class SupportTicketTypingDto {
  @IsBoolean()
  typing!: boolean;
}

export class SupportTicketCallSdpDto {
  @IsString()
  type!: string;

  @IsString()
  sdp!: string;
}

export class SupportTicketCallIceDto {
  @IsString()
  candidate!: string;

  @IsOptional()
  @IsString()
  sdpMid?: string | null;

  @IsOptional()
  @IsInt()
  sdpMLineIndex?: number | null;
}

export enum SupportTicketCallAction {
  INVITE = 'invite',
  ACCEPT = 'accept',
  REJECT = 'reject',
  HANGUP = 'hangup',
  ICE = 'ice',
  /** Keep call alive while UI is open; missing heartbeats end the call. */
  HEARTBEAT = 'heartbeat',
}

export class SupportTicketCallSignalDto {
  @IsEnum(SupportTicketCallAction)
  action!: SupportTicketCallAction;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupportTicketCallSdpDto)
  sdp?: SupportTicketCallSdpDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupportTicketCallIceDto)
  ice?: SupportTicketCallIceDto;
}

/** Staff↔staff direct call (Employees list). */
export class PeerCallSignalDto {
  @IsEnum(SupportTicketCallAction)
  action!: SupportTicketCallAction;

  @IsOptional()
  @IsString()
  callId?: string;

  /** Required on invite — target user id. */
  @IsOptional()
  @IsString()
  calleeUserId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupportTicketCallSdpDto)
  sdp?: SupportTicketCallSdpDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupportTicketCallIceDto)
  ice?: SupportTicketCallIceDto;
}
