import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PresenceStatus } from '@prisma/client';
import { DEFAULT_MONITORING_POLICY } from '@pms/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  ActivityBatchDto,
  AgentEnrollDto,
  HeartbeatDto,
  PauseDto,
  PolicyAcceptDto,
  ScreenshotCompleteDto,
  ScreenshotPresignDto,
} from './dto/agent.dto';
import { DeviceAuth } from '../../common/decorators/device.decorator';

@Injectable()
export class AgentService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private configService: ConfigService,
    private storage: StorageService,
  ) {}

  async enroll(dto: AgentEnrollDto) {
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email.toLowerCase(), deletedAt: null, isActive: true },
      include: { employeeProfile: true },
    });
    if (!user?.employeeProfile) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');

    const existing = await this.prisma.monitoringDevice.findUnique({
      where: { deviceFingerprint: dto.deviceFingerprint },
    });

    const deviceToken = await this.jwt.signAsync(
      { sub: 'pending', typ: 'device' },
      {
        secret: this.configService.getOrThrow('DEVICE_JWT_SECRET'),
        expiresIn: this.configService.get('DEVICE_JWT_EXPIRES_IN', '30d'),
      },
    );

    // Create/update device first to get id, then re-sign with real sub
    const device = existing
      ? await this.prisma.monitoringDevice.update({
          where: { id: existing.id },
          data: {
            employeeId: user.employeeProfile.id,
            userId: user.id,
            deviceName: dto.deviceName,
            osName: dto.osName,
            osVersion: dto.osVersion,
            agentVersion: dto.agentVersion,
            isRevoked: false,
            lastPresence: PresenceStatus.ACTIVE,
          },
        })
      : await this.prisma.monitoringDevice.create({
          data: {
            employeeId: user.employeeProfile.id,
            userId: user.id,
            deviceName: dto.deviceName,
            deviceFingerprint: dto.deviceFingerprint,
            osName: dto.osName,
            osVersion: dto.osVersion,
            agentVersion: dto.agentVersion,
            lastPresence: PresenceStatus.ACTIVE,
          },
        });

    const realToken = await this.jwt.signAsync(
      { sub: device.id, typ: 'device' },
      {
        secret: this.configService.getOrThrow('DEVICE_JWT_SECRET'),
        expiresIn: this.configService.get('DEVICE_JWT_EXPIRES_IN', '30d'),
      },
    );

    await this.prisma.monitoringDevice.update({
      where: { id: device.id },
      data: { deviceTokenHash: createHash('sha256').update(realToken).digest('hex') },
    });

    void deviceToken;

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email },
      {
        secret: this.configService.getOrThrow('JWT_ACCESS_SECRET'),
        expiresIn: this.configService.get('JWT_ACCESS_EXPIRES_IN', '12h'),
      },
    );

    return {
      deviceId: device.id,
      deviceToken: realToken,
      accessToken,
      employeeId: user.employeeProfile.id,
      user: { id: user.id, email: user.email, fullName: user.fullName },
    };
  }

  async getConfig(device: DeviceAuth) {
    const policy =
      (await this.prisma.monitoringPolicy.findFirst({ where: { isDefault: true } })) ||
      (await this.prisma.monitoringPolicy.create({
        data: {
          name: 'Default Monitoring Policy',
          isDefault: true,
          config: DEFAULT_MONITORING_POLICY,
          version: 1,
        },
      }));

    const employee = await this.prisma.employeeProfile.findUnique({
      where: { id: device.employeeId },
    });

    const acceptance = await this.prisma.monitoringPolicyAcceptance.findFirst({
      where: {
        userId: device.userId,
        policyId: policy.id,
        policyVersion: policy.version,
      },
    });

    return {
      policy: {
        id: policy.id,
        version: policy.version,
        config: policy.config,
        accepted: Boolean(acceptance),
      },
      workSchedule: employee?.workSchedule ?? null,
      privacy: {
        noKeylogging: true,
        noClipboard: true,
        noWebcam: true,
        noMicrophone: true,
        visibleIndicatorRequired: true,
        neverCaptureWhenLocked: true,
        captureOnlyDuringWorkHours: true,
      },
    };
  }

  async acceptPolicy(device: DeviceAuth, dto: PolicyAcceptDto) {
    await this.prisma.monitoringPolicyAcceptance.upsert({
      where: {
        policyId_userId_policyVersion: {
          policyId: dto.policyId,
          userId: device.userId,
          policyVersion: dto.policyVersion,
        },
      },
      create: {
        policyId: dto.policyId,
        userId: device.userId,
        policyVersion: dto.policyVersion,
      },
      update: { acceptedAt: new Date() },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'POLICY_ACCEPTED',
        occurredAt: new Date(),
        payload: { policyId: dto.policyId, version: dto.policyVersion },
      },
    });

    return { success: true };
  }

  async heartbeat(device: DeviceAuth, dto: HeartbeatDto) {
    await this.prisma.monitoringDevice.update({
      where: { id: device.deviceId },
      data: {
        lastHeartbeatAt: new Date(),
        lastPresence: dto.presence,
        agentVersion: dto.agentVersion,
      },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'HEARTBEAT',
        occurredAt: new Date(),
        payload: {
          presence: dto.presence,
          currentTaskId: dto.currentTaskId,
          meta: dto.meta as object | undefined,
        },
      },
    });

    return { ok: true, serverTime: new Date().toISOString() };
  }

  async startSession(device: DeviceAuth, startedAt?: string) {
    const session = await this.prisma.monitoringSession.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        startedAt: startedAt ? new Date(startedAt) : new Date(),
      },
    });
    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'SHIFT_STARTED',
        occurredAt: session.startedAt,
      },
    });
    return session;
  }

  async endSession(device: DeviceAuth, endedAt?: string) {
    const open = await this.prisma.monitoringSession.findFirst({
      where: { deviceId: device.deviceId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!open) throw new BadRequestException('No open session');
    return this.prisma.monitoringSession.update({
      where: { id: open.id },
      data: { endedAt: endedAt ? new Date(endedAt) : new Date() },
    });
  }

  async activityBatch(device: DeviceAuth, dto: ActivityBatchDto) {
    if (!dto.samples?.length) return { inserted: 0 };
    await this.prisma.monitoringActivitySample.createMany({
      data: dto.samples.map((s) => ({
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        sampledAt: new Date(s.sampledAt),
        presence: s.presence,
        currentTaskId: s.currentTaskId,
        activeSec: s.activeSec ?? 0,
        idleSec: s.idleSec ?? 0,
        meta: (s.meta as object | undefined) ?? undefined,
      })),
    });
    return { inserted: dto.samples.length };
  }

  async screenshotPresign(device: DeviceAuth, dto: ScreenshotPresignDto) {
    const key = `screenshots/${device.employeeId}/${device.deviceId}/${randomUUID()}.png`;
    const signed = await this.storage.getUploadUrl(key, dto.contentType);
    return { ...signed, capturedAt: dto.capturedAt, taskId: dto.taskId };
  }

  async screenshotComplete(device: DeviceAuth, dto: ScreenshotCompleteDto) {
    const shot = await this.prisma.itScreenshot.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        taskId: dto.taskId,
        storageKey: dto.storageKey,
        contentType: dto.contentType ?? 'image/png',
        sizeBytes: dto.sizeBytes,
        width: dto.width,
        height: dto.height,
        capturedAt: new Date(dto.capturedAt),
      },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'SCREENSHOT_CAPTURED',
        occurredAt: shot.capturedAt,
        payload: { screenshotId: shot.id },
      },
    });

    return shot;
  }

  async pause(device: DeviceAuth, dto: PauseDto) {
    const open = await this.prisma.monitoringPauseEvent.findFirst({
      where: { deviceId: device.deviceId, endedAt: null },
    });
    if (open) return open;

    const pause = await this.prisma.monitoringPauseEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        reason: dto.reason,
      },
    });

    await this.prisma.monitoringDevice.update({
      where: { id: device.deviceId },
      data: { lastPresence: PresenceStatus.PAUSED },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'BREAK_PAUSE',
        occurredAt: pause.startedAt,
        payload: { reason: dto.reason },
      },
    });

    return pause;
  }

  async resume(device: DeviceAuth) {
    const open = await this.prisma.monitoringPauseEvent.findFirst({
      where: { deviceId: device.deviceId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    });
    if (!open) throw new BadRequestException('No active pause');

    const updated = await this.prisma.monitoringPauseEvent.update({
      where: { id: open.id },
      data: { endedAt: new Date() },
    });

    await this.prisma.monitoringDevice.update({
      where: { id: device.deviceId },
      data: { lastPresence: PresenceStatus.ACTIVE },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: device.employeeId,
        deviceId: device.deviceId,
        eventType: 'BREAK_RESUME',
        occurredAt: new Date(),
      },
    });

    return updated;
  }
}
