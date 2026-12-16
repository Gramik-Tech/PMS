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
import { EmployeeChatService } from './employee-chat.service';
import {
  CreateEmployeeDto,
  DayLeaveQueryDto,
  EmployeeChatMessageDto,
  UpdateEmployeeDto,
  UpsertDayLeaveDto,
} from './dto/employee.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('employees')
@UseGuards(PermissionsGuard)
export class EmployeesController {
  constructor(
    private employees: EmployeesService,
    private employeeChat: EmployeeChatService,
  ) {}

  @Get()
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  list(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    return this.employees.list(user, search);
  }

  @Get('departments')
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  listDepartments(@CurrentUser() user: AuthUser) {
    return this.employees.listDepartments(user);
  }

  @Post()
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateEmployeeDto) {
    return this.employees.create(dto, user);
  }

  /** Planning-only day leaves for a date (not HR attendance). */
  @Get('day-leaves')
  @RequirePermissions(PermissionKey.TASKS_READ)
  listDayLeaves(@Query() query: DayLeaveQueryDto) {
    return this.employees.listDayLeaves(query.date);
  }

  /** Unread employee-chat badges for planning / header. */
  @Get('chat/unread')
  @RequirePermissions(PermissionKey.TASKS_READ)
  chatUnread(
    @CurrentUser() user: AuthUser,
    @Query('employeeIds') employeeIds?: string,
  ) {
    const ids = employeeIds
      ? employeeIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    return this.employeeChat.unreadByEmployee(user, ids);
  }

  @Get(':id/chat')
  @RequirePermissions(PermissionKey.TASKS_READ)
  listChat(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.employeeChat.list(id, user);
  }

  @Post(':id/chat')
  @RequirePermissions(PermissionKey.TASKS_READ)
  sendChat(
    @Param('id') id: string,
    @Body() dto: EmployeeChatMessageDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.employeeChat.send(id, dto.body, user);
  }

  @Post(':id/chat/read')
  @RequirePermissions(PermissionKey.TASKS_READ)
  markChatRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.employeeChat.markRead(id, user);
  }

  @Post(':id/day-leave')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  upsertDayLeave(
    @Param('id') id: string,
    @Body() dto: UpsertDayLeaveDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.employees.upsertDayLeave(id, dto, user.userId, user);
  }

  @Delete(':id/day-leave')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  removeDayLeave(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
  ) {
    return this.employees.removeDayLeave(id, date, user);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  get(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.employees.get(id, user);
  }

  @Put(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.employees.update(id, dto, user);
  }
}
