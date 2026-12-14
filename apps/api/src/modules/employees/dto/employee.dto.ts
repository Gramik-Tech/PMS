import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsDateString,
  MinLength,
  IsObject,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  EmployeeDayLeaveType,
  EmployeeLocation,
  EmployeeStatus,
  SystemRole,
} from '@prisma/client';

export class CreateEmployeeDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  employeeCode!: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  designation?: string;

  /** Defaults to NOIDA when omitted (older clients / partial forms). */
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined ? undefined : value,
  )
  @IsEnum(EmployeeLocation)
  location?: EmployeeLocation;

  @IsOptional()
  @IsString()
  reportingManagerId?: string;

  @IsOptional()
  @IsDateString()
  joiningDate?: string;

  @IsOptional()
  @IsObject()
  workSchedule?: Record<string, unknown>;

  @IsOptional()
  @IsEnum(EmployeeStatus)
  status?: EmployeeStatus;

  @IsOptional()
  @IsEnum(SystemRole)
  role?: SystemRole;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  designation?: string;

  @IsOptional()
  @IsEnum(EmployeeLocation)
  location?: EmployeeLocation;

  @IsOptional()
  @IsString()
  reportingManagerId?: string;

  @IsOptional()
  @IsDateString()
  joiningDate?: string;

  @IsOptional()
  @IsObject()
  workSchedule?: Record<string, unknown>;

  @IsOptional()
  @IsEnum(EmployeeStatus)
  status?: EmployeeStatus;

  @IsOptional()
  isActive?: boolean;
}

export class UpsertDayLeaveDto {
  /** YYYY-MM-DD (Asia/Kolkata calendar day). */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsEnum(EmployeeDayLeaveType)
  leaveType?: EmployeeDayLeaveType;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class DayLeaveQueryDto {
  /** YYYY-MM-DD (Asia/Kolkata calendar day). Defaults to today IST. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

export class EmployeeChatMessageDto {
  @IsString()
  @MinLength(1)
  body!: string;
}
