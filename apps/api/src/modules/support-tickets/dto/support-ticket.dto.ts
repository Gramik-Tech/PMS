import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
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
