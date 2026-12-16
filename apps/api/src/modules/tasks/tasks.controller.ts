import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PermissionKey, TaskStatus } from '@pms/shared';
import { TasksService } from './tasks.service';
import {
  AssignTaskDto,
  CommentTaskDto,
  CreateTaskDto,
  PlanningQueryDto,
  StatusTaskDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@Controller('it/tasks')
@UseGuards(PermissionsGuard)
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Get()
  @RequirePermissions(PermissionKey.TASKS_READ)
  list(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: TaskStatus,
    @Query('projectId') projectId?: string,
    @Query('search') search?: string,
    @Query('assigneeId') assigneeId?: string,
  ) {
    return this.tasks.list(user, { status, projectId, search, assigneeId });
  }

  /** Unified day plan: IT tasks + support tickets with lock time. */
  @Get('planning')
  @RequirePermissions(PermissionKey.TASKS_READ)
  planning(@CurrentUser() user: AuthUser, @Query() query: PlanningQueryDto) {
    return this.tasks.planning(user, query);
  }

  /** Active task/ticket timer for the current employee (browser leave guard). */
  @Get('active-timer')
  activeTimer(@CurrentUser() user: AuthUser) {
    return this.tasks.activeTimer(user);
  }

  @Post()
  @RequirePermissions(PermissionKey.TASKS_WRITE)
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: AuthUser) {
    return this.tasks.create(dto, user);
  }

  @Get('chat/unread')
  @RequirePermissions(PermissionKey.TASKS_READ)
  chatUnread(
    @CurrentUser() user: AuthUser,
    @Query('taskIds') taskIds?: string,
  ) {
    const ids = taskIds
      ? taskIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    return this.tasks.taskChatUnread(user, ids);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.TASKS_READ)
  get(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasks.get(id, user);
  }

  @Get(':id/comments')
  @RequirePermissions(PermissionKey.TASKS_READ)
  listComments(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasks.listComments(id, user);
  }

  @Post(':id/comments/read')
  @RequirePermissions(PermissionKey.TASKS_READ)
  markCommentsRead(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasks.markTaskChatRead(id, user);
  }

  @Put(':id')
  @RequirePermissions(PermissionKey.TASKS_WRITE)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasks.update(id, dto, user);
  }

  @Post(':id/assign')
  @RequirePermissions(PermissionKey.TASKS_ASSIGN)
  assign(
    @Param('id') id: string,
    @Body() dto: AssignTaskDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasks.assign(id, dto, user);
  }

  @Post(':id/status')
  @RequirePermissions(PermissionKey.TASKS_WRITE)
  status(
    @Param('id') id: string,
    @Body() dto: StatusTaskDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasks.changeStatus(id, dto, user);
  }

  @Post(':id/timer/start')
  @RequirePermissions(PermissionKey.TASKS_WRITE)
  startTimer(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasks.startTimer(id, user);
  }

  @Post(':id/timer/stop')
  @RequirePermissions(PermissionKey.TASKS_WRITE)
  stopTimer(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body?: { reason?: string },
  ) {
    return this.tasks.stopTimer(id, user, body?.reason);
  }

  @Post(':id/comments')
  @RequirePermissions(PermissionKey.TASKS_READ)
  comment(
    @Param('id') id: string,
    @Body() dto: CommentTaskDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasks.comment(id, dto, user);
  }
}
