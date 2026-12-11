import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  EmployeeLocation,
  GuestTicketStatus,
  SystemRole,
  TaskStatus,
} from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { DashboardQueryDto } from './dto/kpi-dashboard.dto';
import {
  WorkSchedule,
  completionPct,
  expectedHoursForRange,
  formatIstDate,
  hoursFromSeconds,
  isTicketCategory,
  mapTaskUiStatus,
  mapTicketUiStatus,
  mergeOverlapSeconds,
  remainingHours,
  resolveDateRange,
  safeRate,
  sessionOverlapInterval,
} from './kpi-dashboard.util';

const WORKFORCE_WHERE = {
  deletedAt: null as null,
  status: 'ACTIVE' as const,
  user: {
    isActive: true,
    roles: {
      none: {
        role: { key: SystemRole.SUPER_ADMIN },
      },
    },
  },
};

const PENDING_STATUSES: TaskStatus[] = [
  TaskStatus.NEW,
  TaskStatus.TRIAGED,
  TaskStatus.ASSIGNED,
];
const RUNNING_STATUSES: TaskStatus[] = [TaskStatus.IN_PROGRESS, TaskStatus.REVIEW];
const CLOSED_GUEST: GuestTicketStatus[] = [
  GuestTicketStatus.RESOLVED,
  GuestTicketStatus.CLOSED,
];

type EmpRow = {
  id: string;
  employeeCode: string;
  designation: string | null;
  location: EmployeeLocation;
  workSchedule: unknown;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  user: { fullName: string; email: string };
};

@Injectable()
export class KpiDashboardService {
  constructor(private prisma: PrismaService) {}

  private assertRead(user: AuthUser) {
    if (!user.permissions.includes('kpi.read')) {
      throw new ForbiddenException('KPI dashboard access denied');
    }
  }

  /** Regular employees (no write/review) may only see their own performance. */
  private isSelfOnly(user: AuthUser) {
    return (
      !user.permissions.includes('kpi.write') && !user.permissions.includes('kpi.review')
    );
  }

  private scopedQuery(user: AuthUser, q: DashboardQueryDto): DashboardQueryDto {
    if (!this.isSelfOnly(user)) return q;
    if (!user.employeeId) {
      throw new ForbiddenException('Employee profile required for KPI dashboard');
    }
    return { ...q, employeeId: user.employeeId };
  }

  private range(q: DashboardQueryDto) {
    return resolveDateRange({
      preset: q.preset,
      from: q.from,
      to: q.to,
    });
  }

  private parseLocation(value?: string): EmployeeLocation | undefined {
    if (!value || value === 'ALL') return undefined;
    const upper = value.toUpperCase();
    if (upper === 'NOIDA' || upper === 'LUCKNOW') return upper as EmployeeLocation;
    return undefined;
  }

  private employeeWhere(q: DashboardQueryDto) {
    const location = this.parseLocation(q.location);
    return {
      ...WORKFORCE_WHERE,
      ...(location ? { location } : {}),
      ...(q.employeeId ? { id: q.employeeId } : {}),
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
    };
  }

  async filters(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const selfOnly = this.isSelfOnly(user);
    const location = selfOnly ? undefined : this.parseLocation(scoped.location);
    const [employees, departments, projects, locations] = await Promise.all([
      this.prisma.employeeProfile.findMany({
        where: {
          ...WORKFORCE_WHERE,
          ...(selfOnly && user.employeeId ? { id: user.employeeId } : {}),
          ...(location ? { location } : {}),
        },
        select: {
          id: true,
          employeeCode: true,
          location: true,
          departmentId: true,
          user: { select: { fullName: true } },
        },
        orderBy: { user: { fullName: 'asc' } },
      }),
      this.prisma.department.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.project.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, status: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.employeeProfile.groupBy({
        by: ['location'],
        where: WORKFORCE_WHERE,
        _count: { _all: true },
      }),
    ]);

    return {
      locations: locations.map((l) => ({
        id: l.location,
        name: l.location === 'NOIDA' ? 'Noida' : 'Lucknow',
        employeeCount: l._count._all,
      })),
      employees: employees.map((e) => ({
        id: e.id,
        name: e.user.fullName,
        employeeCode: e.employeeCode,
        location: e.location,
        departmentId: e.departmentId,
      })),
      departments,
      projects,
      datePresets: [
        { id: 'today', label: 'Today' },
        { id: 'yesterday', label: 'Yesterday' },
        { id: 'this_week', label: 'This Week' },
        { id: 'last_week', label: 'Last Week' },
        { id: 'this_month', label: 'This Month' },
        { id: 'last_month', label: 'Last Month' },
        { id: 'custom', label: 'Custom Date Range' },
      ],
      taskStatuses: ['Pending', 'Running', 'On Hold', 'Completed', 'Overdue'],
      ticketStatuses: ['Open', 'Assigned', 'Running', 'Closed', 'Overdue'],
      defaultPreset: 'today',
      timezone: 'Asia/Kolkata',
      selfOnly,
      lockedEmployeeId: selfOnly ? user.employeeId || null : null,
    };
  }

