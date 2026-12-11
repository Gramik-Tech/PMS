import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PresenceStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';

function toLocalDateKey(d: Date) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function dayRange(dateStr?: string) {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(base);
  end.setHours(23, 59, 59, 999);
  return { start, end, date: dateStr || toLocalDateKey(start) };
}

@Injectable()
export class ActivityService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  async myActivity(user: AuthUser, date?: string) {
    if (!user.employeeId) {
      throw new ForbiddenException('Employee profile required');
    }

    const { start, end, date: day } = dayRange(date);
    const employeeId = user.employeeId;

    const [samples, sessions, screenshots, summary] = await Promise.all([
      this.prisma.monitoringActivitySample.findMany({
        where: {
          employeeId,
          sampledAt: { gte: start, lte: end },
        },
      }),
      this.prisma.itTaskWorkSession.findMany({
        where: {
          employeeId,
          startedAt: { gte: start, lte: end },
        },
        include: { task: { select: { id: true, title: true } } },
        orderBy: { startedAt: 'asc' },
      }),
      this.prisma.itScreenshot.findMany({
        where: {
          employeeId,
          capturedAt: { gte: start, lte: end },
        },
        include: {
          device: { select: { deviceName: true } },
          task: { select: { id: true, title: true } },
        },
        orderBy: { capturedAt: 'desc' },
      }),
      this.prisma.monitoringDailySummary.findFirst({
        where: {
          employeeId,
          summaryDate: start,
        },
      }),
    ]);

    const activeFromSamples = samples.reduce((n, s) => n + (s.activeSec || 0), 0);
    const idleFromSamples = samples.reduce((n, s) => n + (s.idleSec || 0), 0);

    const activeSeconds = summary?.activeSeconds || activeFromSamples;
    const idleSeconds = summary?.idleSeconds || idleFromSamples;
    const pausedSeconds = summary?.pausedSeconds || 0;

    let trackedSeconds = 0;
    const now = Date.now();
    for (const session of sessions) {
      if (session.isActive) {
        trackedSeconds +=
          (session.durationSec || 0) +
          Math.max(0, Math.floor((now - session.startedAt.getTime()) / 1000));
      } else {
        trackedSeconds += session.durationSec || 0;
      }
    }

    const monitored = activeSeconds + idleSeconds;
    const activityPercent =
      monitored > 0 ? Math.round((activeSeconds / monitored) * 1000) / 10 : 0;

    return {
      date: day,
      employeeId,
      trackedSeconds,
      trackedHours: Number((trackedSeconds / 3600).toFixed(2)),
      activeSeconds,
      idleSeconds,
      pausedSeconds,
      activityPercent,
      screenshotCount: screenshots.length,
      sessions: sessions.map((s) => ({
        id: s.id,
        taskId: s.taskId,
        taskTitle: s.task?.title || null,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        durationSec: s.isActive
          ? (s.durationSec || 0) +
            Math.max(0, Math.floor((now - s.startedAt.getTime()) / 1000))
          : s.durationSec,
        isActive: s.isActive,
      })),
      screenshots: screenshots.map((s) => ({
        id: s.id,
        capturedAt: s.capturedAt,
        deviceName: s.device?.deviceName || null,
        taskTitle: s.task?.title || null,
      })),
    };
  }

  async myScreenshotPreview(user: AuthUser, screenshotId: string) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');

    const shot = await this.prisma.itScreenshot.findUnique({ where: { id: screenshotId } });
    if (!shot) throw new NotFoundException('Screenshot not found');
    if (shot.employeeId !== user.employeeId) {
      throw new ForbiddenException('You can only view your own screenshots');
    }

    await this.prisma.monitoringAccessAudit.create({
      data: {
        actorUserId: user.userId,
        screenshotId,
        action: 'SELF_PREVIEW',
      },
    });

    if (this.storage.getDriver() === 'local') {
      const file = this.storage.openLocalFile(shot.storageKey);
      if (!file) throw new NotFoundException('Screenshot file missing');
      return { mode: 'stream' as const, file, contentType: shot.contentType || 'image/png' };
    }

    const signed = await this.storage.getDownloadUrl(shot.storageKey);
    return { mode: 'redirect' as const, url: signed.url };
  }

  private async ensureWebDevice(user: AuthUser) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');
    const fingerprint = `web:${user.employeeId}`;
    return this.prisma.monitoringDevice.upsert({
      where: { deviceFingerprint: fingerprint },
      create: {
        employeeId: user.employeeId,
        userId: user.userId,
        deviceName: 'Web Browser',
        osName: 'Web',
        agentVersion: 'web-1',
        deviceFingerprint: fingerprint,
        lastHeartbeatAt: new Date(),
        lastPresence: PresenceStatus.ACTIVE,
      },
      update: {
        employeeId: user.employeeId,
        userId: user.userId,
        isRevoked: false,
        lastHeartbeatAt: new Date(),
        lastPresence: PresenceStatus.ACTIVE,
      },
    });
  }

  async uploadMyScreenshot(
    user: AuthUser,
    dto: {
      imageBase64: string;
      contentType?: string;
      taskId?: string;
      width?: number;
      height?: number;
    },
  ) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');
    if (!dto.imageBase64?.trim()) throw new BadRequestException('imageBase64 required');

    const contentType = dto.contentType || 'image/png';
    const raw = dto.imageBase64.includes(',')
      ? dto.imageBase64.split(',')[1]
      : dto.imageBase64;
    const body = Buffer.from(raw, 'base64');
    if (!body.length) throw new BadRequestException('Invalid image data');

    const device = await this.ensureWebDevice(user);
    const key = `screenshots/${user.employeeId}/${device.id}/${randomUUID()}.png`;
    const saved = await this.storage.putObject(key, body, contentType);
    const capturedAt = new Date();

    const shot = await this.prisma.itScreenshot.create({
      data: {
        employeeId: user.employeeId,
        deviceId: device.id,
        taskId: dto.taskId || undefined,
        storageKey: saved.key,
        contentType: saved.contentType,
        sizeBytes: saved.sizeBytes,
        width: dto.width,
        height: dto.height,
        capturedAt,
      },
    });

    await this.prisma.monitoringAgentEvent.create({
      data: {
        employeeId: user.employeeId,
        deviceId: device.id,
        eventType: 'SCREENSHOT_CAPTURED',
        occurredAt: capturedAt,
        payload: { screenshotId: shot.id, source: 'web' },
      },
    });

    return {
      id: shot.id,
      capturedAt: shot.capturedAt,
      deviceName: device.deviceName,
      source: 'web' as const,
    };
  }
}
