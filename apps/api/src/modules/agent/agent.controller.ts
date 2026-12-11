import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AgentService } from './agent.service';
import {
  ActivityBatchDto,
  AgentEnrollDto,
  HeartbeatDto,
  PauseDto,
  PolicyAcceptDto,
  ScreenshotCompleteDto,
  ScreenshotDirectUploadDto,
  ScreenshotPresignDto,
  SessionEndDto,
  SessionStartDto,
} from './dto/agent.dto';
import { Public } from '../../common/decorators/public.decorator';
import { DeviceAuthGuard } from '../../common/guards/device-auth.guard';
import { CurrentDevice, DeviceAuth } from '../../common/decorators/device.decorator';
import { StorageService } from '../storage/storage.service';

@Controller('agent')
export class AgentController {
  constructor(
    private agent: AgentService,
    private storage: StorageService,
  ) {}

  @Public()
  @Post('enroll')
  enroll(@Body() dto: AgentEnrollDto) {
    return this.agent.enroll(dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Get('config')
  config(@CurrentDevice() device: DeviceAuth) {
    return this.agent.getConfig(device);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('policy/accept')
  acceptPolicy(@CurrentDevice() device: DeviceAuth, @Body() dto: PolicyAcceptDto) {
    return this.agent.acceptPolicy(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('heartbeat')
  heartbeat(@CurrentDevice() device: DeviceAuth, @Body() dto: HeartbeatDto) {
    return this.agent.heartbeat(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('sessions/start')
  startSession(@CurrentDevice() device: DeviceAuth, @Body() dto: SessionStartDto) {
    return this.agent.startSession(device, dto.startedAt);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('sessions/end')
  endSession(@CurrentDevice() device: DeviceAuth, @Body() dto: SessionEndDto) {
    return this.agent.endSession(device, dto.endedAt);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('activity/batch')
  activityBatch(@CurrentDevice() device: DeviceAuth, @Body() dto: ActivityBatchDto) {
    return this.agent.activityBatch(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('screenshots/presign')
  screenshotPresign(
    @CurrentDevice() device: DeviceAuth,
    @Body() dto: ScreenshotPresignDto,
  ) {
    return this.agent.screenshotPresign(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('screenshots/complete')
  screenshotComplete(
    @CurrentDevice() device: DeviceAuth,
    @Body() dto: ScreenshotCompleteDto,
  ) {
    return this.agent.screenshotComplete(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('screenshots/direct-upload')
  async screenshotDirectUpload(
    @CurrentDevice() _device: DeviceAuth,
    @Body() dto: ScreenshotDirectUploadDto,
  ) {
    const raw = dto.imageBase64.includes(',')
      ? dto.imageBase64.split(',')[1]
      : dto.imageBase64;
    const body = Buffer.from(raw, 'base64');
    return this.storage.saveDirectUpload(
      dto.uploadToken,
      body,
      dto.contentType || 'image/png',
    );
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('pause')
  pause(@CurrentDevice() device: DeviceAuth, @Body() dto: PauseDto) {
    return this.agent.pause(device, dto);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Post('resume')
  resume(@CurrentDevice() device: DeviceAuth) {
    return this.agent.resume(device);
  }
}
