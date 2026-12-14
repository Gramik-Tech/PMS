import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { EmployeeChatService } from './employee-chat.service';
import { EmployeesController } from './employees.controller';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [EmployeesController],
  providers: [EmployeesService, EmployeeChatService],
  exports: [EmployeesService, EmployeeChatService],
})
export class EmployeesModule {}
