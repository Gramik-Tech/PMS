import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  EmployeeStatus,
  GuestTicketStatus,
  SystemRole,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  adminDepartmentEmployeeWhere,
  isDepartmentScopedAdmin,
  resolveScopedDepartmentId,
} from '../../common/admin-department-scope.util';
import {
  endOfIstDay,
  formatIstDate,
  hoursFromSeconds,
  mergeOverlapSeconds,
  sessionOverlapInterval,
  startOfIstDay,
} from '../kpis/kpi-dashboard.util';

const WORKFORCE_WHERE = {
  deletedAt: null as null,
  status: { in: [EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE] },
  user: {
    isActive: true,
    // Hide Super Admin + Project Manager from live workforce / Tech Team boards.
    roles: {
      none: {
        role: {
          key: { in: [SystemRole.SUPER_ADMIN, SystemRole.PROJECT_MANAGER] },
        },
      },
    },
  },
};

const OPEN_TASK: TaskStatus[] = [
  TaskStatus.NEW,
  TaskStatus.TRIAGED,
  TaskStatus.ASSIGNED,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.REVIEW,
];

const OPEN_TICKET: GuestTicketStatus[] = [
  GuestTicketStatus.OPEN,
  GuestTicketStatus.IN_PROGRESS,
  GuestTicketStatus.WAITING_ON_GUEST,
];

const TARGET_HOURS_PER_DAY = 8;

export type WorkforceAvailability =
  | 'WORKING_TASK'
  | 'WORKING_TICKET'
  | 'ASSIGNED'
  | 'FREE'
  | 'COMPLETED'
  | 'ON_LEAVE';

type LiveQuery = {
  date?: string;
  location?: string;
  departmentId?: string;
  search?: string;
  availability?: string;
  /** When set (department-scoped ADMIN), only that dept is visible in filters too. */
  scopedDepartmentId?: string;
};

@Injectable()
export class WorkforceLiveService {
  constructor(private prisma: PrismaService) {}

  private resolveDate(date?: string) {
    const dateStr =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : formatIstDate(new Date());
    return {
      dateStr,
      from: startOfIstDay(dateStr),
      to: endOfIstDay(dateStr),
    };
  }

  private toLeaveDate(dateStr: string) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  private assignRanks(rows: { id: string; lockHours: number }[]) {
    const ranks = new Map<string, number | null>();
    for (const row of rows) {
      if (row.lockHours <= 0) ranks.set(row.id, null);
    }
    const scored = [...rows]
      .filter((r) => r.lockHours > 0)
      .sort((a, b) => b.lockHours - a.lockHours);
    let lastHours: number | null = null;
    let lastRank = 0;
    scored.forEach((row, index) => {
      if (lastHours != null && row.lockHours === lastHours) {
        ranks.set(row.id, lastRank);
      } else {
        lastRank = index + 1;
        lastHours = row.lockHours;
        ranks.set(row.id, lastRank);
      }
    });
    return ranks;
  }

  private availabilityLabel(kind: WorkforceAvailability) {
    switch (kind) {
      case 'WORKING_TASK':
        return 'Working';
      case 'WORKING_TICKET':
        return 'On Ticket';
      case 'ASSIGNED':
        return 'Assigned';
      case 'FREE':
        return 'Free for Task';
      case 'COMPLETED':
        return 'All Completed';
      case 'ON_LEAVE':
        return 'On Leave';
      default:
        return kind;
    }
  }

  async overview(query: LiveQuery) {
    const { dateStr, from, to } = this.resolveDate(query.date);
    const now = new Date();
    const isToday = dateStr === formatIstDate(now);
    const leaveDate = this.toLeaveDate(dateStr);

    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        ...WORKFORCE_WHERE,
        ...(query.location ? { location: query.location as any } : {}),
        ...(query.departmentId
          ? { departmentId: query.departmentId }
          : query.scopedDepartmentId
            ? { departmentId: query.scopedDepartmentId }
            : {}),
      },
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        location: true,
        status: true,
        departmentId: true,
        workSchedule: true,
        user: { select: { id: true, fullName: true, email: true, isActive: true } },
        department: { select: { id: true, name: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });

