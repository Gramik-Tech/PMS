import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { PermissionKey } from '@pms/shared';
import { MonitoringService } from './monitoring.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { StorageService } from '../storage/storage.service';

@Controller('monitoring')
@UseGuards(PermissionsGuard)
export class MonitoringController {
  constructor(
    private monitoring: MonitoringService,
    private storage: StorageService,
  ) {}

  @Get('dashboard')
  @RequirePermissions(PermissionKey.MONITORING_EMPLOYEES)
  dashboard() {
    return this.monitoring.dashboard();
  }

  @Get('employees')
  @RequirePermissions(PermissionKey.MONITORING_EMPLOYEES)
  employees() {
    return this.monitoring.employees();
  }

  @Get('employees/:id/timeline')
  @RequirePermissions(PermissionKey.MONITORING_EMPLOYEES)
  timeline(
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.monitoring.timeline(id, from, to);
  }

  @Get('screenshots')
  @RequirePermissions(PermissionKey.SCREENSHOTS_READ)
  screenshots(
    @Query('employeeId') employeeId?: string,
    @Query('deviceId') deviceId?: string,
    @Query('taskId') taskId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.monitoring.screenshots({ employeeId, deviceId, taskId, from, to });
  }

  @Get('screenshots/:id/download')
  @RequirePermissions(PermissionKey.SCREENSHOTS_DOWNLOAD)
  download(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.monitoring.screenshotDownload(id, user);
  }

  @Get('screenshots/:id/preview')
  @RequirePermissions(PermissionKey.SCREENSHOTS_READ)
  async preview(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const result = await this.monitoring.screenshotPreview(id, user);
    if (result.mode === 'redirect') {
      return res.redirect(result.url);
    }
    res.setHeader('Content-Type', result.contentType);
    result.file.stream.pipe(res);
  }

  @Public()
  @Get('screenshots/file')
  async file(@Query('token') token: string, @Res() res: Response) {
    const file = this.storage.resolveLocalDownload(token);
    if (!file) throw new NotFoundException('File not found or token expired');
    res.setHeader('Content-Type', 'image/png');
    file.stream.pipe(res);
  }

  @Get('devices')
  @RequirePermissions(PermissionKey.DEVICES_READ)
  devices() {
    return this.monitoring.devices();
  }

  @Get('reports')
  @RequirePermissions(PermissionKey.MONITORING_REPORTS)
  reportsRedirectNote() {
    return {
      message: 'Use /api/v1/reports endpoints for detailed analytics exports',
    };
  }
}
