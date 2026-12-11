import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  AssignTaskDto,
  CommentTaskDto,
  CreateTaskDto,
  StatusTaskDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { NotificationType } from '@prisma/client';

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService) {}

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
      orderBy: { createdAt: 'desc' as const },
    },
    attachments: true,
    statusHistory: { orderBy: { createdAt: 'desc' as const }, take: 20 },
    workSessions: { orderBy: { startedAt: 'desc' as const }, take: 20 },
  };

  async list(user: AuthUser, query: {
    status?: TaskStatus;
    projectId?: string;
    search?: string;
    assigneeId?: string;
  }) {
    const isEmployeeOnly =
      user.roles.includes('EMPLOYEE') &&
      !user.roles.some((r) =>
        ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'].includes(r),
      );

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

  async get(id: string, user: AuthUser) {
    const task = await this.prisma.itTask.findFirst({
      where: { id, deletedAt: null },
      include: this.taskInclude,
    });
    if (!task) throw new NotFoundException('Task not found');
    this.assertCanView(task, user);
    return task;
  }

  async create(dto: CreateTaskDto, user: AuthUser) {
    const elevated = user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'].includes(r),
    );
    // Employees create tasks for themselves unless an elevated role assigns someone else.
    const assigneeId = dto.assigneeId || (!elevated ? user.employeeId || undefined : undefined);
    const status = assigneeId ? TaskStatus.ASSIGNED : TaskStatus.NEW;
    const task = await this.prisma.itTask.create({
      data: {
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
    await this.get(id, user);
    return this.prisma.itTask.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        projectId: dto.projectId,
        category: dto.category,
        departmentId: dto.departmentId,
        priority: dto.priority,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        estimatedHours: dto.estimatedHours,
        completionPercentage: dto.completionPercentage,
      },
      include: this.taskInclude,
    });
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
    return this.get(id, user);
  }

  async comment(id: string, dto: CommentTaskDto, user: AuthUser) {
    await this.get(id, user);
    return this.prisma.itTaskComment.create({
      data: { taskId: id, authorId: user.userId, body: dto.body },
      include: { author: { select: { id: true, fullName: true } } },
    });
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

    const task = await this.prisma.itTask.findUnique({ where: { id } });
    if (task && task.status !== TaskStatus.IN_PROGRESS) {
      await this.changeStatus(id, { status: TaskStatus.IN_PROGRESS }, user);
    }

    return session;
  }

  async stopTimer(id: string, user: AuthUser) {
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

    return updated;
  }

  private assertCanView(
    task: { assignments: { employeeId: string }[]; createdById: string },
    user: AuthUser,
  ) {
    const elevated = user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'].includes(r),
    );
    if (elevated) return;
    if (task.createdById === user.userId) return;
    if (user.employeeId && task.assignments.some((a) => a.employeeId === user.employeeId)) {
      return;
    }
    throw new ForbiddenException('Not allowed to view this task');
  }
}
