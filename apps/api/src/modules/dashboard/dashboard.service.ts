import { Injectable } from '@nestjs/common';
import { PresenceStatus, SystemRole, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const NON_ADMIN_EMPLOYEE_WHERE = {
  deletedAt: null as null,
  user: {
    roles: {
      none: {
        role: { key: { in: [SystemRole.SUPER_ADMIN, SystemRole.ADMIN] } },
      },
    },
  },
};

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async summary() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const offlineThreshold = new Date(Date.now() - 3 * 60 * 1000);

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
      this.prisma.employeeProfile.count({ where: NON_ADMIN_EMPLOYEE_WHERE }),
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
    const workforce = await this.workforce();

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

  /** Employee-safe board: all non-admin employees + free/busy from running tasks. */
  async workforce() {
    const [allEmployees, runningAssignments, activeTimers] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: NON_ADMIN_EMPLOYEE_WHERE,
        select: {
          id: true,
          employeeCode: true,
          designation: true,
          status: true,
          user: { select: { fullName: true, email: true, isActive: true } },
          department: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.itTaskAssignment.findMany({
        where: {
          task: { deletedAt: null, status: TaskStatus.IN_PROGRESS },
        },
        select: {
          employeeId: true,
          task: { select: { id: true, title: true, status: true } },
        },
        orderBy: { assignedAt: 'desc' },
      }),
      this.prisma.itTaskWorkSession.findMany({
        where: {
          isActive: true,
          task: { deletedAt: null },
        },
        select: {
          employeeId: true,
          task: { select: { id: true, title: true, status: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    const runningByEmployee = new Map<
      string,
      { id: string; title: string; status: TaskStatus }
    >();
    for (const row of runningAssignments) {
      if (!runningByEmployee.has(row.employeeId)) {
        runningByEmployee.set(row.employeeId, row.task);
      }
    }
    for (const row of activeTimers) {
      if (!runningByEmployee.has(row.employeeId)) {
        runningByEmployee.set(row.employeeId, row.task);
      }
    }

    const employeeTaskBoard = allEmployees.map((emp) => {
      const runningTask = runningByEmployee.get(emp.id) || null;
      return {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.user.fullName,
        email: emp.user.email,
        designation: emp.designation,
        department: emp.department?.name || null,
        status: emp.status,
        isActive: emp.user.isActive,
        freeFromTask: !runningTask,
        runningTask,
      };
    });
    const freeFromTask = employeeTaskBoard.filter((e) => e.freeFromTask).length;

    return {
      total: employeeTaskBoard.length,
      freeFromTask,
      busyOnTask: Math.max(0, employeeTaskBoard.length - freeFromTask),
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
