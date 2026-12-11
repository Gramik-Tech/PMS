import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { CheckInStatus, KpiAssignmentStatus } from '@prisma/client';
import { PermissionKey } from '@pms/shared';
import { KpisService } from './kpis.service';
import { KpiDashboardService } from './kpi-dashboard.service';
import {
  AnswerCheckInDto,
  AskCheckInDto,
  CreateAssignmentDto,
  CreateKpiDto,
  ProgressDto,
  ReviewDto,
  SkipCheckInDto,
  UpdateAssignmentDto,
  UpdateKpiDto,
} from './dto/kpi.dto';
import { DashboardQueryDto } from './dto/kpi-dashboard.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@Controller('kpis')
@UseGuards(PermissionsGuard)
export class KpisController {
  constructor(
    private kpis: KpisService,
    private dashboard: KpiDashboardService,
  ) {}

  @Get('dashboard/filters')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardFilters(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.filters(user, query);
  }

  @Get('dashboard/overview')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardOverview(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.overview(user, query);
  }

  @Get('dashboard/summary')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardSummary(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.summary(user, query);
  }

  @Get('dashboard/locations')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardLocations(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.locationPerformance(user, query);
  }

  @Get('dashboard/employees')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardEmployees(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.employeePerformance(user, query);
  }

  @Get('dashboard/leaderboard')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardLeaderboard(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.leaderboard(user, query);
  }

  @Get('dashboard/working-hours')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardWorkingHours(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.workingHours(user, query);
  }

  @Get('dashboard/tasks')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardTasks(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.tasks(user, query);
  }

  @Get('dashboard/tickets')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardTickets(@CurrentUser() user: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.tickets(user, query);
  }

  @Get('dashboard/employees/:id')
  @RequirePermissions(PermissionKey.KPI_READ)
  dashboardEmployeeDetail(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: DashboardQueryDto,
  ) {
    return this.dashboard.employeeDetail(user, id, query);
  }

  @Get('dashboard/export')
  @RequirePermissions(PermissionKey.KPI_READ)
  async dashboardExport(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardQueryDto,
    @Res() res: Response,
  ) {
    const file = await this.dashboard.export(user, query);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.body);
  }

  @Get('summary')
  @RequirePermissions(PermissionKey.KPI_READ)
  summary(@CurrentUser() user: AuthUser) {
    return this.kpis.summary(user);
  }

  @Get('people')
  @RequirePermissions(PermissionKey.KPI_READ)
  people(@CurrentUser() user: AuthUser) {
    return this.kpis.people(user);
  }

  @Get('definitions')
  @RequirePermissions(PermissionKey.KPI_READ)
  listDefinitions(@CurrentUser() user: AuthUser) {
    return this.kpis.listDefinitions(user);
  }

  @Post('definitions')
  @RequirePermissions(PermissionKey.KPI_WRITE)
  createDefinition(@Body() dto: CreateKpiDto, @CurrentUser() user: AuthUser) {
    return this.kpis.createDefinition(dto, user);
  }

  @Put('definitions/:id')
  @RequirePermissions(PermissionKey.KPI_WRITE)
  updateDefinition(
    @Param('id') id: string,
    @Body() dto: UpdateKpiDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.updateDefinition(id, dto, user);
  }

  @Delete('definitions/:id')
  @RequirePermissions(PermissionKey.KPI_WRITE)
  archiveDefinition(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.kpis.archiveDefinition(id, user);
  }

  @Get('assignments')
  @RequirePermissions(PermissionKey.KPI_READ)
  listAssignments(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: KpiAssignmentStatus,
  ) {
    return this.kpis.listAssignments(user, employeeId, status);
  }

  @Post('assignments')
  @RequirePermissions(PermissionKey.KPI_WRITE)
  createAssignment(@Body() dto: CreateAssignmentDto, @CurrentUser() user: AuthUser) {
    return this.kpis.createAssignment(dto, user);
  }

  @Put('assignments/:id')
  @RequirePermissions(PermissionKey.KPI_READ)
  updateAssignment(
    @Param('id') id: string,
    @Body() dto: UpdateAssignmentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.updateAssignment(id, dto, user);
  }

  @Post('assignments/:id/progress')
  @RequirePermissions(PermissionKey.KPI_READ)
  addProgress(
    @Param('id') id: string,
    @Body() dto: ProgressDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.addProgress(id, dto, user);
  }

  @Post('assignments/:id/review')
  @RequirePermissions(PermissionKey.KPI_REVIEW)
  reviewAssignment(
    @Param('id') id: string,
    @Body() dto: ReviewDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.reviewAssignment(id, dto, user);
  }

  @Get('checkins')
  @RequirePermissions(PermissionKey.KPI_READ)
  listCheckIns(
    @CurrentUser() user: AuthUser,
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: CheckInStatus,
  ) {
    return this.kpis.listCheckIns(user, employeeId, status);
  }

  @Get('checkins/prompt')
  @RequirePermissions(PermissionKey.KPI_CHECKIN)
  prompt(@CurrentUser() user: AuthUser) {
    return this.kpis.prompt(user);
  }

  @Get('checkins/context')
  @RequirePermissions(PermissionKey.KPI_CHECKIN)
  context(@CurrentUser() user: AuthUser) {
    return this.kpis.checkInContext(user);
  }

  @Post('checkins/ask')
  @RequirePermissions(PermissionKey.KPI_WRITE)
  ask(@Body() dto: AskCheckInDto, @CurrentUser() user: AuthUser) {
    return this.kpis.ask(dto, user);
  }

  @Post('checkins/:id/answer')
  @RequirePermissions(PermissionKey.KPI_CHECKIN)
  answer(
    @Param('id') id: string,
    @Body() dto: AnswerCheckInDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.answer(id, dto, user);
  }

  @Post('checkins/:id/skip')
  @RequirePermissions(PermissionKey.KPI_CHECKIN)
  skip(
    @Param('id') id: string,
    @Body() dto: SkipCheckInDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.kpis.skip(id, dto, user);
  }
}
