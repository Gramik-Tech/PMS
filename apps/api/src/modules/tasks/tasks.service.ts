import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EmployeeLocation,
  GuestTicketStatus,
  NotificationType,
  SystemRole,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { adminDepartmentEmployeeWhere } from '../../common/admin-department-scope.util';
import {
  AssignTaskDto,
  CommentTaskDto,
  CreateTaskDto,
  PlanningQueryDto,
  StatusTaskDto,
  UpdateTaskDto,
} from './dto/task.dto';
import {
  endOfIstDay,
  formatIstDate,
  hoursFromSeconds,
  mergeOverlapSeconds,
  sessionOverlapInterval,
  startOfIstDay,
} from '../kpis/kpi-dashboard.util';
import { FreeFromTaskService } from '../notifications/free-from-task.service';
import { ProjectsService } from '../projects/projects.service';

function formatHms(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

type PlanningItem = {
  kind: 'TASK' | 'TICKET';
  id: string;
  title: string;
  ticketNumber: string | null;
  status: string;
  priority: string;
  project: string | null;
  employeeId: string;
  employeeName: string;
  startDate: string | null;
  dueDate: string | null;
  lockTimeSec: number;
  lockTimeHours: number;
  lockTimeLabel: string;
  isTimerActive: boolean;
  timerStartedAt: string | null;
};

@Injectable()
export class TasksService {
  constructor(
    private prisma: PrismaService,
    private freeFromTask: FreeFromTaskService,
    private projects: ProjectsService,
  ) {}

  private taskInclude = {
    project: true,
    department: true,
    createdBy: { select: { id: true, fullName: true, email: true } },
    assignments: {
      include: { employee: { include: { user: { select: { fullName: true, email: true } } } } },
    },
    comments: {
      where: { deletedAt: null },
      include: { author: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'asc' as const },
      take: 500,
    },
    attachments: true,
    statusHistory: { orderBy: { createdAt: 'desc' as const }, take: 20 },
    workSessions: { orderBy: { startedAt: 'desc' as const }, take: 20 },
  };

  private taskPrefix(location?: EmployeeLocation | string | null) {
    return location === EmployeeLocation.LUCKNOW || location === 'LUCKNOW'
      ? 'GR-TL'
      : 'GR-TN';
  }

  private async nextTaskNumber(location?: EmployeeLocation | string | null) {
    const prefix = this.taskPrefix(location);
    const latest = await this.prisma.itTask.findFirst({
      where: { taskNumber: { startsWith: `${prefix}-` } },
      orderBy: { taskNumber: 'desc' },
      select: { taskNumber: true },
    });
    const next = latest?.taskNumber
      ? Number(latest.taskNumber.slice(prefix.length + 1)) + 1
      : 1;
    const seq = Number.isFinite(next) && next > 0 ? next : 1;
    return `${prefix}-${String(seq).padStart(3, '0')}`;
  }

  private async resolveTaskLocation(
    assigneeId?: string | null,
    createdByUserId?: string,
  ): Promise<EmployeeLocation> {
    if (assigneeId) {
      const assignee = await this.prisma.employeeProfile.findUnique({
        where: { id: assigneeId },
        select: { location: true },
      });
      if (assignee?.location) return assignee.location;
    }
    if (createdByUserId) {
      const creator = await this.prisma.employeeProfile.findFirst({
        where: { userId: createdByUserId, deletedAt: null },
        select: { location: true },
      });
      if (creator?.location) return creator.location;
    }
    return EmployeeLocation.NOIDA;
  }

  private isElevated(user: AuthUser) {
    return user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'].includes(r),
    );
  }

  private isEmployeeOnly(user: AuthUser) {
    return user.roles.includes('EMPLOYEE') && !this.isElevated(user);
  }

  async list(user: AuthUser, query: {
    status?: TaskStatus;
    projectId?: string;
    search?: string;
    assigneeId?: string;
  }) {
    const isEmployeeOnly = this.isEmployeeOnly(user);

    return this.prisma.itTask.findMany({
      where: {
        deletedAt: null,
        status: query.status,
        projectId: query.projectId,
        ...(query.search
          ? { title: { contains: query.search, mode: 'insensitive' } }
          : {}),
        ...(query.assigneeId || isEmployeeOnly
          ? {
              assignments: {
                some: { employeeId: query.assigneeId || user.employeeId || '__none__' },
              },
            }
          : {}),
      },
      include: this.taskInclude,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });
  }

  /**
   * Day-wise task planning: IT tasks + support tickets with total lock (timer) time.
   * Default date = today (IST). Optional employee filter.
   */
  async planning(user: AuthUser, query: PlanningQueryDto) {
    const elevated = this.isElevated(user);
    const selfOnly = this.isEmployeeOnly(user);
    if (selfOnly && !user.employeeId) {
      throw new ForbiddenException('Employee profile required');
    }

    const employeeId = selfOnly
      ? user.employeeId!
      : query.employeeId || undefined;

    const dateStr =
      query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
        ? query.date
        : formatIstDate(new Date());
    const from = startOfIstDay(dateStr);
    const to = endOfIstDay(dateStr);
    const now = new Date();
    const isToday = dateStr === formatIstDate(now);

    const sessionEmpFilter = employeeId ? { employeeId } : {};

    const [taskSessions, ticketSessions, employees] = await Promise.all([
      this.prisma.itTaskWorkSession.findMany({
        where: {
          ...sessionEmpFilter,
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
          task: { deletedAt: null },
        },
        include: {
          task: {
            select: {
              id: true,
              taskNumber: true,
              title: true,
              status: true,
              priority: true,
              startDate: true,
              dueDate: true,
              project: { select: { name: true } },
            },
          },
          employee: {
            select: {
              id: true,
              user: { select: { fullName: true } },
            },
          },
        },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: {
          ...sessionEmpFilter,
          startedAt: { lte: to },
          OR: [{ endedAt: { gte: from } }, { endedAt: null }, { isActive: true }],
        },
        include: {
          ticket: {
            select: {
              id: true,
              ticketNumber: true,
              title: true,
              status: true,
              priority: true,
              createdAt: true,
            },
          },
          employee: {
            select: {
              id: true,
              user: { select: { fullName: true } },
            },
          },
        },
      }),
      this.prisma.employeeProfile.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          ...adminDepartmentEmployeeWhere(user),
          user: {
            isActive: true,
            // Daily Employee Task Planning is for working staff only —
            // exclude Super Admin and Project Managers (view-only portal).
            roles: {
              none: {
                role: {
                  key: {
                    in: [SystemRole.SUPER_ADMIN, SystemRole.PROJECT_MANAGER],
                  },
                },
              },
            },
          },
          ...(selfOnly && user.employeeId ? { id: user.employeeId } : {}),
        },
        select: {
          id: true,
          employeeCode: true,
          user: { select: { fullName: true } },
        },
        orderBy: { user: { fullName: 'asc' } },
      }),
    ]);

    type Acc = {
      kind: 'TASK' | 'TICKET';
      id: string;
      title: string;
      ticketNumber: string | null;
      status: string;
      priority: string;
      project: string | null;
      employeeId: string;
      employeeName: string;
      startDate: Date | null;
      dueDate: Date | null;
      intervals: { start: number; end: number }[];
      isTimerActive: boolean;
      timerStartedAt: Date | null;
    };

    const map = new Map<string, Acc>();

    const touch = (
      key: string,
      base: Omit<Acc, 'intervals' | 'isTimerActive' | 'timerStartedAt'>,
      interval: { start: number; end: number } | null,
      active: boolean,
      startedAt: Date,
    ) => {
      let row = map.get(key);
      if (!row) {
        row = {
          ...base,
          intervals: [],
          isTimerActive: false,
          timerStartedAt: null,
        };
        map.set(key, row);
      }
      if (interval) row.intervals.push(interval);
      if (active) {
        row.isTimerActive = true;
        if (!row.timerStartedAt || startedAt < row.timerStartedAt) {
          row.timerStartedAt = startedAt;
        }
      }
    };

    for (const s of taskSessions) {
      const interval = sessionOverlapInterval(
        s.startedAt,
        s.isActive ? null : s.endedAt,
        from,
        to,
        now,
      );
      if (!interval && !s.isActive) continue;
      touch(
        `TASK:${s.taskId}:${s.employeeId}`,
        {
          kind: 'TASK',
          id: s.task.id,
          title: s.task.title,
          ticketNumber: s.task.taskNumber,
          status: s.task.status,
          priority: s.task.priority,
          project: s.task.project?.name || null,
          employeeId: s.employee.id,
          employeeName: s.employee.user.fullName,
          startDate: s.task.startDate,
          dueDate: s.task.dueDate,
        },
        interval,
        s.isActive,
        s.startedAt,
      );
    }

    for (const s of ticketSessions) {
      const interval = sessionOverlapInterval(
        s.startedAt,
        s.isActive ? null : s.endedAt,
        from,
        to,
        now,
      );
      if (!interval && !s.isActive) continue;
      touch(
        `TICKET:${s.ticketId}:${s.employeeId}`,
        {
          kind: 'TICKET',
          id: s.ticket.id,
          title: s.ticket.title,
          ticketNumber: s.ticket.ticketNumber,
          status: s.ticket.status,
          priority: s.ticket.priority,
          project: null,
          employeeId: s.employee.id,
          employeeName: s.employee.user.fullName,
          startDate: s.ticket.createdAt,
          dueDate: null,
        },
        interval,
        s.isActive,
        s.startedAt,
      );
    }

    // For today: also surface open assigned work with 0 lock time (planning).
    if (isToday) {
      const openTaskStatuses: TaskStatus[] = [
        TaskStatus.NEW,
        TaskStatus.TRIAGED,
        TaskStatus.ASSIGNED,
        TaskStatus.IN_PROGRESS,
        TaskStatus.BLOCKED,
        TaskStatus.REVIEW,
      ];
      const openTicketStatuses: GuestTicketStatus[] = [
        GuestTicketStatus.OPEN,
        GuestTicketStatus.IN_PROGRESS,
        GuestTicketStatus.WAITING_ON_GUEST,
      ];

      const assigneeProfileFilter = employeeId
        ? await this.prisma.employeeProfile.findFirst({
            where: { id: employeeId, deletedAt: null },
            select: { id: true, userId: true, user: { select: { fullName: true } } },
          })
        : null;

      const [openTasks, openTickets] = await Promise.all([
        this.prisma.itTask.findMany({
          where: {
            deletedAt: null,
            status: { in: openTaskStatuses },
            assignments: {
              some: {
                isPrimary: true,
                ...(employeeId ? { employeeId } : {}),
              },
            },
          },
          select: {
            id: true,
            taskNumber: true,
            title: true,
            status: true,
            priority: true,
            startDate: true,
            dueDate: true,
            project: { select: { name: true } },
            assignments: {
              where: { isPrimary: true, ...(employeeId ? { employeeId } : {}) },
              take: 1,
              include: {
                employee: {
                  select: { id: true, user: { select: { fullName: true } } },
                },
              },
            },
          },
          take: 500,
        }),
        this.prisma.guestTicket.findMany({
          where: {
            status: { in: openTicketStatuses },
            assignedToId: employeeId
              ? assigneeProfileFilter?.userId || '__none__'
              : { not: null },
          },
          select: {
            id: true,
            ticketNumber: true,
            title: true,
            status: true,
            priority: true,
            assignedToId: true,
            createdAt: true,
          },
          take: 500,
        }),
      ]);

      const assigneeUserIds = [
        ...new Set(
          openTickets
            .map((t) => t.assignedToId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const assigneeProfiles =
        employeeId && assigneeProfileFilter
          ? [assigneeProfileFilter]
          : assigneeUserIds.length
            ? await this.prisma.employeeProfile.findMany({
                where: { userId: { in: assigneeUserIds }, deletedAt: null },
                select: {
                  id: true,
                  userId: true,
                  user: { select: { fullName: true } },
                },
              })
            : [];
      const profileByUserId = new Map(assigneeProfiles.map((p) => [p.userId, p]));

      for (const t of openTasks) {
        const emp = t.assignments[0]?.employee;
        if (!emp) continue;
        const key = `TASK:${t.id}:${emp.id}`;
        if (map.has(key)) continue;
        map.set(key, {
          kind: 'TASK',
          id: t.id,
          title: t.title,
          ticketNumber: t.taskNumber,
          status: t.status,
          priority: t.priority,
          project: t.project?.name || null,
          employeeId: emp.id,
          employeeName: emp.user.fullName,
          startDate: t.startDate,
          dueDate: t.dueDate,
          intervals: [],
          isTimerActive: false,
          timerStartedAt: null,
        });
      }

      for (const t of openTickets) {
        const emp = t.assignedToId ? profileByUserId.get(t.assignedToId) : undefined;
        if (!emp) continue;
        const key = `TICKET:${t.id}:${emp.id}`;
        if (map.has(key)) continue;
        map.set(key, {
          kind: 'TICKET',
          id: t.id,
          title: t.title,
          ticketNumber: t.ticketNumber,
          status: t.status,
          priority: t.priority,
          project: null,
          employeeId: emp.id,
          employeeName: emp.user.fullName,
          startDate: t.createdAt,
          dueDate: null,
          intervals: [],
          isTimerActive: false,
          timerStartedAt: null,
        });
      }
    }

    const planningEmployeeIds = new Set(employees.map((e) => e.id));

    const items: PlanningItem[] = [...map.values()]
      .filter((row) => planningEmployeeIds.has(row.employeeId))
      .map((row) => {
        const lockTimeSec = mergeOverlapSeconds(row.intervals);
        return {
          kind: row.kind,
          id: row.id,
          title: row.title,
          ticketNumber: row.ticketNumber,
          status: row.status,
          priority: row.priority,
          project: row.project,
          employeeId: row.employeeId,
          employeeName: row.employeeName,
          startDate: row.startDate?.toISOString() || null,
          dueDate: row.dueDate?.toISOString() || null,
          lockTimeSec,
          lockTimeHours: hoursFromSeconds(lockTimeSec) || 0,
          lockTimeLabel: formatHms(lockTimeSec),
          isTimerActive: row.isTimerActive,
          timerStartedAt: row.timerStartedAt?.toISOString() || null,
        };
      })
      .sort((a, b) => {
        if (a.isTimerActive !== b.isTimerActive) return a.isTimerActive ? -1 : 1;
        if (b.lockTimeSec !== a.lockTimeSec) return b.lockTimeSec - a.lockTimeSec;
        return a.employeeName.localeCompare(b.employeeName) || a.title.localeCompare(b.title);
      });

    // Employees without elevated access shouldn't see the full filter list.
    const employeeOptions = elevated
      ? employees.map((e) => ({
          id: e.id,
          name: e.user.fullName,
          employeeCode: e.employeeCode,
        }))
      : employees
          .filter((e) => e.id === user.employeeId)
          .map((e) => ({
            id: e.id,
            name: e.user.fullName,
            employeeCode: e.employeeCode,
          }));

    const totalLockSec = items.reduce((s, i) => s + i.lockTimeSec, 0);
    const byEmp = new Map<string, number>();
    for (const i of items) {
      byEmp.set(i.employeeId, (byEmp.get(i.employeeId) || 0) + i.lockTimeSec);
    }

    return {
      generatedAt: now.toISOString(),
      selfOnly,
      lockedEmployeeId: selfOnly ? user.employeeId : null,
      date: dateStr,
      range: { from: from.toISOString(), to: to.toISOString(), label: dateStr },
      summary: {
        totalItems: items.length,
        taskCount: items.filter((i) => i.kind === 'TASK').length,
        ticketCount: items.filter((i) => i.kind === 'TICKET').length,
        totalLockSec,
        totalLockLabel: formatHms(totalLockSec),
        totalLockHours: hoursFromSeconds(totalLockSec) || 0,
        activeTimers: items.filter((i) => i.isTimerActive).length,
        employeeCount: byEmp.size,
      },
      employees: employeeOptions,
      items,
    };
  }

  async get(id: string, user: AuthUser) {
    const task = await this.prisma.itTask.findFirst({
      where: { id, deletedAt: null },
      include: this.taskInclude,
    });
    if (!task) throw new NotFoundException('Task not found');
    this.assertCanView(task, user);
    return task;
  }

  /** Current user's active work timer (task or support ticket), if any. */
  async activeTimer(user: AuthUser) {
    if (!user.employeeId) {
      return {
        active: false as const,
        kind: null,
        item: null,
        freeSince: null,
        lockedFreeSec: null,
        dailyFreeSec: 0,
        freeClockRunning: false,
      };
    }

    const [taskSession, ticketSession] = await Promise.all([
      this.prisma.itTaskWorkSession.findFirst({
        where: { employeeId: user.employeeId, isActive: true },
        include: {
          task: {
            select: {
              id: true,
              title: true,
              taskNumber: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.guestTicketWorkSession.findFirst({
        where: { employeeId: user.employeeId, isActive: true },
        include: {
          ticket: {
            select: {
              id: true,
              title: true,
              ticketNumber: true,
              status: true,
            },
          },
        },
      }),
    ]);

    if (taskSession?.task) {
      const locked = await this.freeFromTask.lockedFreeStatus(user.employeeId);
      return {
        active: true as const,
        kind: 'TASK' as const,
        item: {
          id: taskSession.task.id,
          title: taskSession.task.title,
          code: taskSession.task.taskNumber,
          status: taskSession.task.status,
          startedAt: taskSession.startedAt.toISOString(),
          sessionId: taskSession.id,
        },
        freeSince: null,
        lockedFreeSec: locked.lockedFreeSec,
        dailyFreeSec: locked.dailyFreeSec,
        freeClockRunning: false,
      };
    }

    if (ticketSession?.ticket) {
      const locked = await this.freeFromTask.lockedFreeStatus(user.employeeId);
      return {
        active: true as const,
        kind: 'TICKET' as const,
        item: {
          id: ticketSession.ticket.id,
          title: ticketSession.ticket.title,
          code: ticketSession.ticket.ticketNumber,
          status: ticketSession.ticket.status,
          startedAt: ticketSession.startedAt.toISOString(),
          sessionId: ticketSession.id,
        },
        freeSince: null,
        lockedFreeSec: locked.lockedFreeSec,
        dailyFreeSec: locked.dailyFreeSec,
        freeClockRunning: false,
      };
    }

    // No active timer → ensure free-from-task clock exists (do not reset existing).
    const freeStatus = await this.freeFromTask.ensureFreeStatus(user.employeeId);
    return {
      active: false as const,
      kind: null,
      item: null,
      freeSince: freeStatus.freeSince,
      lockedFreeSec: null,
      dailyFreeSec: freeStatus.dailyFreeSec,
      freeClockRunning: Boolean(freeStatus.freeClockRunning),
    };
  }

  async create(dto: CreateTaskDto, user: AuthUser) {
    // Default: assign to creator when they have an employee profile (Admin + Emp).
    // Elevated roles can still pass a different assigneeId explicitly.
    const assigneeId = dto.assigneeId || user.employeeId || undefined;
    const status = assigneeId ? TaskStatus.ASSIGNED : TaskStatus.NEW;
    const location = await this.resolveTaskLocation(assigneeId, user.userId);
    const taskNumber = await this.nextTaskNumber(location);
    const task = await this.prisma.itTask.create({
      data: {
        taskNumber,
        title: dto.title,
        description: dto.description,
        projectId: dto.projectId,
        category: dto.category,
        departmentId: dto.departmentId,
        createdById: user.userId,
        priority: dto.priority,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        estimatedHours: dto.estimatedHours,
        status,
        statusHistory: {
          create: { fromStatus: null, toStatus: status, changedById: user.userId },
        },
        assignments: assigneeId
          ? {
              create: {
                employeeId: assigneeId,
                assignedById: user.userId,
                isPrimary: true,
              },
            }
          : undefined,
      },
      include: this.taskInclude,
    });

    if (assigneeId && assigneeId !== user.employeeId) {
      const emp = await this.prisma.employeeProfile.findUnique({
        where: { id: assigneeId },
      });
      if (emp) {
        await this.prisma.notification.create({
          data: {
            userId: emp.userId,
            type: NotificationType.TASK_ASSIGNED,
            title: 'New task assigned',
            body: task.title,
            meta: { taskId: task.id },
          },
        });
      }
    }

    return task;
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthUser) {
    const existing = await this.get(id, user);
    const updated = await this.prisma.itTask.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        ...(dto.projectId !== undefined
          ? { projectId: dto.projectId || null }
          : {}),
        category: dto.category,
        departmentId: dto.departmentId,
        priority: dto.priority,
        ...(dto.startDate !== undefined
          ? { startDate: dto.startDate ? new Date(dto.startDate) : null }
          : {}),
        ...(dto.dueDate !== undefined
          ? { dueDate: dto.dueDate ? new Date(dto.dueDate) : null }
          : {}),
        estimatedHours: dto.estimatedHours,
        completionPercentage: dto.completionPercentage,
      },
      include: this.taskInclude,
    });
    const projectIds = new Set<string>();
    if (existing.projectId) projectIds.add(existing.projectId);
    if (updated.projectId) projectIds.add(updated.projectId);
    await Promise.all([...projectIds].map((pid) => this.projects.syncProgress(pid)));
    return updated;
  }

  async assign(id: string, dto: AssignTaskDto, user: AuthUser) {
    const task = await this.get(id, user);
    await this.prisma.itTaskAssignment.deleteMany({ where: { taskId: id, isPrimary: true } });
    await this.prisma.itTaskAssignment.create({
      data: {
        taskId: id,
        employeeId: dto.employeeId,
        assignedById: user.userId,
        isPrimary: true,
      },
    });

    const nextStatus =
      task.status === TaskStatus.NEW || task.status === TaskStatus.TRIAGED
        ? TaskStatus.ASSIGNED
        : task.status;

    if (nextStatus !== task.status) {
      await this.changeStatus(id, { status: nextStatus }, user);
    }

    const emp = await this.prisma.employeeProfile.findUnique({ where: { id: dto.employeeId } });
    if (emp) {
      await this.prisma.notification.create({
        data: {
          userId: emp.userId,
          type: NotificationType.TASK_ASSIGNED,
          title: 'Task assigned to you',
          body: task.title,
          meta: { taskId: id },
        },
      });
    }

    return this.get(id, user);
  }

  async changeStatus(id: string, dto: StatusTaskDto, user: AuthUser) {
    const task = await this.get(id, user);
    await this.prisma.$transaction([
      this.prisma.itTask.update({
        where: { id },
        data: {
          status: dto.status,
          completionPercentage:
            dto.status === TaskStatus.COMPLETED ? 100 : task.completionPercentage,
        },
      }),
      this.prisma.itTaskStatusHistory.create({
        data: {
          taskId: id,
          fromStatus: task.status,
          toStatus: dto.status,
          changedById: user.userId,
          note: dto.note,
        },
      }),
    ]);
    await this.projects.syncProgress(task.projectId);
    return this.get(id, user);
  }

  async comment(id: string, dto: CommentTaskDto, user: AuthUser) {
    const task = await this.get(id, user);
    const text = dto.body.trim();
    const row = await this.prisma.itTaskComment.create({
      data: { taskId: id, authorId: user.userId, body: text },
      include: { author: { select: { id: true, fullName: true } } },
    });

    await this.markTaskChatRead(id, user);

    const recipientIds = new Set<string>();
    if (task.createdById && task.createdById !== user.userId) {
      recipientIds.add(task.createdById);
    }
    const assigneeUsers = await this.prisma.itTaskAssignment.findMany({
      where: { taskId: id },
      select: { employee: { select: { userId: true } } },
    });
    for (const a of assigneeUsers) {
      if (a.employee.userId !== user.userId) recipientIds.add(a.employee.userId);
    }
    recipientIds.delete(user.userId);

    if (recipientIds.size > 0) {
      const preview = text.length > 120 ? `${text.slice(0, 117)}…` : text;
      const label = task.taskNumber || task.title;
      await this.prisma.notification.createMany({
        data: [...recipientIds].map((userId) => ({
          userId,
          type: NotificationType.TASK_CHAT,
          title: `${row.author.fullName} · task chat (${label})`,
          body: preview,
          meta: { taskId: id, kind: 'TASK_CHAT' },
        })),
      });
    }

    return {
      id: row.id,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      authorId: row.authorId,
      authorName: row.author.fullName,
      mine: true,
    };
  }

  async listComments(id: string, user: AuthUser) {
    const task = await this.get(id, user);
    await this.markTaskChatRead(id, user);
    return {
      taskId: id,
      taskNumber: task.taskNumber,
      title: task.title,
      messages: (task.comments || []).map((c: any) => ({
        id: c.id,
        body: c.body,
        createdAt:
          typeof c.createdAt === 'string' ? c.createdAt : c.createdAt.toISOString(),
        authorId: c.authorId || c.author?.id,
        authorName: c.author?.fullName || 'User',
        mine: (c.authorId || c.author?.id) === user.userId,
      })),
    };
  }

  async markTaskChatRead(taskId: string, user: AuthUser) {
    await this.get(taskId, user);
    const now = new Date();
    await this.prisma.itTaskReadCursor.upsert({
      where: { taskId_readerId: { taskId, readerId: user.userId } },
      create: { taskId, readerId: user.userId, lastReadAt: now },
      update: { lastReadAt: now },
    });
    return { ok: true };
  }

  async taskChatUnread(user: AuthUser, taskIds?: string[]) {
    const ids =
      taskIds && taskIds.length
        ? taskIds
        : (
            await this.prisma.itTask.findMany({
              where: { deletedAt: null },
              select: { id: true },
              take: 300,
              orderBy: { updatedAt: 'desc' },
            })
          ).map((t) => t.id);

    const cursors = await this.prisma.itTaskReadCursor.findMany({
      where: { readerId: user.userId, taskId: { in: ids } },
      select: { taskId: true, lastReadAt: true },
    });
    const cursorMap = new Map(cursors.map((c) => [c.taskId, c.lastReadAt]));

    const byTaskId: Record<string, number> = {};
    let total = 0;
    for (const taskId of ids) {
      const since = cursorMap.get(taskId) || new Date(0);
      const count = await this.prisma.itTaskComment.count({
        where: {
          taskId,
          deletedAt: null,
          authorId: { not: user.userId },
          createdAt: { gt: since },
        },
      });
      if (count > 0) {
        byTaskId[taskId] = count;
        total += count;
      }
    }
    return { byTaskId, total };
  }

  async startTimer(id: string, user: AuthUser) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');
    await this.get(id, user);

    const [activeTask, activeTicket] = await Promise.all([
      this.prisma.itTaskWorkSession.findFirst({
        where: { employeeId: user.employeeId, isActive: true },
      }),
      this.prisma.guestTicketWorkSession.findFirst({
        where: { employeeId: user.employeeId, isActive: true },
      }),
    ]);
    if (activeTask || activeTicket) {
      throw new BadRequestException(
        'Overlapping timers are disabled. Stop the active timer first.',
      );
    }

    const session = await this.prisma.itTaskWorkSession.create({
      data: {
        taskId: id,
        employeeId: user.employeeId,
        startedAt: new Date(),
        isActive: true,
      },
    });

    await this.freeFromTask.lockFree(user.employeeId);

    const task = await this.prisma.itTask.findUnique({ where: { id } });
    if (task && task.status !== TaskStatus.IN_PROGRESS) {
      await this.changeStatus(id, { status: TaskStatus.IN_PROGRESS }, user);
    }

    return session;
  }

  async stopTimer(id: string, user: AuthUser, reason?: string) {
    if (!user.employeeId) throw new ForbiddenException('Employee profile required');
    const session = await this.prisma.itTaskWorkSession.findFirst({
      where: { taskId: id, employeeId: user.employeeId, isActive: true },
    });
    if (!session) throw new BadRequestException('No active timer for this task');

    const endedAt = new Date();
    const durationSec =
      session.durationSec +
      Math.max(0, Math.floor((endedAt.getTime() - session.startedAt.getTime()) / 1000));

    const updated = await this.prisma.itTaskWorkSession.update({
      where: { id: session.id },
      data: { endedAt, isActive: false, durationSec },
    });

    const total = await this.prisma.itTaskWorkSession.aggregate({
      where: { taskId: id },
      _sum: { durationSec: true },
    });
    await this.prisma.itTask.update({
      where: { id },
      data: { actualHours: Number(((total._sum.durationSec || 0) / 3600).toFixed(2)) },
    });

    if (String(reason || '').toUpperCase() === 'BREAK') {
      await this.freeFromTask.markBreak(user.employeeId);
    } else {
      await this.freeFromTask.markFree(user.employeeId);
    }

    return updated;
  }

  private assertCanView(
    task: { assignments: { employeeId: string }[]; createdById: string },
    user: AuthUser,
  ) {
    if (this.isElevated(user)) return;
    if (task.createdById === user.userId) return;
    if (user.employeeId && task.assignments.some((a) => a.employeeId === user.employeeId)) {
      return;
    }
    throw new ForbiddenException('Not allowed to view this task');
  }
}
