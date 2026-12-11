import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CheckInStatus,
  KpiAssignmentStatus,
  KpiCategory,
  KpiDirection,
  KpiFrequency,
  KpiSource,
  KpiUnit,
} from '@prisma/client';

export class CreateKpiDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(KpiCategory)
  category?: KpiCategory;

  @IsOptional()
  @IsEnum(KpiUnit)
  unit?: KpiUnit;

  @IsOptional()
  @IsEnum(KpiDirection)
  direction?: KpiDirection;

  @IsOptional()
  @IsEnum(KpiFrequency)
  frequency?: KpiFrequency;

  @IsOptional()
  @IsEnum(KpiSource)
  source?: KpiSource;

  @IsOptional()
  @IsNumber()
  defaultTarget?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateKpiDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(KpiCategory)
  category?: KpiCategory;

  @IsOptional()
  @IsEnum(KpiUnit)
  unit?: KpiUnit;

  @IsOptional()
  @IsEnum(KpiDirection)
  direction?: KpiDirection;

  @IsOptional()
  @IsEnum(KpiFrequency)
  frequency?: KpiFrequency;

  @IsOptional()
  @IsEnum(KpiSource)
  source?: KpiSource;

  @IsOptional()
  @IsNumber()
  defaultTarget?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateAssignmentDto {
  @IsString()
  kpiId!: string;

  @IsString()
  employeeId!: string;

  @IsOptional()
  @IsNumber()
  targetValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsNumber()
  currentValue?: number;

  @IsOptional()
  @IsDateString()
  periodStart?: string;

  @IsOptional()
  @IsDateString()
  periodEnd?: string;
}

export class UpdateAssignmentDto {
  @IsOptional()
  @IsNumber()
  targetValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsNumber()
  currentValue?: number;

  @IsOptional()
  @IsDateString()
  periodStart?: string;

  @IsOptional()
  @IsDateString()
  periodEnd?: string;

  @IsOptional()
  @IsEnum(KpiAssignmentStatus)
  status?: KpiAssignmentStatus;
}

export class ProgressDto {
  @IsNumber()
  value!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ReviewDto {
  @IsOptional()
  @IsNumber()
  currentValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewNote?: string;

  @IsOptional()
  @IsBoolean()
  close?: boolean;
}

export class AskCheckInDto {
  @IsString()
  employeeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  question?: string;
}

export class AnswerCheckInDto {
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  currentWork!: string;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsOptional()
  @IsString()
  assignmentId?: string;

  @IsOptional()
  @IsNumber()
  progressValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  blocker?: string;
}

export class SkipCheckInDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ListCheckInQuery {
  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsEnum(CheckInStatus)
  status?: CheckInStatus;
}
