import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AgentService } from './agent.service';
import { AgentController } from './agent.controller';
import { DeviceAuthGuard } from '../../common/guards/device-auth.guard';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AgentController],
  providers: [AgentService, DeviceAuthGuard],
})
export class AgentModule {}
