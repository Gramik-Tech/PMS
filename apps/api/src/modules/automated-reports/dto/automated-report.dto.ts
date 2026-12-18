import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UpdateAutomatedReportSettingsDto {
  @IsOptional()
  @IsIn(['it', 'finance'])
  reportKey?: 'it' | 'finance';

  @IsOptional()
  @IsBoolean()
  morningEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  eveningEnabled?: boolean;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  morningTime?: string;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  eveningTime?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  toEmails?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ccEmails?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  bccEmails?: string[];

  @IsOptional()
  @IsString()
  locationFilter?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  employeeIds?: string[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  workingDays?: number[];

  @IsOptional()
  @IsBoolean()
  sendIndividual?: boolean;

  @IsOptional()
  @IsBoolean()
  sendConsolidated?: boolean;
}

export class SendReportDto {
  @IsIn(['morning', 'evening'])
  type!: 'morning' | 'evening';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @IsIn(['it', 'finance'])
  reportKey?: 'it' | 'finance';
}
