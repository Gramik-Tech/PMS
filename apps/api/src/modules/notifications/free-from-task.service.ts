import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EmployeeStatus, NotificationType, SystemRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatIstDate, IST } from '../kpis/kpi-dashboard.util';

const THIRTY_MIN_MS = 30 * 60 * 1000;
/** Poll less often — notify cadence is 30 min; every-minute ticks waste billable CPU. */
const TICK_MS = 5 * 60 * 1000;

/** Free-from-task alerts only during this IST window (inclusive). */
const NOTIFY_WINDOW_START_MIN = 9 * 60 + 30; // 09:30
const NOTIFY_WINDOW_END_MIN = 18 * 60; // 18:00

function toLeaveDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Minutes since midnight in Asia/Kolkata. */
function istMinutesNow(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute;
}

export function isWithinFreeNotifyWindow(now = new Date()): boolean {
  const mins = istMinutesNow(now);
  return mins >= NOTIFY_WINDOW_START_MIN && mins <= NOTIFY_WINDOW_END_MIN;
}

@Injectable()
export class FreeFromTaskService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FreeFromTaskService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.processDue();
    }, TICK_MS);
    // First pass shortly after boot so deploys don't wait a full poll interval.
    setTimeout(() => void this.processDue(), 8_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async markFree(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return;
    }
    const now = new Date();
    await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
      },
      update: {
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
      },
    });
  }

  /** Break: keep a watch row but suppress free-from-task notifications. */
  async markBreak(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return;
    }
    const now = new Date();
    await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: true,
        lockedFreeSec: null,
      },
      update: { onBreak: true, lastNotifiedAt: null },
    });
  }

  async clearFree(employeeId: string) {
    await this.prisma.employeeFreeFromTaskWatch.deleteMany({
      where: { employeeId },
    });
  }

  /**
   * Freeze free-from-task elapsed time when a work timer starts.
   * Keeps the locked duration so the header can show it while WORKING.
   */
  async lockFree(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { freeSince: true, onBreak: true, lockedFreeSec: true },
    });
    if (!watch) return null;
    if (watch.lockedFreeSec != null) return watch.lockedFreeSec;
    if (watch.onBreak) {
      await this.clearFree(employeeId);
      return null;
    }
    const lockedFreeSec = Math.max(
      0,
      Math.floor((Date.now() - watch.freeSince.getTime()) / 1000),
    );
    await this.prisma.employeeFreeFromTaskWatch.update({
      where: { employeeId },
      data: { lockedFreeSec, lastNotifiedAt: null },
    });
    return lockedFreeSec;
  }

  /** Frozen free-from-task seconds while a work timer is active (null if none). */
  async lockedFreeStatus(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { lockedFreeSec: true },
    });
    return { lockedFreeSec: watch?.lockedFreeSec ?? null };
  }

  /** Header free-from-task elapsed clock (suppressed while on break / locked). */
  async freeStatus(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { freeSince: true, onBreak: true, lockedFreeSec: true },
    });
    if (!watch || watch.onBreak || watch.lockedFreeSec != null) {
      return { free: false as const, freeSince: null };
    }
    return {
      free: true as const,
      freeSince: watch.freeSince.toISOString(),
    };
  }

  /**
   * Like freeStatus, but if the employee has no active timer and no watch row yet,
   * start the free clock (without resetting an existing freeSince).
   */
  async ensureFreeStatus(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return { free: false as const, freeSince: null };
    }
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { freeSince: true, onBreak: true, lockedFreeSec: true },
    });
    if (watch?.onBreak) {
      return { free: false as const, freeSince: null };
    }
    // Stale lock after timer ended without markFree — start a fresh free clock.
    if (watch?.lockedFreeSec != null) {
      const now = new Date();
      await this.prisma.employeeFreeFromTaskWatch.update({
        where: { employeeId },
        data: {
          freeSince: now,
          lockedFreeSec: null,
          lastNotifiedAt: null,
          onBreak: false,
        },
      });
      return { free: true as const, freeSince: now.toISOString() };
    }
    if (watch) {
      return {
        free: true as const,
        freeSince: watch.freeSince.toISOString(),
      };
    }
    const now = new Date();
    // Upsert so concurrent active-timer polls do not clash; never reset freeSince.
    const row = await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
      },
      update: {},
      select: { freeSince: true, onBreak: true, lockedFreeSec: true },
    });
    if (row.onBreak || row.lockedFreeSec != null) {
      return { free: false as const, freeSince: null };
    }
    return { free: true as const, freeSince: row.freeSince.toISOString() };
  }

  private async isOnLeaveToday(employeeId: string, employeeStatus?: EmployeeStatus | string) {
    if (employeeStatus === EmployeeStatus.ON_LEAVE || employeeStatus === 'ON_LEAVE') {
      return true;
    }
    const leaveDate = toLeaveDate(formatIstDate(new Date()));
    const dayLeave = await this.prisma.employeeDayLeave.findUnique({
      where: { employeeId_leaveDate: { employeeId, leaveDate } },
      select: { id: true },
    });
    return Boolean(dayLeave);
  }

  async processDue() {
    if (this.running) return;
    this.running = true;
    try {
      // Outside work notify hours — do not send (keep watches for later).
      if (!isWithinFreeNotifyWindow()) {
        return;
      }

      const now = Date.now();
      const watches = await this.prisma.employeeFreeFromTaskWatch.findMany({
        include: {
          employee: {
            select: {
              id: true,
              userId: true,
              status: true,
              deletedAt: true,
              user: { select: { id: true, fullName: true, isActive: true, deletedAt: true } },
            },
          },
        },
      });

      for (const watch of watches) {
        const emp = watch.employee;
        if (
          !emp ||
          emp.deletedAt ||
          emp.status !== 'ACTIVE' ||
          !emp.user?.isActive ||
          emp.user.deletedAt
        ) {
          await this.clearFree(watch.employeeId);
          continue;
        }

        // Day leave / status ON_LEAVE — no free-from-task notifications.
        if (await this.isOnLeaveToday(watch.employeeId, emp.status)) {
          await this.clearFree(watch.employeeId);
          continue;
        }

        // On break — suppress (do not clear; resume when they leave break).
        if (watch.onBreak) {
          continue;
        }

        // Already locked while working — keep frozen free time; no free alerts.
        if (watch.lockedFreeSec != null) {
          continue;
        }

        const [activeTask, activeTicket] = await Promise.all([
          this.prisma.itTaskWorkSession.findFirst({
            where: { employeeId: watch.employeeId, isActive: true },
            select: { id: true },
          }),
          this.prisma.guestTicketWorkSession.findFirst({
            where: { employeeId: watch.employeeId, isActive: true },
            select: { id: true },
          }),
        ]);

        if (activeTask || activeTicket) {
          // Freeze free duration instead of deleting so header can still show it.
          await this.lockFree(watch.employeeId);
          continue;
        }

        const sinceMs = watch.freeSince.getTime();
        const lastMs = watch.lastNotifiedAt?.getTime() ?? null;
        const due =
          lastMs == null
            ? now - sinceMs >= THIRTY_MIN_MS
            : now - lastMs >= THIRTY_MIN_MS;
        if (!due) continue;

        await this.notifyFree(emp.userId, emp.user.fullName, watch.employeeId);
        await this.prisma.employeeFreeFromTaskWatch.update({
          where: { employeeId: watch.employeeId },
          data: { lastNotifiedAt: new Date() },
        });
      }
    } catch (err) {
      this.logger.error(
        `Free-from-task notify failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }

  private async notifyFree(employeeUserId: string, fullName: string, employeeId: string) {
    const title = `${fullName} free from task`;
    const managers = await this.prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        roles: {
          some: {
            role: {
              key: {
                in: [
                  SystemRole.ADMIN,
                  SystemRole.SUPER_ADMIN,
                  SystemRole.PROJECT_MANAGER,
                ],
              },
            },
          },
        },
      },
      select: { id: true },
    });

    const userIds = new Set<string>([employeeUserId, ...managers.map((u) => u.id)]);
    const rows = [...userIds].map((userId) => ({
      userId,
      type: NotificationType.FREE_FROM_TASK,
      title,
      body: `${fullName} has no active timer and is free from task.`,
      meta: { employeeId, employeeUserId, fullName },
    }));

    if (rows.length === 0) return;
    await this.prisma.notification.createMany({ data: rows });
  }
}