  private async loadEmployees(q: DashboardQueryDto): Promise<EmpRow[]> {
    return this.prisma.employeeProfile.findMany({
      where: this.employeeWhere(q),
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        location: true,
        workSchedule: true,
        departmentId: true,
        department: { select: { id: true, name: true } },
        user: { select: { fullName: true, email: true } },
      },
      orderBy: { user: { fullName: 'asc' } },
    });
  }

  private async workSecondsByEmployee(
    employeeIds: string[],
    from: Date,
    to: Date,
    now = new Date(),
  ) {
    if (!employeeIds.length) return new Map<string, number>();
    const sessionWhere = {
      employeeId: { in: employeeIds },
      OR: [
        { startedAt: { gte: from, lte: to } },
        { endedAt: { gte: from, lte: to } },
        { isActive: true },
        {
          AND: [{ startedAt: { lte: from } }, { OR: [{ endedAt: { gte: from } }, { endedAt: null }] }],
        },
      ],
    };
    const [sessions, ticketSessions] = await Promise.all([
      this.prisma.itTaskWorkSession.findMany({
        where: sessionWhere,
        select: {
          employeeId: true,
          startedAt: true,
          endedAt: true,
          isActive: true,
        },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: sessionWhere,
        select: {
          employeeId: true,
          startedAt: true,
          endedAt: true,
          isActive: true,
        },
      }),
    ]);

    const byEmp = new Map<string, { start: number; end: number }[]>();
    for (const s of [...sessions, ...ticketSessions]) {
      const interval = sessionOverlapInterval(
        s.startedAt,
        s.isActive ? null : s.endedAt,
        from,
        to,
        now,
      );
      if (!interval) continue;
      const list = byEmp.get(s.employeeId) || [];
      list.push(interval);
      byEmp.set(s.employeeId, list);
    }

    const result = new Map<string, number>();
    for (const id of employeeIds) {
      result.set(id, mergeOverlapSeconds(byEmp.get(id) || []));
    }
    return result;
  }

  private async taskStatsByEmployee(
    employeeIds: string[],
    from: Date,
    to: Date,
    q: DashboardQueryDto,
    ticketMode = false,
  ) {
    const completed = new Map<string, number>();
    const running = new Map<string, number>();
    const pending = new Map<string, number>();
    const overdue = new Map<string, number>();
    const openLike = new Map<string, number>();

    if (!employeeIds.length) {
      return { completed, running, pending, overdue, openLike };
    }

    const assignments = await this.prisma.itTaskAssignment.findMany({
      where: {
        employeeId: { in: employeeIds },
        isPrimary: true,
        task: {
          deletedAt: null,
          ...(q.projectId ? { projectId: q.projectId } : {}),
        },
      },
      select: {
        employeeId: true,
        task: {
          select: {
            id: true,
            status: true,
            dueDate: true,
            category: true,
            updatedAt: true,
            statusHistory: {
              where: { toStatus: TaskStatus.COMPLETED },
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { createdAt: true },
            },
          },
        },
      },
    });

    const now = new Date();
    for (const row of assignments) {
      const task = row.task;
      const isTicket = isTicketCategory(task.category);
      // Ticket mode: prefer ticket-categorized; if none in dataset, count all (fallback).
      if (ticketMode && isTicket === false) {
        // counted later via fallback flag
      }
      const completedAt = task.statusHistory[0]?.createdAt;
      const wasCompletedInRange =
        task.status === TaskStatus.COMPLETED &&
        completedAt &&
        completedAt >= from &&
        completedAt <= to;

      if (wasCompletedInRange) {
        completed.set(row.employeeId, (completed.get(row.employeeId) || 0) + 1);
      }

      if (RUNNING_STATUSES.includes(task.status)) {
        running.set(row.employeeId, (running.get(row.employeeId) || 0) + 1);
      } else if (PENDING_STATUSES.includes(task.status)) {
        pending.set(row.employeeId, (pending.get(row.employeeId) || 0) + 1);
        openLike.set(row.employeeId, (openLike.get(row.employeeId) || 0) + 1);
      } else if (task.status === TaskStatus.BLOCKED) {
        openLike.set(row.employeeId, (openLike.get(row.employeeId) || 0) + 1);
      }

      if (
        task.status !== TaskStatus.COMPLETED &&
        task.dueDate &&
        task.dueDate < now
      ) {
        overdue.set(row.employeeId, (overdue.get(row.employeeId) || 0) + 1);
      }
    }

    if (ticketMode) {
      const anyTicket = assignments.some((a) => isTicketCategory(a.task.category));
      if (anyTicket) {
        // Recompute with ticket filter only
        completed.clear();
        running.clear();
        pending.clear();
        overdue.clear();
        openLike.clear();
        for (const row of assignments) {
          if (!isTicketCategory(row.task.category)) continue;
          const task = row.task;
          const completedAt = task.statusHistory[0]?.createdAt;
          const wasCompletedInRange =
            task.status === TaskStatus.COMPLETED &&
            completedAt &&
            completedAt >= from &&
            completedAt <= to;
          if (wasCompletedInRange) {
            completed.set(row.employeeId, (completed.get(row.employeeId) || 0) + 1);
          }
          if (RUNNING_STATUSES.includes(task.status)) {
            running.set(row.employeeId, (running.get(row.employeeId) || 0) + 1);
          } else if (PENDING_STATUSES.includes(task.status)) {
            pending.set(row.employeeId, (pending.get(row.employeeId) || 0) + 1);
            openLike.set(row.employeeId, (openLike.get(row.employeeId) || 0) + 1);
          }
          if (task.status !== TaskStatus.COMPLETED && task.dueDate && task.dueDate < now) {
            overdue.set(row.employeeId, (overdue.get(row.employeeId) || 0) + 1);
          }
        }
      }
    }

    return { completed, running, pending, overdue, openLike };
  }

  private buildEmployeeMetrics(
    employees: EmpRow[],
    from: Date,
    to: Date,
    workSec: Map<string, number>,
    taskStats: Awaited<ReturnType<KpiDashboardService['taskStatsByEmployee']>>,
    ticketStats: Awaited<ReturnType<KpiDashboardService['taskStatsByEmployee']>>,
    lastUpdate: Map<string, Date | null>,
  ) {
    return employees.map((emp) => {
      const actualSec = workSec.get(emp.id) ?? 0;
      const hasHours = actualSec > 0 || workSec.has(emp.id);
      const actualHours = hasHours ? hoursFromSeconds(actualSec) : null;
      const expected = expectedHoursForRange(emp.workSchedule as WorkSchedule, from, to);
      const completedTasks = taskStats.completed.get(emp.id) || 0;
      const runningTasks = taskStats.running.get(emp.id) || 0;
      const pendingTasks = taskStats.pending.get(emp.id) || 0;
      const closedTickets = ticketStats.completed.get(emp.id) || 0;
      const openTickets = ticketStats.openLike.get(emp.id) || 0;
      const runningTickets = ticketStats.running.get(emp.id) || 0;
      const eligibleTickets = closedTickets + openTickets + runningTickets;
      const closureRate = safeRate(closedTickets, eligibleTickets);

      return {
        id: emp.id,
        employeeCode: emp.employeeCode,
        name: emp.user.fullName,
        email: emp.user.email,
        location: emp.location,
        locationLabel: emp.location === 'NOIDA' ? 'Noida' : 'Lucknow',
        departmentId: emp.departmentId,
        department: emp.department?.name || null,
        designation: emp.designation,
        completedTasks,
        runningTasks,
        pendingTasks,
        closedTickets,
        openTickets,
        runningTickets,
        ticketClosureRate: closureRate,
        expectedWorkingHours: expected,
        actualWorkingHours: actualHours,
        remainingWorkingHours: remainingHours(actualHours, expected),
        workingHoursCompletionPct: completionPct(actualHours, expected),
        hoursRecorded: actualHours != null,
        lastWorkUpdate: lastUpdate.get(emp.id)?.toISOString() || null,
        workedInRange: (actualSec || 0) > 0,
      };
    });
  }

  private async lastWorkUpdates(employeeIds: string[]) {
    const map = new Map<string, Date | null>();
    if (!employeeIds.length) return map;
    const sessions = await this.prisma.itTaskWorkSession.findMany({
      where: { employeeId: { in: employeeIds } },
      select: { employeeId: true, startedAt: true, endedAt: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    for (const s of sessions) {
      if (map.has(s.employeeId)) continue;
      map.set(s.employeeId, s.endedAt || s.updatedAt || s.startedAt);
    }
    return map;
  }

  async summary(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const selfOnly = this.isSelfOnly(user);
    const range = this.range(scoped);
    const now = new Date();
    const employees = await this.loadEmployees(scoped);
    const ids = employees.map((e) => e.id);
    const [workSec, taskStats, ticketStats, lastUpdate, guestClosed, guestOpen, guestRunning] =
      await Promise.all([
        this.workSecondsByEmployee(ids, range.from, range.to, now),
        this.taskStatsByEmployee(ids, range.from, range.to, scoped, false),
        this.taskStatsByEmployee(ids, range.from, range.to, scoped, true),
        this.lastWorkUpdates(ids),
        selfOnly
          ? Promise.resolve(0)
          : this.prisma.guestTicket.count({
              where: {
                status: { in: CLOSED_GUEST },
                OR: [
                  { resolvedAt: { gte: range.from, lte: range.to } },
                  {
                    AND: [
                      { resolvedAt: null },
                      { updatedAt: { gte: range.from, lte: range.to } },
                    ],
                  },
                ],
              },
            }),
        selfOnly
          ? Promise.resolve(0)
          : this.prisma.guestTicket.count({
              where: { status: GuestTicketStatus.OPEN },
            }),
        selfOnly
          ? Promise.resolve(0)
          : this.prisma.guestTicket.count({
              where: {
                status: {
                  in: [GuestTicketStatus.IN_PROGRESS, GuestTicketStatus.WAITING_ON_GUEST],
                },
              },
            }),
      ]);

    const metrics = this.buildEmployeeMetrics(
      employees,
      range.from,
      range.to,
      workSec,
      taskStats,
      ticketStats,
      lastUpdate,
    );

    const locations = new Set(employees.map((e) => e.location));
    const totalActual = metrics.reduce((s, m) => s + (m.actualWorkingHours || 0), 0);
    const worked = metrics.filter((m) => m.workedInRange);
    const completedTasks = metrics.reduce((s, m) => s + m.completedTasks, 0);
    const runningTasks = metrics.reduce((s, m) => s + m.runningTasks, 0);
    const pendingTasks = metrics.reduce((s, m) => s + m.pendingTasks, 0);
    const closedTickets =
      metrics.reduce((s, m) => s + m.closedTickets, 0) + guestClosed;
    const openTickets = metrics.reduce((s, m) => s + m.openTickets, 0) + guestOpen;
    const runningTickets =
      metrics.reduce((s, m) => s + m.runningTickets, 0) + guestRunning;
    const overdueTickets = [...ticketStats.overdue.values()].reduce((s, n) => s + n, 0);
    const eligible = closedTickets + openTickets + runningTickets;
    const topHours = [...metrics]
      .filter((m) => m.actualWorkingHours != null)
      .sort((a, b) => (b.actualWorkingHours || 0) - (a.actualWorkingHours || 0))[0];

    const avgHours =
      worked.length > 0
        ? Math.round((totalActual / worked.length) * 100) / 100
        : metrics.some((m) => m.hoursRecorded)
          ? 0
          : null;

    return {
      generatedAt: now.toISOString(),
      timezone: 'Asia/Kolkata',
      range: {
        preset: range.preset,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        label: range.label,
      },
      cards: {
        totalEmployees: employees.length,
        activeLocations: locations.size,
        employeesWorked: worked.length,
        completedTasks,
        runningTasks,
        pendingTasks,
        totalWorkingHours: metrics.some((m) => m.hoursRecorded)
          ? Math.round(totalActual * 100) / 100
          : null,
        averageWorkingHours: avgHours,
        highestWorkingHours: topHours
          ? {
              employeeId: topHours.id,
              name: topHours.name,
              hours: topHours.actualWorkingHours,
            }
          : null,
        ticketsClosed: closedTickets,
        openTickets,
        runningTickets,
        overdueTickets,
        ticketClosureRate: safeRate(closedTickets, eligible),
        guestTicketsClosed: guestClosed,
      },
    };
  }

  async locationPerformance(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const selfOnly = this.isSelfOnly(user);
    const teamQ = selfOnly
      ? scoped
      : ({ ...scoped, location: undefined, employeeId: undefined } as DashboardQueryDto);
    const range = this.range(scoped);
    const summary = await this.summary(user, teamQ);
    const employees = await this.loadEmployees(teamQ);
    const ids = employees.map((e) => e.id);
    const now = new Date();
    const [workSec, taskStats, ticketStats, lastUpdate] = await Promise.all([
      this.workSecondsByEmployee(ids, range.from, range.to, now),
      this.taskStatsByEmployee(ids, range.from, range.to, teamQ, false),
      this.taskStatsByEmployee(ids, range.from, range.to, teamQ, true),
      this.lastWorkUpdates(ids),
    ]);
    const metrics = this.buildEmployeeMetrics(
      employees,
      range.from,
      range.to,
      workSec,
      taskStats,
      ticketStats,
      lastUpdate,
    );

    const byLoc = new Map<string, typeof metrics>();
    for (const m of metrics) {
      const list = byLoc.get(m.location) || [];
      list.push(m);
      byLoc.set(m.location, list);
    }

    const locations = [...byLoc.entries()].map(([location, rows]) => {
      const completedTasks = rows.reduce((s, r) => s + r.completedTasks, 0);
      const runningTasks = rows.reduce((s, r) => s + r.runningTasks, 0);
      const pendingTasks = rows.reduce((s, r) => s + r.pendingTasks, 0);
      const closedTickets = rows.reduce((s, r) => s + r.closedTickets, 0);
      const openTickets = rows.reduce((s, r) => s + r.openTickets, 0);
      const runningTickets = rows.reduce((s, r) => s + r.runningTickets, 0);
      const totalHours = rows.reduce((s, r) => s + (r.actualWorkingHours || 0), 0);
      const worked = rows.filter((r) => r.workedInRange);
      const eligible = closedTickets + openTickets + runningTickets;
      return {
        location,
        locationLabel: location === 'NOIDA' ? 'Noida' : 'Lucknow',
        totalEmployees: rows.length,
        employeesWorked: worked.length,
        completedTasks,
        runningTasks,
        pendingTasks,
        totalWorkingHours: rows.some((r) => r.hoursRecorded)
          ? Math.round(totalHours * 100) / 100
          : null,
        averageWorkingHours:
          worked.length > 0 ? Math.round((totalHours / worked.length) * 100) / 100 : null,
        closedTickets,
        openTickets,
        ticketClosureRate: safeRate(closedTickets, eligible),
        employeeSharePct: safeRate(rows.length, metrics.length),
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      range: summary.range,
      locations,
      charts: {
        employeesByLocation: locations.map((l) => ({
          name: l.locationLabel,
          value: l.totalEmployees,
          pct: l.employeeSharePct,
        })),
        workingHoursByLocation: locations.map((l) => ({
          name: l.locationLabel,
          hours: l.totalWorkingHours ?? 0,
        })),
      },
    };
  }

  async employeePerformance(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const range = this.range(scoped);
    const employees = await this.loadEmployees(scoped);
    const ids = employees.map((e) => e.id);
    const now = new Date();
    const [workSec, taskStats, ticketStats, lastUpdate] = await Promise.all([
      this.workSecondsByEmployee(ids, range.from, range.to, now),
      this.taskStatsByEmployee(ids, range.from, range.to, scoped, false),
      this.taskStatsByEmployee(ids, range.from, range.to, scoped, true),
      this.lastWorkUpdates(ids),
    ]);
    let metrics = this.buildEmployeeMetrics(
      employees,
      range.from,
      range.to,
      workSec,
      taskStats,
      ticketStats,
      lastUpdate,
    );

    if (scoped.search) {
      const s = scoped.search.toLowerCase();
      metrics = metrics.filter(
        (m) =>
          m.name.toLowerCase().includes(s) ||
          m.employeeCode.toLowerCase().includes(s) ||
          (m.department || '').toLowerCase().includes(s) ||
          (m.designation || '').toLowerCase().includes(s),
      );
    }

    const sortBy = scoped.sortBy || 'hours';
    const dir = scoped.sortDir === 'asc' ? 1 : -1;
    metrics.sort((a, b) => {
      const av =
        sortBy === 'name'
          ? a.name
          : sortBy === 'location'
            ? a.location
            : sortBy === 'tasks'
              ? a.completedTasks
              : sortBy === 'tickets'
                ? a.closedTickets
                : sortBy === 'closure'
                  ? a.ticketClosureRate
                  : a.actualWorkingHours ?? -1;
      const bv =
        sortBy === 'name'
          ? b.name
          : sortBy === 'location'
            ? b.location
            : sortBy === 'tasks'
              ? b.completedTasks
              : sortBy === 'tickets'
                ? b.closedTickets
                : sortBy === 'closure'
                  ? b.ticketClosureRate
                  : b.actualWorkingHours ?? -1;
      if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv) * dir;
      return ((av as number) - (bv as number)) * dir;
    });

    const ranked = metrics.map((m, idx) => ({ rank: idx + 1, ...m }));
    const page = scoped.page || 1;
    const pageSize = scoped.pageSize || 20;
    const start = (page - 1) * pageSize;
    const items = ranked.slice(start, start + pageSize);

    return {
      generatedAt: now.toISOString(),
      range: {
        preset: range.preset,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        label: range.label,
      },
      page,
      pageSize,
      total: ranked.length,
      items,
    };
  }

  async leaderboard(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const data = await this.employeePerformance(user, {
      ...scoped,
      page: 1,
      pageSize: 500,
      sortBy:
        q.rankBy === 'tasks' || q.rankBy === 'most_tasks'
          ? 'tasks'
          : q.rankBy === 'tickets' || q.rankBy === 'most_tickets'
            ? 'tickets'
            : q.rankBy === 'closure_rate' || q.rankBy === 'highest_closure'
              ? 'closure'
              : 'hours',
      sortDir: 'desc',
    });
    const limit = q.limit || 10;
    return {
      ...data,
      rankBy: q.rankBy || 'hours',
      items: data.items.slice(0, limit).map((item, idx) => ({
        rank: idx + 1,
        employeeId: item.id,
        name: item.name,
        location: item.locationLabel,
        actualWorkingHours: item.actualWorkingHours,
        completedTasks: item.completedTasks,
        closedTickets: item.closedTickets,
        workingHoursCompletionPct: item.workingHoursCompletionPct,
        ticketClosureRate: item.ticketClosureRate,
      })),
      total: data.total,
    };
  }

  async workingHours(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const range = this.range(scoped);
    const employees = await this.loadEmployees(scoped);
    const ids = employees.map((e) => e.id);
    const now = new Date();
    const workSec = await this.workSecondsByEmployee(ids, range.from, range.to, now);
    const [activeTimers, activeTicketTimers] = await Promise.all([
      this.prisma.itTaskWorkSession.findMany({
        where: { employeeId: { in: ids }, isActive: true, task: { deletedAt: null } },
        select: {
          employeeId: true,
          startedAt: true,
          task: { select: { id: true, title: true } },
        },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: { employeeId: { in: ids }, isActive: true },
        select: {
          employeeId: true,
          startedAt: true,
          ticket: { select: { id: true, title: true, ticketNumber: true } },
        },
      }),
    ]);
    const timerByEmp = new Map<
      string,
      { startedAt: Date; task: { id: string; title: string } }
    >();
    for (const t of activeTimers) {
      if (!timerByEmp.has(t.employeeId)) {
        timerByEmp.set(t.employeeId, { startedAt: t.startedAt, task: t.task });
      }
    }
    for (const t of activeTicketTimers) {
      if (!timerByEmp.has(t.employeeId)) {
        timerByEmp.set(t.employeeId, {
          startedAt: t.startedAt,
          task: {
            id: t.ticket.id,
            title: `${t.ticket.ticketNumber}: ${t.ticket.title}`,
          },
        });
      }
    }
    const [taskSessionCount, ticketSessionCount] = await Promise.all([
      this.prisma.itTaskWorkSession.count({
        where: {
          employeeId: { in: ids },
          isActive: false,
          startedAt: { lte: range.to },
          OR: [{ endedAt: { gte: range.from } }, { endedAt: null }],
        },
      }),
      this.prisma.guestTicketWorkSession.count({
        where: {
          employeeId: { in: ids },
          isActive: false,
          startedAt: { lte: range.to },
          OR: [{ endedAt: { gte: range.from } }, { endedAt: null }],
        },
      }),
    ]);
    const sessions = taskSessionCount + ticketSessionCount;

    const rows = employees.map((emp) => {
      const actualSec = workSec.get(emp.id) ?? 0;
      const actual = hoursFromSeconds(actualSec);
      const expected = expectedHoursForRange(emp.workSchedule as WorkSchedule, range.from, range.to);
      const timer = timerByEmp.get(emp.id);
      return {
        employeeId: emp.id,
        name: emp.user.fullName,
        location: emp.location === 'NOIDA' ? 'Noida' : 'Lucknow',
        expectedWorkingHours: expected,
        actualWorkingHours: actualSec > 0 || expected != null ? actual : null,
        remainingWorkingHours: remainingHours(actual, expected),
        workingHoursCompletionPct: completionPct(actual, expected),
        runningTimer: timer
          ? {
              taskId: timer.task.id,
              taskTitle: timer.task.title,
              startedAt: timer.startedAt.toISOString(),
            }
          : null,
        hoursRecorded: actualSec > 0 || Boolean(timer),
        displayHours: actualSec > 0 || Boolean(timer) ? actual : 'Not Recorded',
      };
    });

    const recorded = rows.filter((r) => r.hoursRecorded);
    const total = recorded.reduce((s, r) => s + (r.actualWorkingHours || 0), 0);

    return {
      generatedAt: now.toISOString(),
      range: {
        preset: range.preset,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        label: range.label,
      },
      summary: {
        totalWorkingHours: recorded.length ? Math.round(total * 100) / 100 : null,
        averageWorkingHours: recorded.length
          ? Math.round((total / recorded.length) * 100) / 100
          : null,
        completedWorkSessions: sessions,
        activeTimers: activeTimers.length,
      },
      items: rows,
    };
  }

  async tasks(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const range = this.range(scoped);
    const page = scoped.page || 1;
    const pageSize = scoped.pageSize || 20;
    const employeeIds = scoped.employeeId
      ? [scoped.employeeId]
      : (await this.loadEmployees(scoped)).map((e) => e.id);

    const tasks = await this.prisma.itTask.findMany({
      where: {
        deletedAt: null,
        ...(scoped.projectId ? { projectId: scoped.projectId } : {}),
        assignments: employeeIds.length
          ? { some: { employeeId: { in: employeeIds }, isPrimary: true } }
          : undefined,
      },
      include: {
        project: { select: { id: true, name: true } },
        assignments: {
          where: { isPrimary: true },
          take: 1,
          include: {
            employee: {
              select: {
                id: true,
                location: true,
                user: { select: { fullName: true } },
              },
            },
          },
        },
        workSessions: {
          select: { durationSec: true, startedAt: true, endedAt: true, isActive: true },
        },
        statusHistory: {
          where: { toStatus: TaskStatus.COMPLETED },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 2000,
    });

    const now = new Date();
    let rows = tasks.map((t) => {
      const assignee = t.assignments[0]?.employee;
      const uiStatus = mapTaskUiStatus(t.status, t.dueDate, now);
      const completedAt = t.statusHistory[0]?.createdAt || null;
      const intervals = t.workSessions
        .map((s) =>
          sessionOverlapInterval(
            s.startedAt,
            s.isActive ? null : s.endedAt,
            range.from,
            range.to,
            now,
          ),
        )
        .filter(Boolean) as { start: number; end: number }[];
      const actualSec = mergeOverlapSeconds(intervals);
      return {
        id: t.id,
        title: t.title,
        project: t.project?.name || null,
        projectId: t.projectId,
        employeeId: assignee?.id || null,
        employeeName: assignee?.user.fullName || null,
        location: assignee?.location || null,
        priority: t.priority,
        assignedDate: t.createdAt.toISOString(),
        startDate: t.startDate?.toISOString() || null,
        dueDate: t.dueDate?.toISOString() || null,
        completionDate: completedAt?.toISOString() || null,
        estimatedHours: t.estimatedHours,
        actualWorkingHours: hoursFromSeconds(actualSec),
        status: t.status,
        uiStatus,
        progressPercentage: t.completionPercentage,
        lastUpdated: t.updatedAt.toISOString(),
        category: t.category,
      };
    });

    if (scoped.taskStatus) {
      rows = rows.filter((r) => r.uiStatus.toLowerCase() === scoped.taskStatus!.toLowerCase());
    }
    if (scoped.search) {
      const s = scoped.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(s) ||
          r.id.toLowerCase().includes(s) ||
          (r.employeeName || '').toLowerCase().includes(s),
      );
    }

    // Period-relevant: completed in range OR currently active/pending/running
    rows = rows.filter((r) => {
      if (r.status === 'COMPLETED') {
        return r.completionDate
          ? new Date(r.completionDate) >= range.from && new Date(r.completionDate) <= range.to
          : false;
      }
      return true;
    });

    const analytics = {
      pending: rows.filter((r) => r.uiStatus === 'Pending').length,
      running: rows.filter((r) => r.uiStatus === 'Running').length,
      onHold: rows.filter((r) => r.uiStatus === 'On Hold').length,
      completed: rows.filter((r) => r.uiStatus === 'Completed').length,
      overdue: rows.filter((r) => r.uiStatus === 'Overdue').length,
      total: rows.length,
    };

    const start = (page - 1) * pageSize;
    return {
      generatedAt: now.toISOString(),
      range: {
        preset: range.preset,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        label: range.label,
      },
      analytics,
      page,
      pageSize,
      total: rows.length,
      items: rows.slice(start, start + pageSize),
    };
  }

  async tickets(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const scoped = this.scopedQuery(user, q);
    const selfOnly = this.isSelfOnly(user);
    const range = this.range(scoped);
    const page = scoped.page || 1;
    const pageSize = scoped.pageSize || 20;
    const now = new Date();

    const taskData = await this.tasks(user, { ...scoped, page: 1, pageSize: 500 });
    // Prefer categorized tickets; otherwise use all IT tasks as ticket workflow items
    const hasCategorized = taskData.items.some((t) => isTicketCategory(t.category));
    const itTickets = hasCategorized
      ? taskData.items.filter((t) => isTicketCategory(t.category))
      : taskData.items;

    const guestTickets = selfOnly
      ? []
      : await this.prisma.guestTicket.findMany({
          where: {
            OR: [
              { createdAt: { gte: range.from, lte: range.to } },
              { resolvedAt: { gte: range.from, lte: range.to } },
              { status: { notIn: CLOSED_GUEST } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 500,
        });

    const guestRows = guestTickets.map((g) => {
      const closed = CLOSED_GUEST.includes(g.status);
      const tatMs =
        closed && g.resolvedAt ? g.resolvedAt.getTime() - g.createdAt.getTime() : null;
      return {
        id: g.id,
        ticketNumber: g.ticketNumber,
        subject: g.title,
        project: null as string | null,
        createdBy: g.requesterName || g.email,
        assignedEmployee: null as string | null,
        location: null as string | null,
        priority: g.priority,
        createdAt: g.createdAt.toISOString(),
        assignedAt: null as string | null,
        closedAt: g.resolvedAt?.toISOString() || null,
        closedBy: null as string | null,
        status: g.status,
        uiStatus: closed ? 'Closed' : g.status === 'IN_PROGRESS' ? 'Running' : 'Open',
        resolutionTimeHours:
          tatMs != null ? Math.round((tatMs / 3600000) * 10) / 10 : null,
        actualWorkingHours: null as number | null,
        lastUpdated: g.updatedAt.toISOString(),
        source: 'guest' as const,
      };
    });

    const itRows = itTickets.map((t) => ({
      id: t.id,
      ticketNumber: t.id.slice(-8).toUpperCase(),
      subject: t.title,
      project: t.project,
      createdBy: null as string | null,
      assignedEmployee: t.employeeName,
      location: t.location,
      priority: t.priority,
      createdAt: t.assignedDate,
      assignedAt: t.assignedDate,
      closedAt: t.completionDate,
      closedBy: t.employeeName,
      status: t.status,
      uiStatus: mapTicketUiStatus(t.status, t.dueDate ? new Date(t.dueDate) : null, now),
      resolutionTimeHours:
        t.completionDate && t.assignedDate
          ? Math.round(
              ((new Date(t.completionDate).getTime() - new Date(t.assignedDate).getTime()) /
                3600000) *
                10,
            ) / 10
          : null,
      actualWorkingHours: t.actualWorkingHours,
      lastUpdated: t.lastUpdated,
      source: 'it_task' as const,
    }));

    let rows = [...itRows, ...guestRows];
    if (scoped.ticketStatus) {
      rows = rows.filter((r) => r.uiStatus.toLowerCase() === scoped.ticketStatus!.toLowerCase());
    }
    if (scoped.search) {
      const s = scoped.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.subject.toLowerCase().includes(s) ||
          r.ticketNumber.toLowerCase().includes(s) ||
          (r.assignedEmployee || '').toLowerCase().includes(s),
      );
    }

    const closed = rows.filter((r) => r.uiStatus === 'Closed').length;
    const open = rows.filter((r) => r.uiStatus === 'Open').length;
    const running = rows.filter((r) => r.uiStatus === 'Running').length;
    const assigned = rows.filter((r) => r.uiStatus === 'Assigned').length;
    const overdue = rows.filter((r) => r.uiStatus === 'Overdue').length;
    const tats = rows
      .map((r) => r.resolutionTimeHours)
      .filter((n): n is number => n != null);
    const avgTat = tats.length
      ? Math.round((tats.reduce((a, b) => a + b, 0) / tats.length) * 10) / 10
      : null;

    const start = (page - 1) * pageSize;
    return {
      generatedAt: now.toISOString(),
      range: {
        preset: range.preset,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        label: range.label,
      },
      analytics: {
        total: rows.length,
        newTickets: open,
        openTickets: open,
        assignedTickets: assigned,
        runningTickets: running,
        closedTickets: closed,
        reopenedTickets: 0,
        overdueTickets: overdue,
        averageResolutionTimeHours: avgTat,
        ticketClosureRate: safeRate(closed, closed + open + running + assigned),
        usingTaskFallback: !hasCategorized,
      },
      page,
      pageSize,
      total: rows.length,
      items: rows.slice(start, start + pageSize),
    };
  }

  async employeeDetail(user: AuthUser, employeeId: string, q: DashboardQueryDto) {
    this.assertRead(user);
    if (this.isSelfOnly(user) && user.employeeId !== employeeId) {
      throw new ForbiddenException('You can only view your own performance');
    }
    const scoped = this.scopedQuery(user, { ...q, employeeId });
    const range = this.range(scoped);
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, deletedAt: null },
      include: {
        department: true,
        user: { select: { fullName: true, email: true } },
      },
    });
    if (!emp) throw new NotFoundException('Employee not found');

    const perf = await this.employeePerformance(user, { ...scoped, employeeId });
    const row = perf.items[0];
    const now = new Date();
    const sessions = await this.prisma.itTaskWorkSession.findMany({
      where: {
        employeeId,
        OR: [
          { startedAt: { gte: range.from, lte: range.to } },
          { endedAt: { gte: range.from, lte: range.to } },
          { isActive: true },
        ],
      },
      include: { task: { select: { id: true, title: true } } },
      orderBy: { startedAt: 'desc' },
      take: 100,
    });

    const tasks = await this.tasks(user, { ...scoped, employeeId, page: 1, pageSize: 50 });
    const tickets = await this.tickets(user, { ...scoped, employeeId, page: 1, pageSize: 50 });
    const checkIns = await this.prisma.workCheckIn.findMany({
      where: {
        employeeId,
        askedAt: { gte: range.from, lte: range.to },
      },
      orderBy: { askedAt: 'desc' },
      take: 30,
      include: {
        project: { select: { name: true } },
        task: { select: { title: true } },
      },
    });

    // Daily hours chart (in-memory from loaded sessions — no per-day queries)
    const daily: { date: string; hours: number }[] = [];
    let cursor = new Date(range.from);
    const endDay = new Date(range.to);
    while (cursor <= endDay && daily.length < 62) {
      const dayFrom = new Date(cursor);
      const dayTo = new Date(dayFrom.getTime() + 24 * 60 * 60 * 1000 - 1);
      const intervals = sessions
        .map((s) =>
          sessionOverlapInterval(
            s.startedAt,
            s.isActive ? null : s.endedAt,
            dayFrom,
            dayTo,
            now,
          ),
        )
        .filter(Boolean) as { start: number; end: number }[];
      daily.push({
        date: formatIstDate(dayFrom),
        hours: hoursFromSeconds(mergeOverlapSeconds(intervals)) || 0,
      });
      cursor = new Date(dayFrom.getTime() + 24 * 60 * 60 * 1000);
    }

    return {
      generatedAt: now.toISOString(),
      range: perf.range,
      profile: {
        id: emp.id,
        name: emp.user.fullName,
        email: emp.user.email,
        employeeCode: emp.employeeCode,
        location: emp.location === 'NOIDA' ? 'Noida' : 'Lucknow',
        department: emp.department?.name || null,
        designation: emp.designation,
      },
      metrics: row || null,
      workLog: sessions.map((s) => ({
        id: s.id,
        taskId: s.taskId,
        taskTitle: s.task.title,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() || null,
        durationSec: s.durationSec,
        isActive: s.isActive,
      })),
      tasks: tasks.items,
      tickets: tickets.items.filter((t) => t.assignedEmployee === emp.user.fullName || t.source === 'it_task'),
      checkIns: checkIns.map((c) => ({
        id: c.id,
        status: c.status,
        currentWork: c.currentWork,
        blocker: c.blocker,
        askedAt: c.askedAt.toISOString(),
        answeredAt: c.answeredAt?.toISOString() || null,
        project: c.project?.name || null,
        task: c.task?.title || null,
      })),
      dailyWorkingHours: daily,
    };
  }

  async overview(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const [summary, locations, leaderboard, workingHours, taskAnalytics, ticketAnalytics] =
      await Promise.all([
        this.summary(user, q),
        this.locationPerformance(user, q),
        this.leaderboard(user, { ...q, limit: 10, rankBy: 'hours' }),
        this.workingHours(user, q),
        this.tasks(user, { ...q, page: 1, pageSize: 8 }),
        this.tickets(user, { ...q, page: 1, pageSize: 8 }),
      ]);

    return {
      ...summary,
      locations: locations.locations,
      charts: locations.charts,
      leaderboard: leaderboard.items,
      workingHoursSummary: workingHours.summary,
      taskAnalytics: taskAnalytics.analytics,
      ticketAnalytics: ticketAnalytics.analytics,
      recentTasks: taskAnalytics.items,
      recentTickets: ticketAnalytics.items,
      taskStatusChart: [
        { name: 'Done', value: taskAnalytics.analytics.completed },
        { name: 'Running', value: taskAnalytics.analytics.running },
        { name: 'Pending', value: taskAnalytics.analytics.pending },
        { name: 'On Hold', value: taskAnalytics.analytics.onHold },
      ],
    };
  }

  private async exportRows(user: AuthUser, q: DashboardQueryDto) {
    const report = q.report || 'dashboard';
    if (report === 'locations') {
      const data = await this.locationPerformance(user, q);
      return {
        title: 'Location-Wise Performance',
        headers: [
          'Location',
          'Employees',
          'Worked',
          'Tasks Done',
          'Running',
          'Pending',
          'Hours',
          'Avg Hours',
          'Closed Tickets',
          'Open Tickets',
          'Closure %',
        ],
        rows: data.locations.map((l) => [
          l.locationLabel,
          l.totalEmployees,
          l.employeesWorked,
          l.completedTasks,
          l.runningTasks,
          l.pendingTasks,
          l.totalWorkingHours ?? 'Not Recorded',
          l.averageWorkingHours ?? 'Not Recorded',
          l.closedTickets,
          l.openTickets,
          l.ticketClosureRate,
        ]),
      };
    }
    if (report === 'working_hours') {
      const data = await this.workingHours(user, q);
      return {
        title: 'Working Hours Report',
        headers: [
          'Employee',
          'Location',
          'Expected',
          'Actual',
          'Remaining',
          'Completion %',
          'Running Timer',
        ],
        rows: data.items.map((r) => [
          r.name,
          r.location,
          r.expectedWorkingHours ?? '—',
          r.hoursRecorded ? r.actualWorkingHours : 'Not Recorded',
          r.remainingWorkingHours ?? '—',
          r.workingHoursCompletionPct ?? '—',
          r.runningTimer?.taskTitle || '—',
        ]),
      };
    }
    if (report === 'tasks') {
      const data = await this.tasks(user, { ...q, page: 1, pageSize: 500 });
      return {
        title: 'Task Completion Report',
        headers: [
          'Task ID',
          'Title',
          'Employee',
          'Location',
          'Status',
          'Priority',
          'Actual Hours',
          'Completed',
        ],
        rows: data.items.map((t) => [
          t.id,
          t.title,
          t.employeeName || '—',
          t.location || '—',
          t.uiStatus,
          t.priority,
          t.actualWorkingHours ?? '—',
          t.completionDate || '—',
        ]),
      };
    }
    if (report === 'tickets') {
      const data = await this.tickets(user, { ...q, page: 1, pageSize: 500 });
      return {
        title: 'Ticket Closure Report',
        headers: [
          'Ticket',
          'Subject',
          'Employee',
          'Status',
          'Priority',
          'Created',
          'Closed',
          'TAT (h)',
        ],
        rows: data.items.map((t) => [
          t.ticketNumber,
          t.subject,
          t.assignedEmployee || '—',
          t.uiStatus,
          t.priority,
          t.createdAt,
          t.closedAt || '—',
          t.resolutionTimeHours ?? '—',
        ]),
      };
    }
    const data = await this.employeePerformance(user, { ...q, page: 1, pageSize: 500 });
    return {
      title: 'Employee Performance Report',
      headers: [
        'Rank',
        'Employee',
        'Code',
        'Location',
        'Department',
        'Tasks Done',
        'Running',
        'Pending',
        'Expected Hours',
        'Actual Hours',
        'Completion %',
        'Closed Tickets',
        'Open Tickets',
        'Closure %',
      ],
      rows: data.items.map((r) => [
        r.rank,
        r.name,
        r.employeeCode,
        r.locationLabel,
        r.department || '—',
        r.completedTasks,
        r.runningTasks,
        r.pendingTasks,
        r.expectedWorkingHours ?? '—',
        r.hoursRecorded ? r.actualWorkingHours : 'Not Recorded',
        r.workingHoursCompletionPct ?? '—',
        r.closedTickets,
        r.openTickets,
        r.ticketClosureRate,
      ]),
    };
  }

  async export(user: AuthUser, q: DashboardQueryDto) {
    this.assertRead(user);
    const payload = await this.exportRows(user, q);
    const format = q.format || 'xlsx';

    if (format === 'csv') {
      const lines = [
        payload.headers.join(','),
        ...payload.rows.map((row) =>
          row
            .map((cell) => {
              const v = cell == null ? '' : String(cell);
              return `"${v.replace(/"/g, '""')}"`;
            })
            .join(','),
        ),
      ];
      return {
        contentType: 'text/csv',
        filename: `${payload.title.replace(/\s+/g, '_').toLowerCase()}.csv`,
        body: lines.join('\n'),
        encoding: 'utf8' as const,
      };
    }

    if (format === 'pdf') {
      const body = this.simplePdf(payload.title, payload.headers, payload.rows);
      return {
        contentType: 'application/pdf',
        filename: `${payload.title.replace(/\s+/g, '_').toLowerCase()}.pdf`,
        body,
        encoding: 'binary' as const,
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(payload.title.slice(0, 31));
    sheet.addRow(payload.headers);
    for (const row of payload.rows) sheet.addRow(row);
    sheet.getRow(1).font = { bold: true };
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${payload.title.replace(/\s+/g, '_').toLowerCase()}.xlsx`,
      body: buffer,
      encoding: 'binary' as const,
    };
  }

  /** Minimal single-page PDF for tabular exports (no external PDF dependency). */
  private simplePdf(
    title: string,
    headers: string[],
    rows: (string | number | null)[][],
  ): Buffer {
    const escape = (s: string) =>
      s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const lines = [
      title,
      '',
      headers.join(' | '),
      '-'.repeat(Math.min(100, headers.join(' | ').length)),
      ...rows.slice(0, 40).map((r) => r.map((c) => String(c ?? '')).join(' | ')),
    ];
    let y = 800;
    const content: string[] = ['BT', '/F1 10 Tf', '50 800 Td', '14 TL'];
    for (const line of lines) {
      content.push(`(${escape(line.slice(0, 110))}) Tj`, 'T*');
      y -= 14;
      if (y < 50) break;
    }
    content.push('ET');
    const stream = content.join('\n');
    const objects = [
      '1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj',
      '2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj',
      '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj',
      `4 0 obj<< /Length ${Buffer.byteLength(stream)} >>stream\n${stream}\nendstream endobj`,
      '5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(pdf));
      pdf += `${obj}\n`;
    }
    const xref = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf, 'utf8');
  }
}
