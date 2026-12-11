import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CheckInStatus,
  KpiAssignmentStatus,
  KpiDirection,
  KpiSource,
  Prisma,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  AnswerCheckInDto,
  AskCheckInDto,
  CreateAssignmentDto,
  CreateKpiDto,
  ProgressDto,
  ReviewDto,
  SkipCheckInDto,
  UpdateAssignmentDto,
  UpdateKpiDto,
} from './dto/kpi.dto';

const ELEVATED = ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'];
const CHECKIN_INTERVAL_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class KpisService {
  constructor(private prisma: PrismaService) {}

  private isManager(user: AuthUser) {
    return (
      user.permissions.includes('kpi.write') ||
      user.permissions.includes('kpi.review') ||
      user.roles.some((role) => ELEVATED.includes(role))
    );
  }

  private canManage(user: AuthUser) {
    return user.permissions.includes('kpi.write');
  }

  private canReview(user: AuthUser) {
    return user.permissions.includes('kpi.review') || user.permissions.includes('kpi.write');
  }

  private requireEmployee(user: AuthUser) {
    if (!user.employeeId) throw new BadRequestException('Employee profile required');
    return user.employeeId;
  }

  private monthBounds(base = new Date()) {
    const start = new Date(base.getFullYear(), base.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  private scoreFor(direction: KpiDirection, current: number, target: number) {
    if (!Number.isFinite(current) || !Number.isFinite(target)) return 0;
    if (target === 0) return current === 0 ? 100 : 0;
    if (direction === KpiDirection.LOWER_BETTER) {
      if (current <= target) return 100;
      if (current === 0) return 100;
      return Math.max(0, Math.min(100, (target / current) * 100));
    }
    return Math.max(0, Math.min(100, (current / target) * 100));
  }

  private slugCode(name: string) {
    const base = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    return `${base || 'KPI'}-${Date.now().toString(36).toUpperCase()}`;
  }

  private assignmentInclude = {
    kpi: true,
    employee: {
      include: {
        user: { select: { fullName: true, email: true } },
        department: { select: { name: true } },
      },
    },
    progress: { orderBy: { recordedAt: 'desc' as const }, take: 8 },
  } satisfies Prisma.KpiAssignmentInclude;

  private checkInInclude = {
    employee: { include: { user: { select: { fullName: true, email: true } } } },
    project: { select: { id: true, name: true } },
    task: { select: { id: true, title: true, status: true } },
    assignment: { include: { kpi: { select: { id: true, name: true, unit: true } } } },
  } satisfies Prisma.WorkCheckInInclude;

  private async computeSourceValue(
    source: KpiSource,
    employeeId: string,
    periodStart: Date,
    periodEnd: Date,
  ) {
    if (source === KpiSource.MANUAL) return null;

    if (source === KpiSource.TASK_COMPLETION || source === KpiSource.ON_TIME_DELIVERY) {
      const tasks = await this.prisma.itTask.findMany({
        where: {
          deletedAt: null,
          assignments: { some: { employeeId } },
          OR: [
            { createdAt: { gte: periodStart, lte: periodEnd } },
            { dueDate: { gte: periodStart, lte: periodEnd } },
            { updatedAt: { gte: periodStart, lte: periodEnd } },
          ],
        },
        select: { status: true, dueDate: true, updatedAt: true },
      });

      if (source === KpiSource.TASK_COMPLETION) {
        if (!tasks.length) return 0;
        const completed = tasks.filter((task) => task.status === TaskStatus.COMPLETED).length;
        return Math.round((completed / tasks.length) * 1000) / 10;
      }

      const completed = tasks.filter((task) => task.status === TaskStatus.COMPLETED);
      const withDue = completed.filter((task) => task.dueDate);
      if (!withDue.length) return completed.length ? 100 : 0;
      const onTime = withDue.filter(
        (task) => task.dueDate && task.updatedAt.getTime() <= task.dueDate.getTime() + 24 * 60 * 60 * 1000,
      ).length;
      return Math.round((onTime / withDue.length) * 1000) / 10;
    }

    if (source === KpiSource.ACTIVE_HOURS) {
      const sessions = await this.prisma.itTaskWorkSession.findMany({
        where: {
          employeeId,
          startedAt: { gte: periodStart, lte: periodEnd },
        },
        select: { durationSec: true, startedAt: true, endedAt: true, isActive: true },
      });
      const seconds = sessions.reduce((sum, session) => {
        if (session.durationSec) return sum + session.durationSec;
        if (session.isActive) return sum + Math.max(0, (Date.now() - session.startedAt.getTime()) / 1000);
        return sum;
      }, 0);
      if (seconds > 0) return Math.round((seconds / 3600) * 10) / 10;

      const summaries = await this.prisma.monitoringDailySummary.findMany({
        where: {
          employeeId,
          summaryDate: { gte: periodStart, lte: periodEnd },
        },
        select: { activeSeconds: true },
      });
      const active = summaries.reduce((sum, row) => sum + row.activeSeconds, 0);
      return Math.round((active / 3600) * 10) / 10;
    }

    if (source === KpiSource.CHECKIN_RESPONSE) {
      const checkIns = await this.prisma.workCheckIn.findMany({
        where: { employeeId, askedAt: { gte: periodStart, lte: periodEnd } },
        select: { status: true },
      });
      if (!checkIns.length) return 0;
      const answered = checkIns.filter((row) => row.status === CheckInStatus.ANSWERED).length;
      return Math.round((answered / checkIns.length) * 1000) / 10;
    }

    return null;
  }

  private async refreshAssignment(id: string) {
    const assignment = await this.prisma.kpiAssignment.findUnique({
      where: { id },
      include: { kpi: true },
    });
    if (!assignment) return null;

    let currentValue = assignment.currentValue;
    if (assignment.kpi.source !== KpiSource.MANUAL && assignment.status === KpiAssignmentStatus.ACTIVE) {
      const computed = await this.computeSourceValue(
        assignment.kpi.source,
        assignment.employeeId,
        assignment.periodStart,
        assignment.periodEnd,
      );
      if (computed !== null) currentValue = computed;
    }

    const score = this.scoreFor(assignment.kpi.direction, currentValue, assignment.targetValue);
    if (currentValue === assignment.currentValue && score === assignment.score) return assignment;

    return this.prisma.kpiAssignment.update({
      where: { id },
      data: { currentValue, score },
    });
  }

  private async refreshMany(ids: string[]) {
    for (const id of ids) {
      await this.refreshAssignment(id);
    }
  }

  async listDefinitions(user: AuthUser) {
    if (!user.permissions.includes('kpi.read')) throw new ForbiddenException();
    return this.prisma.kpiDefinition.findMany({
      where: { deletedAt: null },
      include: { _count: { select: { assignments: true } } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async createDefinition(dto: CreateKpiDto, user: AuthUser) {
    if (!this.canManage(user)) throw new ForbiddenException();
    const code = (dto.code || this.slugCode(dto.name)).trim().toUpperCase();
    const existing = await this.prisma.kpiDefinition.findUnique({ where: { code } });
    if (existing) throw new BadRequestException('KPI code already exists');

    return this.prisma.kpiDefinition.create({
      data: {
        code,
        name: dto.name.trim(),
        description: dto.description,
        category: dto.category,
        unit: dto.unit,
        direction: dto.direction,
        frequency: dto.frequency,
        source: dto.source,
        defaultTarget: dto.defaultTarget ?? 100,
        weight: dto.weight ?? 1,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateDefinition(id: string, dto: UpdateKpiDto, user: AuthUser) {
    if (!this.canManage(user)) throw new ForbiddenException();
    const kpi = await this.prisma.kpiDefinition.findFirst({ where: { id, deletedAt: null } });
    if (!kpi) throw new NotFoundException('KPI not found');
    return this.prisma.kpiDefinition.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.direction !== undefined ? { direction: dto.direction } : {}),
        ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
        ...(dto.source !== undefined ? { source: dto.source } : {}),
        ...(dto.defaultTarget !== undefined ? { defaultTarget: dto.defaultTarget } : {}),
        ...(dto.weight !== undefined ? { weight: dto.weight } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async archiveDefinition(id: string, user: AuthUser) {
    if (!this.canManage(user)) throw new ForbiddenException();
    const kpi = await this.prisma.kpiDefinition.findFirst({ where: { id, deletedAt: null } });
    if (!kpi) throw new NotFoundException('KPI not found');
    return this.prisma.kpiDefinition.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  async people(user: AuthUser) {
    if (!this.canManage(user) && !this.canReview(user)) throw new ForbiddenException();
    return this.prisma.employeeProfile.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        user: { select: { fullName: true, email: true } },
        department: { select: { name: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });
  }

  async listAssignments(user: AuthUser, employeeId?: string, status?: KpiAssignmentStatus) {
    const manager = this.isManager(user);
    const scopeEmployeeId = manager ? employeeId : this.requireEmployee(user);

    const rows = await this.prisma.kpiAssignment.findMany({
      where: {
        ...(scopeEmployeeId ? { employeeId: scopeEmployeeId } : {}),
        ...(status ? { status } : {}),
        kpi: { deletedAt: null },
        ...(!manager ? { employeeId: this.requireEmployee(user) } : {}),
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    await this.refreshMany(rows.map((row) => row.id));

    return this.prisma.kpiAssignment.findMany({
      where: { id: { in: rows.map((row) => row.id) } },
      include: this.assignmentInclude,
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async createAssignment(dto: CreateAssignmentDto, user: AuthUser) {
    if (!this.canManage(user)) throw new ForbiddenException();
    const kpi = await this.prisma.kpiDefinition.findFirst({
      where: { id: dto.kpiId, deletedAt: null, isActive: true },
    });
    if (!kpi) throw new NotFoundException('KPI not found');
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { id: dto.employeeId, deletedAt: null },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    const bounds = this.monthBounds();
    const periodStart = dto.periodStart ? new Date(dto.periodStart) : bounds.start;
    const periodEnd = dto.periodEnd ? new Date(dto.periodEnd) : bounds.end;
    if (periodEnd < periodStart) throw new BadRequestException('Period end must be after start');

    const overlap = await this.prisma.kpiAssignment.findFirst({
      where: {
        kpiId: dto.kpiId,
        employeeId: dto.employeeId,
        status: KpiAssignmentStatus.ACTIVE,
        periodStart: { lte: periodEnd },
        periodEnd: { gte: periodStart },
      },
    });
    if (overlap) throw new BadRequestException('This KPI is already assigned for that period');

    const currentValue = dto.currentValue ?? 0;
    const targetValue = dto.targetValue ?? kpi.defaultTarget;
    const created = await this.prisma.kpiAssignment.create({
      data: {
        kpiId: dto.kpiId,
        employeeId: dto.employeeId,
        targetValue,
        weight: dto.weight ?? kpi.weight,
        currentValue,
        score: this.scoreFor(kpi.direction, currentValue, targetValue),
        periodStart,
        periodEnd,
      },
    });
    await this.refreshAssignment(created.id);
    return this.prisma.kpiAssignment.findUniqueOrThrow({
      where: { id: created.id },
      include: this.assignmentInclude,
    });
  }

  private async getAssignmentForUser(id: string, user: AuthUser) {
    const assignment = await this.prisma.kpiAssignment.findUnique({
      where: { id },
      include: { kpi: true },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (!this.isManager(user) && assignment.employeeId !== user.employeeId) {
      throw new ForbiddenException('Not your KPI');
    }
    return assignment;
  }

  async updateAssignment(id: string, dto: UpdateAssignmentDto, user: AuthUser) {
    const assignment = await this.getAssignmentForUser(id, user);
    const manager = this.canManage(user);
    if (!manager && assignment.kpi.source !== KpiSource.MANUAL) {
      throw new ForbiddenException('Only managers can edit this KPI');
    }
    if (!manager && dto.currentValue === undefined) {
      throw new ForbiddenException('Employees can only update progress');
    }

    const targetValue = manager && dto.targetValue !== undefined ? dto.targetValue : assignment.targetValue;
    const currentValue =
      dto.currentValue !== undefined && (manager || assignment.kpi.source === KpiSource.MANUAL)
        ? dto.currentValue
        : assignment.currentValue;

    await this.prisma.kpiAssignment.update({
      where: { id },
      data: {
        targetValue,
        currentValue,
        score: this.scoreFor(assignment.kpi.direction, currentValue, targetValue),
        ...(manager && dto.weight !== undefined ? { weight: dto.weight } : {}),
        ...(manager && dto.periodStart ? { periodStart: new Date(dto.periodStart) } : {}),
        ...(manager && dto.periodEnd ? { periodEnd: new Date(dto.periodEnd) } : {}),
        ...(manager && dto.status ? { status: dto.status } : {}),
      },
    });

    if (dto.currentValue !== undefined) {
      await this.prisma.kpiProgressEntry.create({
        data: {
          assignmentId: id,
          value: dto.currentValue,
          note: 'Progress updated',
          recordedById: user.userId,
        },
      });
    }

    await this.refreshAssignment(id);
    return this.prisma.kpiAssignment.findUniqueOrThrow({
      where: { id },
      include: this.assignmentInclude,
    });
  }

  async addProgress(id: string, dto: ProgressDto, user: AuthUser) {
    const assignment = await this.getAssignmentForUser(id, user);
    if (assignment.status === KpiAssignmentStatus.CLOSED) {
      throw new BadRequestException('This KPI period is closed');
    }
    if (assignment.kpi.source !== KpiSource.MANUAL && !this.canManage(user)) {
      throw new BadRequestException('This KPI updates automatically');
    }
    if (!this.canManage(user) && assignment.employeeId !== user.employeeId) {
      throw new ForbiddenException();
    }

    await this.prisma.kpiProgressEntry.create({
      data: {
        assignmentId: id,
        value: dto.value,
        note: dto.note,
        recordedById: user.userId,
      },
    });
    await this.prisma.kpiAssignment.update({
      where: { id },
      data: {
        currentValue: dto.value,
        score: this.scoreFor(assignment.kpi.direction, dto.value, assignment.targetValue),
      },
    });
    return this.prisma.kpiAssignment.findUniqueOrThrow({
      where: { id },
      include: this.assignmentInclude,
    });
  }

  async reviewAssignment(id: string, dto: ReviewDto, user: AuthUser) {
    if (!this.canReview(user)) throw new ForbiddenException();
    const assignment = await this.prisma.kpiAssignment.findUnique({
      where: { id },
      include: { kpi: true },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    const currentValue = dto.currentValue ?? assignment.currentValue;
    if (dto.currentValue !== undefined) {
      await this.prisma.kpiProgressEntry.create({
        data: {
          assignmentId: id,
          value: dto.currentValue,
          note: dto.reviewNote || 'Manager review',
          recordedById: user.userId,
        },
      });
    }

    await this.prisma.kpiAssignment.update({
      where: { id },
      data: {
        currentValue,
        score: this.scoreFor(assignment.kpi.direction, currentValue, assignment.targetValue),
        reviewNote: dto.reviewNote ?? assignment.reviewNote,
        reviewedAt: new Date(),
        reviewedById: user.userId,
        ...(dto.close ? { status: KpiAssignmentStatus.CLOSED } : {}),
      },
    });

    return this.prisma.kpiAssignment.findUniqueOrThrow({
      where: { id },
      include: this.assignmentInclude,
    });
  }

  async summary(user: AuthUser) {
    const manager = this.isManager(user);
    const assignments = await this.listAssignments(user, manager ? undefined : user.employeeId || undefined);
    const active = assignments.filter((row) => row.status === KpiAssignmentStatus.ACTIVE);

    const byEmployee = new Map<
      string,
      { employeeId: string; name: string; code: string; weight: number; weighted: number; count: number }
    >();
    for (const row of active) {
      const current = byEmployee.get(row.employeeId) || {
        employeeId: row.employeeId,
        name: row.employee.user.fullName,
        code: row.employee.employeeCode,
        weight: 0,
        weighted: 0,
        count: 0,
      };
      current.weight += row.weight;
      current.weighted += row.score * row.weight;
      current.count += 1;
      byEmployee.set(row.employeeId, current);
    }

    const people = [...byEmployee.values()]
      .map((row) => ({
        employeeId: row.employeeId,
        name: row.name,
        code: row.code,
        kpiCount: row.count,
        score: row.weight ? Math.round((row.weighted / row.weight) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.score - a.score);

    const teamScore = people.length
      ? Math.round((people.reduce((sum, row) => sum + row.score, 0) / people.length) * 10) / 10
      : 0;

    const checkInWhere: Prisma.WorkCheckInWhereInput = manager
      ? {}
      : { employeeId: user.employeeId || '__none__' };

    const [pendingCheckIns, answeredToday, recentCheckIns, definitions] = await Promise.all([
      this.prisma.workCheckIn.count({ where: { ...checkInWhere, status: CheckInStatus.PENDING } }),
      this.prisma.workCheckIn.count({
        where: {
          ...checkInWhere,
          status: CheckInStatus.ANSWERED,
          answeredAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
      this.prisma.workCheckIn.findMany({
        where: checkInWhere,
        include: this.checkInInclude,
        orderBy: { askedAt: 'desc' },
        take: 8,
      }),
      this.prisma.kpiDefinition.count({ where: { deletedAt: null, isActive: true } }),
    ]);

    const onTrack = active.filter((row) => row.score >= 80).length;
    const atRisk = active.filter((row) => row.score < 80).length;

    return {
      definitions,
      assignments: active.length,
      teamScore,
      onTrack,
      atRisk,
      pendingCheckIns,
      answeredToday,
      people,
      recentCheckIns,
      myScore: user.employeeId
        ? people.find((row) => row.employeeId === user.employeeId)?.score ?? 0
        : 0,
    };
  }

  async listCheckIns(user: AuthUser, employeeId?: string, status?: CheckInStatus) {
    const manager = this.isManager(user);
    return this.prisma.workCheckIn.findMany({
      where: {
        ...(manager
          ? employeeId
            ? { employeeId }
            : {}
          : { employeeId: this.requireEmployee(user) }),
        ...(status ? { status } : {}),
      },
      include: this.checkInInclude,
      orderBy: { askedAt: 'desc' },
      take: 100,
    });
  }

  async checkInContext(user: AuthUser) {
    const employeeId = this.requireEmployee(user);
    const [projects, tasks, assignments, activeSession] = await Promise.all([
      this.prisma.project.findMany({
        where: {
          deletedAt: null,
          members: { some: { employeeId } },
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.itTask.findMany({
        where: {
          deletedAt: null,
          assignments: { some: { employeeId } },
          status: { not: TaskStatus.COMPLETED },
        },
        select: { id: true, title: true, projectId: true, status: true },
        orderBy: { updatedAt: 'desc' },
        take: 40,
      }),
      this.prisma.kpiAssignment.findMany({
        where: { employeeId, status: KpiAssignmentStatus.ACTIVE, kpi: { deletedAt: null } },
        include: { kpi: { select: { id: true, name: true, unit: true, source: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.itTaskWorkSession.findFirst({
        where: { employeeId, isActive: true },
        include: { task: { select: { id: true, title: true, projectId: true } } },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    return {
      projects,
      tasks,
      assignments,
      suggestion: activeSession
        ? {
            taskId: activeSession.task.id,
            projectId: activeSession.task.projectId,
            currentWork: `Working on ${activeSession.task.title}`,
          }
        : null,
    };
  }

  async prompt(user: AuthUser) {
    if (!user.employeeId) return { due: false, checkIn: null, context: null };
    const employeeId = user.employeeId;
    const employeeOnly = !user.roles.some((role) => ELEVATED.includes(role));

    let pending = await this.prisma.workCheckIn.findFirst({
      where: { employeeId, status: CheckInStatus.PENDING },
      include: this.checkInInclude,
      orderBy: { askedAt: 'desc' },
    });

    if (!pending && employeeOnly) {
      const latest = await this.prisma.workCheckIn.findFirst({
        where: { employeeId, status: { in: [CheckInStatus.ANSWERED, CheckInStatus.SKIPPED] } },
        orderBy: { answeredAt: 'desc' },
      });
      const lastAt = latest?.answeredAt?.getTime() ?? 0;
      if (!latest || Date.now() - lastAt >= CHECKIN_INTERVAL_MS) {
        pending = await this.prisma.workCheckIn.create({
          data: {
            employeeId,
            question: 'What are you doing?',
            status: CheckInStatus.PENDING,
          },
          include: this.checkInInclude,
        });
      }
    }

    if (!pending) return { due: false, checkIn: null, context: null };
    return {
      due: true,
      checkIn: pending,
      context: await this.checkInContext(user),
    };
  }

  async ask(dto: AskCheckInDto, user: AuthUser) {
    if (!this.canManage(user) && !this.canReview(user)) throw new ForbiddenException();
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { id: dto.employeeId, deletedAt: null },
    });
    if (!employee) throw new NotFoundException('Employee not found');

    const existing = await this.prisma.workCheckIn.findFirst({
      where: { employeeId: dto.employeeId, status: CheckInStatus.PENDING },
    });
    if (existing) {
      return this.prisma.workCheckIn.findUniqueOrThrow({
        where: { id: existing.id },
        include: this.checkInInclude,
      });
    }

    const created = await this.prisma.workCheckIn.create({
      data: {
        employeeId: dto.employeeId,
        requestedById: user.userId,
        question: dto.question?.trim() || 'What are you doing?',
        status: CheckInStatus.PENDING,
      },
      include: this.checkInInclude,
    });

    await this.prisma.notification.create({
      data: {
        userId: employee.userId,
        type: 'SYSTEM',
        title: 'What are you doing?',
        body: created.question,
        meta: { checkInId: created.id },
      },
    });

    return created;
  }

  async answer(id: string, dto: AnswerCheckInDto, user: AuthUser) {
    const checkIn = await this.prisma.workCheckIn.findUnique({ where: { id } });
    if (!checkIn) throw new NotFoundException('Check-in not found');
    if (checkIn.employeeId !== user.employeeId) throw new ForbiddenException('Not your check-in');
    if (checkIn.status !== CheckInStatus.PENDING) {
      throw new BadRequestException('This check-in is already closed');
    }

    if (dto.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: dto.projectId, deletedAt: null },
      });
      if (!project) throw new BadRequestException('Project not found');
    }
    if (dto.taskId) {
      const task = await this.prisma.itTask.findFirst({
        where: {
          id: dto.taskId,
          deletedAt: null,
          assignments: { some: { employeeId: checkIn.employeeId } },
        },
      });
      if (!task) throw new BadRequestException('Task not found');
    }
    if (dto.assignmentId) {
      const assignment = await this.prisma.kpiAssignment.findFirst({
        where: { id: dto.assignmentId, employeeId: checkIn.employeeId },
        include: { kpi: true },
      });
      if (!assignment) throw new BadRequestException('KPI assignment not found');
      if (dto.progressValue !== undefined && assignment.kpi.source === KpiSource.MANUAL) {
        await this.addProgress(
          assignment.id,
          { value: dto.progressValue, note: `Check-in: ${dto.currentWork}` },
          user,
        );
      }
    }

    return this.prisma.workCheckIn.update({
      where: { id },
      data: {
        status: CheckInStatus.ANSWERED,
        currentWork: dto.currentWork.trim(),
        projectId: dto.projectId || null,
        taskId: dto.taskId || null,
        assignmentId: dto.assignmentId || null,
        progressValue: dto.progressValue,
        blocker: dto.blocker?.trim() || null,
        answeredAt: new Date(),
      },
      include: this.checkInInclude,
    });
  }

  async skip(id: string, dto: SkipCheckInDto, user: AuthUser) {
    const checkIn = await this.prisma.workCheckIn.findUnique({ where: { id } });
    if (!checkIn) throw new NotFoundException('Check-in not found');
    if (checkIn.employeeId !== user.employeeId) throw new ForbiddenException('Not your check-in');
    if (checkIn.status !== CheckInStatus.PENDING) {
      throw new BadRequestException('This check-in is already closed');
    }
    return this.prisma.workCheckIn.update({
      where: { id },
      data: {
        status: CheckInStatus.SKIPPED,
        currentWork: dto.reason?.trim() || null,
        answeredAt: new Date(),
      },
      include: this.checkInInclude,
    });
  }
}
