import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { AutomatedReportsService } from './automated-reports.service';
import {
  SendReportDto,
  UpdateAutomatedReportSettingsDto,
} from './dto/automated-report.dto';

@Controller('automated-reports')
@UseGuards(PermissionsGuard)
export class AutomatedReportsController {
  constructor(private reports: AutomatedReportsService) {}

  @Get('settings')
  @RequirePermissions(PermissionKey.SETTINGS_READ)
  settings(
    @CurrentUser() user: AuthUser,
    @Query('reportKey') reportKey?: 'it' | 'finance',
  ) {
    return this.reports.getSettingsForUser(
      user,
      reportKey === 'finance' ? 'finance' : reportKey === 'it' ? 'it' : undefined,
    );
  }

  @Put('settings')
  @RequirePermissions(PermissionKey.SETTINGS_WRITE)
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateAutomatedReportSettingsDto,
  ) {
    return this.reports.updateSettings(user, dto);
  }

  @Get('preview')
  @RequirePermissions(PermissionKey.SETTINGS_READ)
  preview(
    @CurrentUser() user: AuthUser,
    @Query('type') type: 'morning' | 'evening' = 'evening',
    @Query('date') date?: string,
    @Query('reportKey') reportKey?: 'it' | 'finance',
  ) {
    return this.reports.previewHtml(
      user,
      type === 'morning' ? 'morning' : 'evening',
      date,
      reportKey === 'finance' ? 'finance' : reportKey === 'it' ? 'it' : undefined,
    );
  }

  /** Preview button — generates report and sends email. */
  @Post('preview-send')
  @RequirePermissions(PermissionKey.SETTINGS_WRITE)
  previewSend(@CurrentUser() user: AuthUser, @Body() dto: SendReportDto) {
    return this.reports.previewAndSend(user, dto.type, dto.date, dto.reportKey);
  }

  @Post('send-test')
  @RequirePermissions(PermissionKey.SETTINGS_WRITE)
  sendTest(@CurrentUser() user: AuthUser, @Body() dto: SendReportDto) {
    return this.reports.sendTest(user, dto.type, dto.date, dto.reportKey);
  }

  @Post('send-now')
  @RequirePermissions(PermissionKey.SETTINGS_WRITE)
  sendNow(@CurrentUser() user: AuthUser, @Body() dto: SendReportDto) {
    return this.reports.sendNow(user, dto.type, dto.date, dto.reportKey);
  }

  @Get('history')
  @RequirePermissions(PermissionKey.SETTINGS_READ)
  history(@CurrentUser() user: AuthUser, @Query('take') take?: string) {
    return this.reports.history(user, take ? Number(take) : 50);
  }
}