    const ids = employees.map((e) => e.id);
    const userIds = employees.map((e) => e.user.id);
    const empByUserId = new Map(employees.map((e) => [e.user.id, e]));
    const departmentScoped = Boolean(query.departmentId || query.scopedDepartmentId);

    const empty = {
      generatedAt: now.toISOString(),
      timezone: 'Asia/Kolkata',
      date: dateStr,
      isToday,
      range: { from: from.toISOString(), to: to.toISOString(), label: dateStr },
      summary: {
        totalEmployees: 0,
        workingTask: 0,
        workingTicket: 0,
        assigned: 0,
        free: 0,
        completed: 0,
        onLeave: 0,
        activeTimers: 0,
        totalLockHours: 0,
        actualWorkingHours: 0,
        totalTargetHours: 0,
        completionPct: null as number | null,
      },
      statusDonut: [] as { key: WorkforceAvailability; label: string; count: number; pct: number }[],
      taskOverview: {
        total: 0,
        completed: 0,
        running: 0,
        pending: 0,
        overdue: 0,
      },
      ticketOverview: {
        total: 0,
        open: 0,
        running: 0,
        resolved: 0,
        closed: 0,
      },
      filters: {
        locations: [] as { value: string; label: string }[],
        departments: [] as { id: string; name: string }[],
      },
      employees: [] as any[],
    };

    if (!ids.length) return empty;

