import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PresenceStatus } from '@prisma/client';

export class AgentEnrollDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  deviceName!: string;

  @IsString()
  deviceFingerprint!: string;

  @IsOptional()
  @IsString()
  osName?: string;

  @IsOptional()
  @IsString()
  osVersion?: string;

  @IsOptional()
  @IsString()
  agentVersion?: string;
}

export class HeartbeatDto {
  @IsEnum(PresenceStatus)
  presence!: PresenceStatus;

  @IsOptional()
  @IsString()
  currentTaskId?: string;

  @IsOptional()
  @IsString()
  agentVersion?: string;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown>;
}

export class SessionStartDto {
  @IsOptional()
  @IsDateString()
  startedAt?: string;
}

export class SessionEndDto {
  @IsOptional()
  @IsDateString()
  endedAt?: string;
}

export class ActivitySampleDto {
  @IsDateString()
  sampledAt!: string;

  @IsEnum(PresenceStatus)
  presence!: PresenceStatus;

  @IsOptional()
  @IsString()
  currentTaskId?: string;

  @IsOptional()
  @IsInt()
  activeSec?: number;

  @IsOptional()
  @IsInt()
  idleSec?: number;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown>;
}

export class ActivityBatchDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActivitySampleDto)
  samples!: ActivitySampleDto[];
}

export class ScreenshotPresignDto {
  @IsString()
  contentType!: string;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsDateString()
  capturedAt!: string;
}

export class ScreenshotDirectUploadDto {
  @IsString()
  uploadToken!: string;

  @IsString()
  imageBase64!: string;

  @IsOptional()
  @IsString()
  contentType?: string;
}

export class ScreenshotCompleteDto {
  @IsString()
  storageKey!: string;

  @IsDateString()
  capturedAt!: string;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsOptional()
  @IsInt()
  sizeBytes?: number;

  @IsOptional()
  @IsInt()
  width?: number;

  @IsOptional()
  @IsInt()
  height?: number;

  @IsOptional()
  @IsString()
  contentType?: string;
}

export class PauseDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class PolicyAcceptDto {
  @IsString()
  policyId!: string;

  @IsInt()
  policyVersion!: number;
}
