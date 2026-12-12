import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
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
