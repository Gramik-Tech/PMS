import { Controller, Get, UseGuards } from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { DashboardService } from './dashboard.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@Controller('dashboard')
@UseGuards(PermissionsGuard)
export class DashboardController {
  constructor(private dashboard: DashboardService) {}

  @Get('summary')
  @RequirePermissions(PermissionKey.MONITORING_READ)
  summary() {
    return this.dashboard.summary();
  }

  /** Available to employees (tasks.read) — All employees + Free from task board. */
  @Get('workforce')
  @RequirePermissions(PermissionKey.TASKS_READ)
  workforce() {
    return this.dashboard.workforce();
  }
}
