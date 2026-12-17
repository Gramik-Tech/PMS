import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EmployeeStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { formatIstDate } from '../kpis/kpi-dashboard.util';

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
      ? existing?.dailyFreeSec ?? 0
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
    if (watch.lockedFreeSec != null) return watch.lockedFreeSec;
    if (watch.onBreak) {
      await this.clearFree(employeeId);
      return null;
    }
    const today = this.todayFreeDay();
    const priorDaily = this.sameFreeDay(watch.freeDay, today) ? watch.dailyFreeSec : 0;
    const segmentSec = Math.max(
      0,
      Math.floor((Date.now() - watch.freeSince.getTime()) / 1000),
    );
    const dailyFreeSec = priorDaily + segmentSec;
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
    const today = this.todayFreeDay();
    const dailyFreeSec = this.sameFreeDay(watch.freeDay, today) ? watch.dailyFreeSec : 0;
    return {
      lockedFreeSec: watch.lockedFreeSec ?? (dailyFreeSec > 0 ? dailyFreeSec : null),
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
      return { free: false as const, freeSince: null, dailyFreeSec: 0 };
    }
    const today = this.todayFreeDay();
    const dailyFreeSec = this.sameFreeDay(watch.freeDay, today) ? watch.dailyFreeSec : 0;
    return {
      free: true as const,
      freeSince: watch.freeSince.toISOString(),
      dailyFreeSec,
    };
  }

  /**
   * Like freeStatus, but if the employee has no active timer and no watch row yet,
   * start the free clock (without resetting an existing freeSince / daily total).
   */
  async ensureFreeStatus(employeeId: string) {
    if (await this.isOnLeaveToday(employeeId)) {
      await this.clearFree(employeeId);
      return { free: false as const, freeSince: null, dailyFreeSec: 0 };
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
      return { free: false as const, freeSince: null, dailyFreeSec: 0 };
    }
    const dailyFreeSec = this.sameFreeDay(watch?.freeDay, today)
      ? watch?.dailyFreeSec ?? 0
      : 0;
    // Stale lock after timer ended without markFree — resume free clock, keep daily total.
    if (watch?.lockedFreeSec != null) {
      const now = new Date();
      await this.prisma.employeeFreeFromTaskWatch.update({
        where: { employeeId },
        data: {
          freeSince: now,
          lockedFreeSec: null,
          lastNotifiedAt: null,
          onBreak: false,
          dailyFreeSec,
          freeDay: today,
        },
      });
      return {
        free: true as const,
        freeSince: now.toISOString(),
        dailyFreeSec,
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
          dailyFreeSec: 0,
        };
      }
      return {
        free: true as const,
        freeSince: watch.freeSince.toISOString(),
        dailyFreeSec,
      };
    }
    const now = new Date();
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
      return { free: false as const, freeSince: null, dailyFreeSec: 0 };
    }
    return {
      free: true as const,
      freeSince: row.freeSince.toISOString(),
      dailyFreeSec: this.sameFreeDay(row.freeDay, today) ? row.dailyFreeSec : 0,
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
    if (!this.sameFreeDay(watch.freeDay, today)) return 0;
    if (watch.lockedFreeSec != null) return watch.lockedFreeSec;
    if (watch.onBreak) return watch.dailyFreeSec;
    const live = Math.max(0, Math.floor((now.getTime() - watch.freeSince.getTime()) / 1000));
    return watch.dailyFreeSec + live;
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
