import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EmployeeStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatIstDate } from '../kpis/kpi-dashboard.util';
import {
  capDailyFreeSec,
  capPriorDailyFreeSec,
  clippedFreeSeconds,
  isFreeClockRunning,
} from './free-window.util';

/** Poll for free-watch hygiene (leave / active timer). No bell notifications. */
const TICK_MS = 5 * 60 * 1000;

function toLeaveDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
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

  private todayFreeDay(now = new Date()) {
    return toLeaveDate(formatIstDate(now));
  }

  private sameFreeDay(freeDay: Date | null | undefined, today: Date) {
    if (!freeDay) return false;
    return freeDay.getTime() === today.getTime();
  }

  async markFree(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return;
    }
    const now = new Date();
    const today = this.todayFreeDay(now);
    const existing = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { dailyFreeSec: true, freeDay: true },
    });
    const dailyFreeSec = this.sameFreeDay(existing?.freeDay, today)
      ? capDailyFreeSec(existing?.dailyFreeSec ?? 0, now)
      : 0;
    await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
        dailyFreeSec,
        freeDay: today,
      },
      update: {
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
        dailyFreeSec,
        freeDay: today,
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
    const today = this.todayFreeDay(now);
    await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: true,
        lockedFreeSec: null,
        dailyFreeSec: 0,
        freeDay: today,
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
   * Adds the open free segment into dailyFreeSec (whole-day cumulative).
   */
  async lockFree(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: {
        freeSince: true,
        onBreak: true,
        lockedFreeSec: true,
        dailyFreeSec: true,
        freeDay: true,
      },
    });
    if (!watch) return null;
    if (watch.lockedFreeSec != null) return capDailyFreeSec(watch.lockedFreeSec);
    if (watch.onBreak) {
      await this.clearFree(employeeId);
      return null;
    }
    const now = new Date();
    const today = this.todayFreeDay(now);
    const priorDaily = this.sameFreeDay(watch.freeDay, today)
      ? capPriorDailyFreeSec(watch.dailyFreeSec, watch.freeSince, now)
      : 0;
    const segmentSec = clippedFreeSeconds(watch.freeSince, now, now);
    const dailyFreeSec = capDailyFreeSec(priorDaily + segmentSec, now);
    await this.prisma.employeeFreeFromTaskWatch.update({
      where: { employeeId },
      data: {
        lockedFreeSec: dailyFreeSec,
        dailyFreeSec,
        freeDay: today,
        lastNotifiedAt: null,
      },
    });
    return dailyFreeSec;
  }

  /** Frozen / daily free-from-task seconds while a work timer is active. */
  async lockedFreeStatus(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: { lockedFreeSec: true, dailyFreeSec: true, freeDay: true },
    });
    if (!watch) return { lockedFreeSec: null, dailyFreeSec: 0 };
    const now = new Date();
    const today = this.todayFreeDay(now);
    const dailyFreeSec = this.sameFreeDay(watch.freeDay, today)
      ? capDailyFreeSec(watch.dailyFreeSec, now)
      : 0;
    const locked =
      watch.lockedFreeSec != null
        ? capDailyFreeSec(watch.lockedFreeSec, now)
        : dailyFreeSec > 0
          ? dailyFreeSec
          : null;
    return {
      lockedFreeSec: locked,
      dailyFreeSec,
    };
  }

  /** Header free-from-task elapsed clock (suppressed while on break / locked). */
  async freeStatus(employeeId: string) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: {
        freeSince: true,
        onBreak: true,
        lockedFreeSec: true,
        dailyFreeSec: true,
        freeDay: true,
      },
    });
    if (!watch || watch.onBreak || watch.lockedFreeSec != null) {
      return {
        free: false as const,
        freeSince: null,
        dailyFreeSec: 0,
        freeClockRunning: false,
      };
    }
    const now = new Date();
    const today = this.todayFreeDay(now);
    const prior = this.sameFreeDay(watch.freeDay, today)
      ? capPriorDailyFreeSec(watch.dailyFreeSec, watch.freeSince, now)
      : 0;
    const running = isFreeClockRunning(now);
    const dailyFreeSec = running
      ? prior
      : capDailyFreeSec(prior + clippedFreeSeconds(watch.freeSince, now, now), now);
    return {
      free: true as const,
      freeSince: watch.freeSince.toISOString(),
      dailyFreeSec,
      freeClockRunning: running,
    };
  }

  /**
   * Like freeStatus, but if the employee has no active timer and no watch row yet,
   * start the free clock (without resetting an existing freeSince / daily total).
   */
  async ensureFreeStatus(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return {
        free: false as const,
        freeSince: null,
        dailyFreeSec: 0,
        freeClockRunning: false,
      };
    }
    const today = this.todayFreeDay();
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: {
        freeSince: true,
        onBreak: true,
        lockedFreeSec: true,
        dailyFreeSec: true,
        freeDay: true,
      },
    });
    if (watch?.onBreak) {
      return {
        free: false as const,
        freeSince: null,
        dailyFreeSec: 0,
        freeClockRunning: false,
      };
    }
    const now = new Date();
    const running = isFreeClockRunning(now);
    const dailyFreeSec = this.sameFreeDay(watch?.freeDay, today)
      ? watch?.freeSince
        ? capPriorDailyFreeSec(watch.dailyFreeSec ?? 0, watch.freeSince, now)
        : capDailyFreeSec(watch?.dailyFreeSec ?? 0, now)
      : 0;
    // Stale lock after timer ended without markFree — resume free clock, keep daily total.
    if (watch?.lockedFreeSec != null) {
      const lockedDaily = capDailyFreeSec(watch.lockedFreeSec, now);
      await this.prisma.employeeFreeFromTaskWatch.update({
        where: { employeeId },
        data: {
          freeSince: now,
          lockedFreeSec: null,
          lastNotifiedAt: null,
          onBreak: false,
          dailyFreeSec: lockedDaily,
          freeDay: today,
        },
      });
      return {
        free: true as const,
        freeSince: now.toISOString(),
        dailyFreeSec: lockedDaily,
        freeClockRunning: running,
      };
    }
    if (watch) {
      if (!this.sameFreeDay(watch.freeDay, today)) {
        await this.prisma.employeeFreeFromTaskWatch.update({
          where: { employeeId },
          data: { dailyFreeSec: 0, freeDay: today },
        });
        return {
          free: true as const,
          freeSince: watch.freeSince.toISOString(),
          dailyFreeSec: running
            ? 0
            : clippedFreeSeconds(watch.freeSince, now, now),
          freeClockRunning: running,
        };
      }
      if (dailyFreeSec !== (watch.dailyFreeSec ?? 0)) {
        await this.prisma.employeeFreeFromTaskWatch.update({
          where: { employeeId },
          data: { dailyFreeSec, freeDay: today },
        });
      }
      return {
        free: true as const,
        freeSince: watch.freeSince.toISOString(),
        dailyFreeSec: running
          ? dailyFreeSec
          : capDailyFreeSec(
              dailyFreeSec + clippedFreeSeconds(watch.freeSince, now, now),
              now,
            ),
        freeClockRunning: running,
      };
    }
    const row = await this.prisma.employeeFreeFromTaskWatch.upsert({
      where: { employeeId },
      create: {
        employeeId,
        freeSince: now,
        lastNotifiedAt: null,
        onBreak: false,
        lockedFreeSec: null,
        dailyFreeSec: 0,
        freeDay: today,
      },
      update: {},
      select: {
        freeSince: true,
        onBreak: true,
        lockedFreeSec: true,
        dailyFreeSec: true,
        freeDay: true,
      },
    });
    if (row.onBreak || row.lockedFreeSec != null) {
      return {
        free: false as const,
        freeSince: null,
        dailyFreeSec: 0,
        freeClockRunning: false,
      };
    }
    const createdDaily = this.sameFreeDay(row.freeDay, today)
      ? capDailyFreeSec(row.dailyFreeSec, now)
      : 0;
    return {
      free: true as const,
      freeSince: row.freeSince.toISOString(),
      dailyFreeSec: running
        ? createdDaily
        : capDailyFreeSec(
            createdDaily + clippedFreeSeconds(row.freeSince, now, now),
            now,
          ),
      freeClockRunning: running,
    };
  }

  /** Today's cumulative free-from-task seconds (includes live open segment when free). */
  async todayFreeSec(employeeId: string, now = new Date()) {
    const watch = await this.prisma.employeeFreeFromTaskWatch.findUnique({
      where: { employeeId },
      select: {
        freeSince: true,
        onBreak: true,
        lockedFreeSec: true,
        dailyFreeSec: true,
        freeDay: true,
      },
    });
    if (!watch) return 0;
    const today = this.todayFreeDay(now);
    const sameDay = this.sameFreeDay(watch.freeDay, today);
    if (watch.lockedFreeSec != null) {
      return sameDay ? capDailyFreeSec(watch.lockedFreeSec, now) : 0;
    }
    const prior = sameDay
      ? capPriorDailyFreeSec(watch.dailyFreeSec, watch.freeSince, now)
      : 0;
    if (watch.onBreak) return prior;
    return capDailyFreeSec(prior + clippedFreeSeconds(watch.freeSince, now, now), now);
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
      // Keep free-watch rows in sync only — do not create FREE_FROM_TASK bell alerts.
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

        if (await this.isOnLeaveToday(watch.employeeId, emp.status)) {
          await this.clearFree(watch.employeeId);
          continue;
        }

        // On break — keep watch; resume free clock when they leave break.
        if (watch.onBreak) {
          continue;
        }

        // Already locked while working — keep frozen free time.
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
        }
      }
    } catch (err) {
      this.logger.error(
        `Free-from-task watch sync failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
