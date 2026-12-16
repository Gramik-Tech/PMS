import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { DashboardService } from './dashboard.service';
import { WorkforceLiveService } from './workforce-live.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { resolveScopedDepartmentId } from '../../common/admin-department-scope.util';

@Controller('dashboard')
@UseGuards(PermissionsGuard)
export class DashboardController {
  constructor(
    private dashboard: DashboardService,
    private workforceLiveService: WorkforceLiveService,
  ) {}

  @Get('summary')
  @RequirePermissions(PermissionKey.MONITORING_READ)
  summary(@CurrentUser() user: AuthUser) {
    return this.dashboard.summary(user);
  }

  /** Available to employees (tasks.read) — All employees + Free from task board. */
  @Get('workforce')
  @RequirePermissions(PermissionKey.TASKS_READ)
  workforce(@CurrentUser() user: AuthUser) {
    return this.dashboard.workforce(user);
  }

  /**
   * Read-only unified daily workforce dashboard for all authenticated roles.
   * Permission: tasks.read (shared across Super Admin / Admin / PM / Employee).
   */
  @Get('workforce-live')
  @RequirePermissions(PermissionKey.TASKS_READ)
  workforceLive(
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
    @Query('location') location?: string,
    @Query('departmentId') departmentId?: string,
    @Query('search') search?: string,
    @Query('availability') availability?: string,
  ) {
    return this.workforceLiveService.overview({
      date,
      location,
      departmentId: resolveScopedDepartmentId(user, departmentId),
      search,
      availability,
      scopedDepartmentId: resolveScopedDepartmentId(user, null),
    });
  }

  @Get('workforce-live/employees/:id')
  @RequirePermissions(PermissionKey.TASKS_READ)
  workforceLiveEmployee(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('date') date?: string,
  ) {
    return this.workforceLiveService.employeeDetail(id, date, user);
  }
}
