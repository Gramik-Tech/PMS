import { Injectable, NotFoundException } from '@nestjs/common';
import { PresenceStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class MonitoringService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  async dashboard() {
    const offlineThreshold = new Date(Date.now() - 3 * 60 * 1000);
    const devices = await this.prisma.monitoringDevice.findMany({
      where: { isRevoked: false },
      include: {
        employee: { include: { user: { select: { fullName: true, email: true } } } },
      },
      orderBy: { lastHeartbeatAt: 'desc' },
    });

    return {
      employees: devices.map((d) => ({
        employeeId: d.employeeId,
        employeeName: d.employee?.user.fullName ?? 'Unassigned',
        deviceName: d.deviceName,
        osName: d.osName,
        agentVersion: d.agentVersion,
        status:
          !d.lastHeartbeatAt || d.lastHeartbeatAt < offlineThreshold
            ? PresenceStatus.OFFLINE
            : d.lastPresence,
        lastHeartbeatAt: d.lastHeartbeatAt,
      })),
    };
  }

  async employees() {
    const offlineThreshold = new Date(Date.now() - 3 * 60 * 1000);
    const profiles = await this.prisma.employeeProfile.findMany({
      where: { deletedAt: null },
      include: {
        user: { select: { fullName: true, email: true } },
        devices: { where: { isRevoked: false }, orderBy: { lastHeartbeatAt: 'desc' }, take: 1 },
        workSessions: { where: { isActive: true }, include: { task: true }, take: 1 },
        screenshots: { orderBy: { capturedAt: 'desc' }, take: 1 },
        pauseEvents: { where: { endedAt: null }, take: 1 },
      },
    });

    return profiles.map((p) => {
      const device = p.devices[0];
      const presence =
        !device?.lastHeartbeatAt || device.lastHeartbeatAt < offlineThreshold
          ? PresenceStatus.OFFLINE
          : device.lastPresence;
      return {
        id: p.id,
        name: p.user.fullName,
        email: p.user.email,
        deviceName: device?.deviceName ?? null,
        osName: device?.osName ?? null,
        status: presence,
        currentTask: p.workSessions[0]?.task?.title ?? null,
        lastHeartbeatAt: device?.lastHeartbeatAt ?? null,
        lastScreenshotAt: p.screenshots[0]?.capturedAt ?? null,
        agentVersion: device?.agentVersion ?? null,
        onBreak: p.pauseEvents.length > 0,
      };
    });
  }

  async timeline(employeeId: string, from?: string, to?: string) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, deletedAt: null },
    });
    if (!emp) throw new NotFoundException('Employee not found');

    const fromDate = from ? new Date(from) : new Date(Date.now() - 24 * 60 * 60 * 1000);
    const toDate = to ? new Date(to) : new Date();

    const events = await this.prisma.monitoringAgentEvent.findMany({
      where: {
        employeeId,
        occurredAt: { gte: fromDate, lte: toDate },
      },
      orderBy: { occurredAt: 'asc' },
    });

    return { employeeId, from: fromDate, to: toDate, events };
  }

  async screenshots(filters: {
    employeeId?: string;
    deviceId?: string;
    taskId?: string;
    from?: string;
    to?: string;
  }) {
    return this.prisma.itScreenshot.findMany({
      where: {
        employeeId: filters.employeeId,
        deviceId: filters.deviceId,
        taskId: filters.taskId,
        capturedAt: {
          gte: filters.from ? new Date(filters.from) : undefined,
          lte: filters.to ? new Date(filters.to) : undefined,
        },
      },
      include: {
        employee: { include: { user: { select: { fullName: true } } } },
        device: { select: { deviceName: true, osName: true } },
        task: { select: { id: true, title: true } },
      },
      orderBy: { capturedAt: 'desc' },
      take: 100,
    });
  }

  async screenshotDownload(id: string, user: AuthUser) {
    const shot = await this.prisma.itScreenshot.findUnique({ where: { id } });
    if (!shot) throw new NotFoundException('Screenshot not found');

    await this.prisma.monitoringAccessAudit.create({
      data: {
        actorUserId: user.userId,
        screenshotId: id,
        action: 'DOWNLOAD',
      },
    });

    return this.storage.getDownloadUrl(shot.storageKey);
  }

  async screenshotPreview(id: string, user: AuthUser) {
    const shot = await this.prisma.itScreenshot.findUnique({ where: { id } });
    if (!shot) throw new NotFoundException('Screenshot not found');

    await this.prisma.monitoringAccessAudit.create({
      data: {
        actorUserId: user.userId,
        screenshotId: id,
        action: 'PREVIEW',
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

  devices() {
    return this.prisma.monitoringDevice.findMany({
      where: { isRevoked: false },
      include: {
        employee: { include: { user: { select: { fullName: true, email: true } } } },
      },
      orderBy: { enrolledAt: 'desc' },
    });
  }
}
