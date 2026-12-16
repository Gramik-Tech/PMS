import { Injectable } from '@nestjs/common';
import { PresenceStatus, SystemRole, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { adminDepartmentEmployeeWhere } from '../../common/admin-department-scope.util';

/** Hide Super Admin + Project Manager from workforce boards; team leads still show. */
const WORKFORCE_EMPLOYEE_WHERE = {
  deletedAt: null as null,
  user: {
    roles: {
      none: {
        role: {
          key: { in: [SystemRole.SUPER_ADMIN, SystemRole.PROJECT_MANAGER] },
        },
      },
    },
  },
};

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async summary(user?: AuthUser) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const offlineThreshold = new Date(Date.now() - 3 * 60 * 1000);
    const deptScope = user ? adminDepartmentEmployeeWhere(user) : {};

    const [
      totalEmployees,
      activeEmployees,
      idleEmployees,
      lockedEmployees,
      pausedEmployees,
      totalTasks,
      pendingTasks,
      inProgressTasks,
      completedTasks,
      overdueTasks,
      screenshotsToday,
      devices,
      recentActivity,
      taskByStatus,
    ] = await Promise.all([
      this.prisma.employeeProfile.count({
        where: { ...WORKFORCE_EMPLOYEE_WHERE, ...deptScope },
      }),
      this.prisma.monitoringDevice.count({
        where: {
          isRevoked: false,
          lastPresence: PresenceStatus.ACTIVE,
          lastHeartbeatAt: { gte: offlineThreshold },
        },
      }),
      this.prisma.monitoringDevice.count({
        where: {
          isRevoked: false,
          lastPresence: PresenceStatus.IDLE,
          lastHeartbeatAt: { gte: offlineThreshold },
        },
      }),
      this.prisma.monitoringDevice.count({
        where: {
          isRevoked: false,
          lastPresence: PresenceStatus.LOCKED,
          lastHeartbeatAt: { gte: offlineThreshold },
        },
      }),
      this.prisma.monitoringDevice.count({
        where: {
          isRevoked: false,
          lastPresence: PresenceStatus.PAUSED,
          lastHeartbeatAt: { gte: offlineThreshold },
        },
      }),
      this.prisma.itTask.count({ where: { deletedAt: null } }),
      this.prisma.itTask.count({
        where: {
          deletedAt: null,
          status: { in: [TaskStatus.NEW, TaskStatus.TRIAGED, TaskStatus.ASSIGNED] },
        },
      }),
      this.prisma.itTask.count({
        where: { deletedAt: null, status: TaskStatus.IN_PROGRESS },
      }),
      this.prisma.itTask.count({
        where: { deletedAt: null, status: TaskStatus.COMPLETED },
      }),
      this.prisma.itTask.count({
        where: {
          deletedAt: null,
          status: { not: TaskStatus.COMPLETED },
          dueDate: { lt: new Date() },
        },
      }),
      this.prisma.itScreenshot.count({ where: { capturedAt: { gte: startOfDay } } }),
      this.prisma.monitoringDevice.findMany({
        where: { isRevoked: false },
        select: {
          id: true,
          deviceName: true,
          osName: true,
          agentVersion: true,
          lastHeartbeatAt: true,
          lastPresence: true,
        },
        take: 20,
        orderBy: { lastHeartbeatAt: 'desc' },
      }),
      this.prisma.monitoringDailySummary.findMany({
        where: {
          summaryDate: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
        orderBy: { summaryDate: 'asc' },
      }),
      this.prisma.itTask.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const online =
      activeEmployees + idleEmployees + lockedEmployees + pausedEmployees;
    const offlineEmployees = Math.max(0, totalEmployees - online);
    const workforce = await this.workforce(user);

    return {
      employees: {
        total: totalEmployees,
        active: activeEmployees,
        idle: idleEmployees,
        locked: lockedEmployees,
        paused: pausedEmployees,
        offline: offlineEmployees,
        freeFromTask: workforce.freeFromTask,
        busyOnTask: workforce.busyOnTask,
      },
      tasks: {
        total: totalTasks,
        pending: pendingTasks,
        inProgress: inProgressTasks,
        completed: completedTasks,
        overdue: overdueTasks,
        byStatus: taskByStatus.map((row) => ({
          status: row.status,
          count: row._count._all,
        })),
      },
      screenshotsCapturedToday: screenshotsToday,
      deviceHealth: devices.map((d) => ({
        ...d,
        healthy: d.lastHeartbeatAt ? d.lastHeartbeatAt >= offlineThreshold : false,
      })),
      employeeActivityChart: this.aggregateActivity(recentActivity),
      teamProductivitySummary: {
        activeSeconds: recentActivity.reduce((s, r) => s + r.activeSeconds, 0),
        idleSeconds: recentActivity.reduce((s, r) => s + r.idleSeconds, 0),
        tasksCompleted: recentActivity.reduce((s, r) => s + r.tasksCompleted, 0),
      },
      employeeTaskBoard: workforce.employeeTaskBoard,
    };
  }

  private startOfTodayIst(now = new Date()) {
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    return new Date(`${dateStr}T00:00:00+05:30`);
  }

  private secondsOverlappingToday(
    startedAt: Date,
    endedAt: Date,
    startOfDay: Date,
  ) {
    const start = startedAt > startOfDay ? startedAt : startOfDay;
    if (endedAt <= start) return 0;
    return Math.max(0, Math.floor((endedAt.getTime() - start.getTime()) / 1000));
  }

  /** Employee-safe board: all non-admin employees + free/busy from active timers. */
  async workforce(user?: AuthUser) {
    const now = new Date();
    const startOfDay = this.startOfTodayIst(now);
    const deptScope = user ? adminDepartmentEmployeeWhere(user) : {};

    const allEmployees = await this.prisma.employeeProfile.findMany({
      where: { ...WORKFORCE_EMPLOYEE_WHERE, ...deptScope },
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        location: true,
        status: true,
        user: { select: { fullName: true, email: true, isActive: true } },
        department: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const ids = allEmployees.map((e) => e.id);
    if (!ids.length) {
      return {
        total: 0,
        freeFromTask: 0,
        busyOnTask: 0,
        dayStartedAt: startOfDay.toISOString(),
        employeeTaskBoard: [],
      };
    }

    const taskSelect = {
      id: true,
      title: true,
      status: true,
      actualHours: true,
      project: { select: { id: true, name: true } },
    } as const;

    // Busy = active work timer only (task or support ticket). Stopping frees the emp.
    const [activeTimers, activeTicketTimers, todaySessions, todayTicketSessions] =
      await Promise.all([
        this.prisma.itTaskWorkSession.findMany({
          where: {
            employeeId: { in: ids },
            isActive: true,
            task: { deletedAt: null },
          },
          select: {
            employeeId: true,
            startedAt: true,
            durationSec: true,
            taskId: true,
            task: { select: taskSelect },
          },
          orderBy: { startedAt: 'desc' },
        }),
        this.prisma.guestTicketWorkSession.findMany({
          where: { employeeId: { in: ids }, isActive: true },
          select: {
            employeeId: true,
            startedAt: true,
            durationSec: true,
            ticket: {
              select: { id: true, title: true, ticketNumber: true, status: true },
            },
          },
          orderBy: { startedAt: 'desc' },
        }),
        this.prisma.itTaskWorkSession.findMany({
          where: {
            employeeId: { in: ids },
            OR: [
              { startedAt: { gte: startOfDay } },
              { endedAt: { gte: startOfDay } },
              { isActive: true },
            ],
          },
          select: {
            employeeId: true,
            startedAt: true,
            endedAt: true,
            durationSec: true,
            isActive: true,
          },
        }),
        this.prisma.guestTicketWorkSession.findMany({
          where: {
            employeeId: { in: ids },
            OR: [
              { startedAt: { gte: startOfDay } },
              { endedAt: { gte: startOfDay } },
              { isActive: true },
            ],
          },
          select: {
            employeeId: true,
            startedAt: true,
            endedAt: true,
            durationSec: true,
            isActive: true,
          },
        }),
      ]);

    type TaskInfo = {
      id: string;
      title: string;
      status: TaskStatus | string;
      actualHours?: number;
      project: { id: string; name: string } | null;
    };

    const timerByEmployee = new Map<
      string,
      { startedAt: Date; durationSec: number; task: TaskInfo }
    >();
    for (const row of activeTimers) {
      if (!timerByEmployee.has(row.employeeId)) {
        timerByEmployee.set(row.employeeId, {
          startedAt: row.startedAt,
          durationSec: row.durationSec,
          task: row.task,
        });
      }
    }
    for (const row of activeTicketTimers) {
      if (!timerByEmployee.has(row.employeeId)) {
        timerByEmployee.set(row.employeeId, {
          startedAt: row.startedAt,
          durationSec: row.durationSec,
          task: {
            id: row.ticket.id,
            title: `${row.ticket.ticketNumber}: ${row.ticket.title}`,
            status: row.ticket.status,
            project: { id: 'support', name: 'Support Desk' },
          },
        });
      }
    }

    // Closed sessions today only — active timer is added live on the UI.
    const todayClosedSecByEmployee = new Map<string, number>();
    for (const row of [...todaySessions, ...todayTicketSessions]) {
      if (row.isActive) continue;
      const endedAt = row.endedAt || row.startedAt;
      const sec = this.secondsOverlappingToday(row.startedAt, endedAt, startOfDay);
      todayClosedSecByEmployee.set(
        row.employeeId,
        (todayClosedSecByEmployee.get(row.employeeId) || 0) + sec,
      );
    }

    const employeeTaskBoard = allEmployees.map((emp) => {
      const timer = timerByEmployee.get(emp.id) || null;
      const currentTask = timer?.task || null;
      const freeFromTask = !timer;
      const todayClosedSec = todayClosedSecByEmployee.get(emp.id) || 0;
      const activeTodaySec = timer
        ? this.secondsOverlappingToday(timer.startedAt, now, startOfDay)
        : 0;
      const workingHoursCompletedSec = todayClosedSec + activeTodaySec;

      return {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.user.fullName,
        email: emp.user.email,
        designation: emp.designation,
        location: emp.location,
        department: emp.department?.name || null,
        status: emp.status,
        isActive: emp.user.isActive,
        freeFromTask,
        projectName: currentTask?.project?.name || null,
        taskTitle: currentTask?.title || null,
        runningTask: currentTask
          ? {
              id: currentTask.id,
              title: currentTask.title,
              status: currentTask.status,
              projectName: currentTask.project?.name || null,
            }
          : null,
        // Closed sessions today; UI adds live active-timer seconds.
        workingHoursTodayBaseSec: todayClosedSec,
        workingHoursCompletedSec,
        workingHoursCompleted: Number((workingHoursCompletedSec / 3600).toFixed(2)),
        currentTimerStartedAt: timer?.startedAt?.toISOString() || null,
        dayStartedAt: startOfDay.toISOString(),
      };
    });
    const freeFromTask = employeeTaskBoard.filter((e) => e.freeFromTask).length;

    return {
      total: employeeTaskBoard.length,
      freeFromTask,
      busyOnTask: Math.max(0, employeeTaskBoard.length - freeFromTask),
      dayStartedAt: startOfDay.toISOString(),
      employeeTaskBoard,
    };
  }

  private aggregateActivity(
    rows: {
      summaryDate: Date;
      activeSeconds: number;
      idleSeconds: number;
      tasksCompleted: number;
    }[],
  ) {
    const map = new Map<string, { date: string; activeSeconds: number; idleSeconds: number; tasksCompleted: number }>();
    for (const row of rows) {
      const date = row.summaryDate.toISOString().slice(0, 10);
      const cur = map.get(date) || { date, activeSeconds: 0, idleSeconds: 0, tasksCompleted: 0 };
      cur.activeSeconds += row.activeSeconds;
      cur.idleSeconds += row.idleSeconds;
      cur.tasksCompleted += row.tasksCompleted;
      map.set(date, cur);
    }
    return [...map.values()];
  }
}
