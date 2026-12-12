import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { EmployeesService } from './employees.service';
import {
  CreateEmployeeDto,
  DayLeaveQueryDto,
  UpdateEmployeeDto,
  UpsertDayLeaveDto,
} from './dto/employee.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('employees')
@UseGuards(PermissionsGuard)
export class EmployeesController {
  constructor(private employees: EmployeesService) {}

  @Get()
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  list(@Query('search') search?: string) {
    return this.employees.list(search);
  }

  @Post()
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  create(@Body() dto: CreateEmployeeDto) {
    return this.employees.create(dto);
  }

  /** Planning-only day leaves for a date (not HR attendance). */
  @Get('day-leaves')
  @RequirePermissions(PermissionKey.TASKS_READ)
  listDayLeaves(@Query() query: DayLeaveQueryDto) {
    return this.employees.listDayLeaves(query.date);
  }

  @Post(':id/day-leave')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  upsertDayLeave(
    @Param('id') id: string,
    @Body() dto: UpsertDayLeaveDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.employees.upsertDayLeave(id, dto, user.userId);
  }

  @Delete(':id/day-leave')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  removeDayLeave(@Param('id') id: string, @Query('date') date?: string) {
    return this.employees.removeDayLeave(id, date);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  get(@Param('id') id: string) {
    return this.employees.get(id);
  }

  @Put(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(id, dto);
  }
}
