import { Controller, Get, Header, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { PermissionKey } from '@pms/shared';
import { ReportsService } from './reports.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@Controller('reports')
@UseGuards(PermissionsGuard)
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get()
  @RequirePermissions(PermissionKey.MONITORING_REPORTS)
  analytics(@Query('period') period?: 'daily' | 'weekly' | 'monthly') {
    return this.reports.analytics(period || 'weekly');
  }

  @Get('export.csv')
  @RequirePermissions(PermissionKey.MONITORING_REPORTS)
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="pms-report.csv"')
  async csv(@Query('period') period?: 'daily' | 'weekly' | 'monthly') {
    return this.reports.exportCsv(period || 'weekly');
  }

  @Get('export.xlsx')
  @RequirePermissions(PermissionKey.MONITORING_REPORTS)
  async xlsx(
    @Res() res: Response,
    @Query('period') period?: 'daily' | 'weekly' | 'monthly',
  ) {
    const buffer = await this.reports.exportExcel(period || 'weekly');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="pms-report.xlsx"');
    res.send(buffer);
  }
}
