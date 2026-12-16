import { Controller, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { FreeFromTaskService } from './free-from-task.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private notifications: NotificationsService,
    private freeFromTask: FreeFromTaskService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.notifications.list(user.userId);
  }

  @Get('unread-count')
  unreadCount(@CurrentUser() user: AuthUser) {
    return this.notifications.unreadCount(user.userId).then((count) => ({ count }));
  }

  @Post('read-all')
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.userId);
  }

  /** End break without starting a timer — employee is free for task alerts again. */
  @Post('break/end')
  async endBreak(@CurrentUser() user: AuthUser) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');
    await this.freeFromTask.markFree(user.employeeId);
    return { success: true };
  }

  @Post(':id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(user.userId, id);
  }
}
