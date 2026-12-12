import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { FreeFromTaskService } from './free-from-task.service';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, FreeFromTaskService],
  exports: [NotificationsService, FreeFromTaskService],
})
export class NotificationsModule {}
