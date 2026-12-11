import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class DashboardQueryDto {
  @IsOptional()
  @IsIn(['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom'])
  preset?: string = 'today';

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  taskStatus?: string;

  @IsOptional()
  @IsString()
  ticketStatus?: string;

  @IsOptional()
  @IsIn([
    'hours',
    'tasks',
    'tickets',
    'closure_rate',
    'highest_hours',
    'most_tasks',
    'most_tickets',
    'highest_closure',
  ])
  rankBy?: string = 'hours';

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['name', 'hours', 'tasks', 'tickets', 'closure', 'location', 'rank'])
  sortBy?: string = 'hours';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc' = 'desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;

  @IsOptional()
  @IsIn([
    'employees',
    'locations',
    'working_hours',
    'tasks',
    'tickets',
    'dashboard',
  ])
  report?: string = 'dashboard';

  @IsOptional()
  @IsIn(['csv', 'xlsx', 'pdf'])
  format?: string = 'xlsx';
}