    const [
      leaves,
      taskSessions,
      ticketSessions,
      activeTaskTimers,
      activeTicketTimers,
      assignments,
      guestTickets,
      allDayTasks,
      allDayTickets,
      departments,
    ] = await Promise.all([
      this.prisma.employeeDayLeave.findMany({
        where: { leaveDate, employeeId: { in: ids } },
        select: { employeeId: true, leaveType: true },
      }),
      this.prisma.itTaskWorkSession.findMany({
        where: {
          employeeId: { in: ids },
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
          task: { deletedAt: null },
        },
        select: {
          employeeId: true,
          startedAt: true,
          endedAt: true,
          isActive: true,
          taskId: true,
          task: {
            select: {
              id: true,
              title: true,
              taskNumber: true,
              status: true,
              project: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: {
          employeeId: { in: ids },
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
        },
        select: {
          employeeId: true,
          startedAt: true,
          endedAt: true,
          isActive: true,
          ticketId: true,
          ticket: {
            select: {
              id: true,
              title: true,
              ticketNumber: true,
              status: true,
              category: true,
            },
          },
        },
      }),
      this.prisma.itTaskWorkSession.findMany({
        where: { employeeId: { in: ids }, isActive: true, task: { deletedAt: null } },
        select: {
          employeeId: true,
          startedAt: true,
          task: {
            select: {
              id: true,
              title: true,
              taskNumber: true,
              status: true,
              project: { select: { name: true } },
            },
          },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: { employeeId: { in: ids }, isActive: true },
        select: {
          employeeId: true,
          startedAt: true,
          ticket: {
            select: {
              id: true,
              title: true,
              ticketNumber: true,
              status: true,
              category: true,
            },
          },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.itTaskAssignment.findMany({
        where: {
          employeeId: { in: ids },
          isPrimary: true,
          task: { deletedAt: null },
        },
        select: {
          employeeId: true,
          task: {
            select: {
              id: true,
              title: true,
              taskNumber: true,
              status: true,
              dueDate: true,
              startDate: true,
              createdAt: true,
              project: { select: { name: true } },
            },
          },
        },
      }),
      this.prisma.guestTicket.findMany({
        where: { assignedToId: { in: userIds } },
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          status: true,
          category: true,
          priority: true,
          assignedToId: true,
          createdAt: true,
        },
      }),
      this.prisma.itTask.findMany({
        where: {
          deletedAt: null,
          ...(departmentScoped
            ? { assignments: { some: { employeeId: { in: ids }, isPrimary: true } } }
            : {}),
          OR: [
            { startDate: { gte: from, lte: to } },
            { dueDate: { gte: from, lte: to } },
            { createdAt: { gte: from, lte: to } },
            {
              status: { in: OPEN_TASK },
              assignments: { some: { employeeId: { in: ids }, isPrimary: true } },
            },
          ],
        },
        select: {
          id: true,
          status: true,
          dueDate: true,
          assignments: {
            where: { isPrimary: true },
            select: { employeeId: true },
            take: 1,
          },
        },
      }),
      this.prisma.guestTicket.findMany({
        where: {
          ...(departmentScoped ? { assignedToId: { in: userIds } } : {}),
          OR: [
            { createdAt: { gte: from, lte: to } },
            { status: { in: OPEN_TICKET }, assignedToId: { in: userIds } },
            {
              status: { in: [GuestTicketStatus.RESOLVED, GuestTicketStatus.CLOSED] },
              updatedAt: { gte: from, lte: to },
            },
          ],
        },
        select: { id: true, status: true, assignedToId: true },
      }),
      this.prisma.department.findMany({
        where: {
          deletedAt: null,
          ...(query.scopedDepartmentId || query.departmentId
            ? { id: query.scopedDepartmentId || query.departmentId }
            : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const leaveByEmp = new Map(leaves.map((l) => [l.employeeId, l.leaveType]));

    const lockSecByEmp = new Map<string, number>();
    const intervalsByEmp = new Map<string, { start: number; end: number }[]>();
    const pushInterval = (
      employeeId: string,
      startedAt: Date,
      endedAt: Date | null,
      isActive: boolean,
    ) => {
      const interval = sessionOverlapInterval(
        startedAt,
        isActive ? null : endedAt,
        from,
        to,
        now,
      );
      if (!interval) return;
      const list = intervalsByEmp.get(employeeId) || [];
      list.push(interval);
      intervalsByEmp.set(employeeId, list);
    };
    for (const s of taskSessions) {
      pushInterval(s.employeeId, s.startedAt, s.endedAt, s.isActive);
    }
    for (const s of ticketSessions) {
      pushInterval(s.employeeId, s.startedAt, s.endedAt, s.isActive);
    }
    for (const [employeeId, intervals] of intervalsByEmp) {
      lockSecByEmp.set(employeeId, mergeOverlapSeconds(intervals));
    }

    const taskTimerByEmp = new Map<string, (typeof activeTaskTimers)[number]>();
    for (const t of activeTaskTimers) {
      if (!taskTimerByEmp.has(t.employeeId)) taskTimerByEmp.set(t.employeeId, t);
    }
    const ticketTimerByEmp = new Map<string, (typeof activeTicketTimers)[number]>();
    for (const t of activeTicketTimers) {
      if (!ticketTimerByEmp.has(t.employeeId)) ticketTimerByEmp.set(t.employeeId, t);
    }

    const tasksByEmp = new Map<string, typeof assignments>();
    for (const a of assignments) {
      const list = tasksByEmp.get(a.employeeId) || [];
      list.push(a);
      tasksByEmp.set(a.employeeId, list);
    }
    const ticketsByEmp = new Map<string, typeof guestTickets>();
    for (const t of guestTickets) {
      if (!t.assignedToId) continue;
      const emp = empByUserId.get(t.assignedToId);
      if (!emp) continue;
      const list = ticketsByEmp.get(emp.id) || [];
      list.push(t);
      ticketsByEmp.set(emp.id, list);
    }

    // Task/ticket overview counts (today-scoped + open assigned)
    const taskIds = new Set(allDayTasks.map((t) => t.id));
    let taskCompleted = 0;
    let taskRunning = 0;
    let taskPending = 0;
    let taskOverdue = 0;
    for (const t of allDayTasks) {
      if (t.status === TaskStatus.COMPLETED) taskCompleted += 1;
      else if (t.status === TaskStatus.IN_PROGRESS) taskRunning += 1;
      else if (OPEN_TASK.includes(t.status)) {
        taskPending += 1;
        if (t.dueDate && t.dueDate < now) taskOverdue += 1;
      }
    }

    let ticketOpen = 0;
    let ticketRunning = 0;
    let ticketResolved = 0;
    let ticketClosed = 0;
    const ticketIds = new Set(allDayTickets.map((t) => t.id));
    for (const t of allDayTickets) {
      if (t.status === GuestTicketStatus.RESOLVED) ticketResolved += 1;
      else if (t.status === GuestTicketStatus.CLOSED) ticketClosed += 1;
      else if (t.status === GuestTicketStatus.IN_PROGRESS) ticketRunning += 1;
      else if (OPEN_TICKET.includes(t.status)) ticketOpen += 1;
    }

    const rows = employees.map((emp) => {
      const onLeave = leaveByEmp.has(emp.id) || emp.status === EmployeeStatus.ON_LEAVE;
      const taskTimer = isToday ? taskTimerByEmp.get(emp.id) : undefined;
      const ticketTimer =
        isToday && !taskTimer ? ticketTimerByEmp.get(emp.id) : undefined;
      // If both somehow active, task wins for display but prefer actual active kinds.
      const hasTaskTimer = Boolean(isToday && taskTimerByEmp.get(emp.id));
      const hasTicketTimer = Boolean(isToday && ticketTimerByEmp.get(emp.id) && !hasTaskTimer);

      const empTasks = tasksByEmp.get(emp.id) || [];
      const empTickets = ticketsByEmp.get(emp.id) || [];
      const openTasks = empTasks.filter((a) => OPEN_TASK.includes(a.task.status));
      const completedTasks = empTasks.filter((a) => a.task.status === TaskStatus.COMPLETED);
      const openTickets = empTickets.filter((t) => OPEN_TICKET.includes(t.status));
      const assignedTaskCount = openTasks.length;
      const assignedTicketCount = openTickets.length;
      const completedTaskCount = completedTasks.length;
      const hadWork = empTasks.length > 0 || empTickets.length > 0;
      const outstanding = assignedTaskCount + assignedTicketCount;

      let availability: WorkforceAvailability;
      if (onLeave) availability = 'ON_LEAVE';
      else if (hasTaskTimer) availability = 'WORKING_TASK';
      else if (hasTicketTimer) availability = 'WORKING_TICKET';
      else if (outstanding > 0) availability = 'ASSIGNED';
      else if (hadWork && outstanding === 0) availability = 'COMPLETED';
      else availability = 'FREE';

      const lockSec = lockSecByEmp.get(emp.id) || 0;
      const lockHours = hoursFromSeconds(lockSec) || 0;
      const targetHours =
        onLeave && leaveByEmp.get(emp.id) === 'FULL_DAY' ? 0 : TARGET_HOURS_PER_DAY;
      const completionPct =
        targetHours > 0 ? Math.round((lockHours / targetHours) * 1000) / 10 : null;

      const currentTask = taskTimer?.task;
      const currentTicket = ticketTimer?.ticket;
      const currentWork = currentTask
        ? {
            kind: 'TASK' as const,
            id: currentTask.id,
            code: currentTask.taskNumber,
            title: currentTask.title,
            project: currentTask.project?.name || null,
            startedAt: taskTimer!.startedAt.toISOString(),
          }
        : currentTicket
          ? {
              kind: 'TICKET' as const,
              id: currentTicket.id,
              code: currentTicket.ticketNumber,
              title: currentTicket.title,
              project: currentTicket.category || 'Support',
              startedAt: ticketTimer!.startedAt.toISOString(),
            }
          : openTasks[0]
            ? {
                kind: 'TASK' as const,
                id: openTasks[0].task.id,
                code: openTasks[0].task.taskNumber,
                title: openTasks[0].task.title,
                project: openTasks[0].task.project?.name || null,
                startedAt: null as string | null,
              }
            : openTickets[0]
              ? {
                  kind: 'TICKET' as const,
                  id: openTickets[0].id,
                  code: openTickets[0].ticketNumber,
                  title: openTickets[0].title,
                  project: openTickets[0].category || 'Support',
                  startedAt: null as string | null,
                }
              : null;

      return {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.user.fullName,
        email: emp.user.email,
        designation: emp.designation,
        location: emp.location,
        locationLabel:
          emp.location === 'LUCKNOW'
            ? 'Lucknow'
            : emp.location === 'NOIDA'
              ? 'Noida'
              : emp.location || '—',
        departmentId: emp.departmentId,
        department: emp.department?.name || null,
        availability,
        availabilityLabel: this.availabilityLabel(availability),
        onLeave,
        lockHours,
        workingHours: lockHours,
        targetHours,
        completionPct,
        lockSec,
        assignedTaskCount,
        assignedTicketCount,
        completedTaskCount,
        currentProject: currentWork?.project || null,
        currentWork,
        timerStartedAt: currentWork?.startedAt || null,
        isTimerActive: Boolean(hasTaskTimer || hasTicketTimer),
        rank: null as number | null,
      };
    });

    const ranks = this.assignRanks(rows);
    let ranked = rows
      .map((r) => ({ ...r, rank: ranks.get(r.id) ?? null }))
      .sort((a, b) => {
        if (a.rank == null && b.rank == null) return a.fullName.localeCompare(b.fullName);
        if (a.rank == null) return 1;
        if (b.rank == null) return -1;
        if (a.rank !== b.rank) return a.rank - b.rank;
        return b.lockHours - a.lockHours;
      });

    const search = (query.search || '').trim().toLowerCase();
    if (search) {
      ranked = ranked.filter(
        (r) =>
          r.fullName.toLowerCase().includes(search) ||
          r.employeeCode.toLowerCase().includes(search) ||
          (r.designation || '').toLowerCase().includes(search) ||
          (r.email || '').toLowerCase().includes(search),
      );
    }
    if (query.availability) {
      ranked = ranked.filter((r) => r.availability === query.availability);
    }

    const countKind = (k: WorkforceAvailability) =>
      ranked.filter((r) => r.availability === k).length;
    // Donut uses unfiltered workforce for accurate org picture — then apply same location/dept.
    // Use `rows` (pre search/availability filter) for summary cards of whole filtered org slice.
    const orgRows = rows; // location/dept already applied
    const orgCount = (k: WorkforceAvailability) =>
      orgRows.filter((r) => r.availability === k).length;

    const totalEmployees = orgRows.length;
    const workingTask = orgCount('WORKING_TASK');
    const workingTicket = orgCount('WORKING_TICKET');
    const assigned = orgCount('ASSIGNED');
    const free = orgCount('FREE');
    const completed = orgCount('COMPLETED');
    const onLeave = orgCount('ON_LEAVE');
    const activeTimers = orgRows.filter((r) => r.isTimerActive).length;
    const totalLockHours =
      Math.round(orgRows.reduce((s, r) => s + r.lockHours, 0) * 100) / 100;
    const eligibleForTarget = orgRows.filter(
      (r) => !(r.onLeave && (leaveByEmp.get(r.id) === 'FULL_DAY' || r.availability === 'ON_LEAVE')),
    ).length;
    // Spec: Eligible × 8; exclude full-day leave from target pool.
    const totalTargetHours = eligibleForTarget * TARGET_HOURS_PER_DAY;
    const completionPct =
      totalTargetHours > 0
        ? Math.round((totalLockHours / totalTargetHours) * 1000) / 10
        : null;

    const donutKeys: WorkforceAvailability[] = [
      'WORKING_TASK',
      'WORKING_TICKET',
      'ASSIGNED',
      'FREE',
      'COMPLETED',
      'ON_LEAVE',
    ];
    const statusDonut = donutKeys.map((key) => {
      const count = orgCount(key);
      return {
        key,
        label: this.availabilityLabel(key),
        count,
        pct: totalEmployees > 0 ? Math.round((count / totalEmployees) * 1000) / 10 : 0,
      };
    });

    const locationSet = new Map<string, string>();
    for (const r of employees) {
      if (!r.location) continue;
      locationSet.set(
        r.location,
        r.location === 'LUCKNOW' ? 'Lucknow' : r.location === 'NOIDA' ? 'Noida' : r.location,
      );
    }

    void countKind;
    void taskIds;
    void ticketIds;

    return {
      generatedAt: now.toISOString(),
      timezone: 'Asia/Kolkata',
      date: dateStr,
      isToday,
      range: { from: from.toISOString(), to: to.toISOString(), label: dateStr },
      summary: {
        totalEmployees,
        workingTask,
        workingTicket,
        assigned,
        free,
        completed,
        onLeave,
        activeTimers,
        totalLockHours,
        actualWorkingHours: totalLockHours,
        totalTargetHours,
        completionPct,
      },
      statusDonut,
      taskOverview: {
        total: allDayTasks.length,
        completed: taskCompleted,
        running: taskRunning,
        pending: taskPending,
        overdue: taskOverdue,
      },
      ticketOverview: {
        total: allDayTickets.length,
        open: ticketOpen,
        running: ticketRunning,
        resolved: ticketResolved,
        closed: ticketClosed,
      },
      filters: {
        locations: [...locationSet.entries()].map(([value, label]) => ({ value, label })),
        departments: departments.map((d) => ({ id: d.id, name: d.name })),
      },
      employees: ranked,
    };
  }

  async employeeDetail(employeeId: string, date?: string, actor?: AuthUser) {
    const { dateStr, from, to } = this.resolveDate(date);
    const now = new Date();
    const leaveDate = this.toLeaveDate(dateStr);

    const emp = await this.prisma.employeeProfile.findFirst({
      where: {
        id: employeeId,
        ...WORKFORCE_WHERE,
        ...(actor ? adminDepartmentEmployeeWhere(actor) : {}),
      },
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        location: true,
        status: true,
        departmentId: true,
        user: { select: { id: true, fullName: true, email: true } },
        department: { select: { id: true, name: true } },
      },
    });
    if (!emp) {
      if (actor && isDepartmentScopedAdmin(actor)) {
        throw new ForbiddenException('Employee is outside your department');
      }
      throw new NotFoundException('Employee not found');
    }

    const scopedDept = actor ? resolveScopedDepartmentId(actor, null) : undefined;
    const full = await this.overview({
      date: dateStr,
      departmentId: scopedDept,
      scopedDepartmentId: scopedDept,
    });
    const employeeRow = full.employees.find((e) => e.id === employeeId) || null;

    const leave = await this.prisma.employeeDayLeave.findFirst({
      where: { employeeId, leaveDate },
      select: { leaveType: true },
    });

    const [taskAssignments, tickets, taskSessions, ticketSessions] = await Promise.all([
      this.prisma.itTaskAssignment.findMany({
        where: { employeeId, isPrimary: true, task: { deletedAt: null } },
        select: {
          task: {
            select: {
              id: true,
              taskNumber: true,
              title: true,
              priority: true,
              status: true,
              startDate: true,
              dueDate: true,
              createdAt: true,
              project: { select: { name: true } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
        take: 100,
      }),
      this.prisma.guestTicket.findMany({
        where: { assignedToId: emp.user.id },
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          category: true,
          priority: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.itTaskWorkSession.findMany({
        where: {
          employeeId,
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
          task: { deletedAt: null },
        },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          durationSec: true,
          isActive: true,
          task: { select: { id: true, title: true, taskNumber: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: {
          employeeId,
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
        },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          durationSec: true,
          isActive: true,
          ticket: { select: { id: true, title: true, ticketNumber: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    const sessionLock = (startedAt: Date, endedAt: Date | null, isActive: boolean) => {
      const interval = sessionOverlapInterval(
        startedAt,
        isActive ? null : endedAt,
        from,
        to,
        now,
      );
      return interval ? mergeOverlapSeconds([interval]) : 0;
    };

    const tasks = taskAssignments.map((a) => {
      const lockSec = taskSessions
        .filter((s) => s.task.id === a.task.id)
        .reduce(
          (sum, s) => sum + sessionLock(s.startedAt, s.endedAt, s.isActive),
          0,
        );
      const running = taskSessions.find((s) => s.task.id === a.task.id && s.isActive);
      return {
        id: a.task.id,
        code: a.task.taskNumber,
        title: a.task.title,
        project: a.task.project?.name || null,
        priority: a.task.priority,
        status: a.task.status,
        assignedAt: a.task.startDate || a.task.createdAt,
        dueDate: a.task.dueDate,
        lockHours: hoursFromSeconds(lockSec) || 0,
        workingHours: hoursFromSeconds(lockSec) || 0,
        isTimerActive: Boolean(running),
        timerStartedAt: running?.startedAt?.toISOString() || null,
      };
    });

    const ticketRows = tickets.map((t) => {
      const lockSec = ticketSessions
        .filter((s) => s.ticket.id === t.id)
        .reduce(
          (sum, s) => sum + sessionLock(s.startedAt, s.endedAt, s.isActive),
          0,
        );
      const running = ticketSessions.find((s) => s.ticket.id === t.id && s.isActive);
      return {
        id: t.id,
        code: t.ticketNumber,
        title: t.title,
        category: t.category,
        priority: t.priority,
        status: t.status,
        assignedAt: t.createdAt,
        lockHours: hoursFromSeconds(lockSec) || 0,
        workingHours: hoursFromSeconds(lockSec) || 0,
        isTimerActive: Boolean(running),
        timerStartedAt: running?.startedAt?.toISOString() || null,
      };
    });

    const timesheet = [
      ...taskSessions.map((s) => ({
        id: s.id,
        kind: 'TASK' as const,
        label: s.task.taskNumber || s.task.title,
        title: s.task.title,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() || null,
        durationSec: s.isActive
          ? sessionLock(s.startedAt, null, true)
          : sessionLock(s.startedAt, s.endedAt, false),
        isActive: s.isActive,
      })),
      ...ticketSessions.map((s) => ({
        id: s.id,
        kind: 'TICKET' as const,
        label: s.ticket.ticketNumber,
        title: s.ticket.title,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() || null,
        durationSec: s.isActive
          ? sessionLock(s.startedAt, null, true)
          : sessionLock(s.startedAt, s.endedAt, false),
        isActive: s.isActive,
      })),
    ].sort((a, b) => +new Date(b.startedAt) - +new Date(a.startedAt));

    const activity = timesheet.map((s) => ({
      id: s.id,
      kind: s.kind,
      title: s.title,
      label: s.label,
      at: s.startedAt,
      endedAt: s.endedAt,
      durationSec: s.durationSec,
      isActive: s.isActive,
    }));

    return {
      generatedAt: now.toISOString(),
      date: dateStr,
      profile: {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.user.fullName,
        email: emp.user.email,
        designation: emp.designation,
        location: emp.location,
        locationLabel:
          emp.location === 'LUCKNOW'
            ? 'Lucknow'
            : emp.location === 'NOIDA'
              ? 'Noida'
              : emp.location || '—',
        department: emp.department?.name || null,
        onLeave: Boolean(leave) || emp.status === EmployeeStatus.ON_LEAVE,
        leaveType: leave?.leaveType || null,
      },
      summary: employeeRow
        ? {
            availability: employeeRow.availability,
            availabilityLabel: employeeRow.availabilityLabel,
            lockHours: employeeRow.lockHours,
            workingHours: employeeRow.workingHours,
            targetHours: employeeRow.targetHours,
            completionPct: employeeRow.completionPct,
            assignedTaskCount: employeeRow.assignedTaskCount,
            assignedTicketCount: employeeRow.assignedTicketCount,
            completedTaskCount: employeeRow.completedTaskCount,
            currentProject: employeeRow.currentProject,
            currentWork: employeeRow.currentWork,
            isTimerActive: employeeRow.isTimerActive,
            timerStartedAt: employeeRow.timerStartedAt,
          }
        : null,
      tasks,
      tickets: ticketRows,
      activity,
      timesheet,
    };
  }

  /** Public Support Desk board — names + live work status only (no emails / ids for actions). */
  async publicTechTeamStatus() {
    const overview = await this.overview({});
    return {
      generatedAt: overview.generatedAt,
      date: overview.date,
      timezone: overview.timezone,
      members: overview.employees.map((e) => ({
        id: e.id,
        fullName: e.fullName,
        designation: e.designation,
        department: e.department,
        availability: e.availability,
        availabilityLabel: e.availabilityLabel,
        currentProject: e.currentProject,
        currentWorkTitle: e.currentWork?.title || null,
        currentWorkKind: e.currentWork?.kind || null,
        isTimerActive: e.isTimerActive,
        timerStartedAt: e.timerStartedAt,
      })),
    };
  }
}
