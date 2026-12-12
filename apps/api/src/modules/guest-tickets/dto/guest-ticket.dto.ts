import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GuestOtpPurpose, GuestTicketPriority } from '@prisma/client';

export class RequestGuestOtpDto {
  @IsEmail()
  email!: string;

  @IsEnum(GuestOtpPurpose)
  purpose!: GuestOtpPurpose;
}

export class VerifyGuestOtpDto {
  @IsEmail()
  email!: string;

  @IsEnum(GuestOtpPurpose)
  purpose!: GuestOtpPurpose;

  @IsString()
  @MinLength(4)
  @MaxLength(8)
  otp!: string;
}

export class CreateGuestTicketDto {
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  requesterName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsEnum(GuestTicketPriority)
  priority?: GuestTicketPriority;
}

export class AddGuestTicketCommentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(4000)
  body!: string;
}

export class TicketTypingDto {
  @IsBoolean()
  typing!: boolean;
}

export class TicketCallSdpDto {
  @IsString()
  type!: string;

  @IsString()
  sdp!: string;
}

export class TicketCallIceDto {
  @IsString()
  candidate!: string;

  @IsOptional()
  @IsString()
  sdpMid?: string | null;

  @IsOptional()
  @IsInt()
  sdpMLineIndex?: number | null;
}

export enum TicketCallAction {
  INVITE = 'invite',
  ACCEPT = 'accept',
  REJECT = 'reject',
  HANGUP = 'hangup',
  ICE = 'ice',
  /** Keep call alive while UI is open; missing heartbeats end the call. */
  HEARTBEAT = 'heartbeat',
}

export class TicketCallSignalDto {
  @IsEnum(TicketCallAction)
  action!: TicketCallAction;

  @IsOptional()
  @ValidateNested()
  @Type(() => TicketCallSdpDto)
  sdp?: TicketCallSdpDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => TicketCallIceDto)
  ice?: TicketCallIceDto;
}
