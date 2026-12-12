import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { AuthUser } from '../../common/decorators/current-user.decorator';

type TaskProgressRow = {
  status: TaskStatus | string;
  completionPercentage?: number | null;
};

@Injectable()
export class ProjectsService {
  constructor(private prisma: PrismaService) {}

  private isAdminElevated(user: AuthUser) {
    return user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'TEAM_LEADER'].includes(r),
    );
  }

  private isProjectManager(user: AuthUser) {
    return user.roles.includes('PROJECT_MANAGER') && !this.isAdminElevated(user);
  }

  private projectScope(user: AuthUser) {
    // Admins + Project Managers (view-only) see every project.
    if (this.isAdminElevated(user) || this.isProjectManager(user)) return {};
    // Employee: only member projects
    if (user.employeeId) {
      return { members: { some: { employeeId: user.employeeId } } };
    }
    return { id: '__none__' };
  }

  private assertCanView(project: { managerId: string | null; members: { employeeId: string }[] }, user: AuthUser) {
    if (this.isAdminElevated(user) || this.isProjectManager(user)) return;
    const allowed = project.members.some((m) => m.employeeId === user.employeeId);
    if (!allowed) throw new ForbiddenException('Not assigned to this project');
  }

  /** Progress from tasks: COMPLETED=100%, else completionPercentage (0–100). */
  computeProgressFromTasks(tasks: TaskProgressRow[]) {
    if (!tasks.length) return 0;
    const sum = tasks.reduce((acc, t) => {
      if (t.status === TaskStatus.COMPLETED) return acc + 100;
      const pct = Number(t.completionPercentage ?? 0);
      return acc + Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
    }, 0);
    return Math.round(sum / tasks.length);
  }

  /** Recalculate and persist progress for one project (call after task status changes). */
  async syncProgress(projectId: string | null | undefined) {
    if (!projectId) return null;
    const tasks = await this.prisma.itTask.findMany({
      where: { projectId, deletedAt: null },
      select: { status: true, completionPercentage: true },
    });
    const progress = this.computeProgressFromTasks(tasks);
    return this.prisma.project.update({
      where: { id: projectId },
      data: { progress },
      select: { id: true, progress: true },
    });
  }

  async list(user: AuthUser) {
    const projects = await this.prisma.project.findMany({
      where: {
        deletedAt: null,
        ...this.projectScope(user),
      },
      include: {
        manager: { include: { user: { select: { fullName: true, email: true } } } },
        members: {
          include: { employee: { include: { user: { select: { fullName: true } } } } },
        },
        tasks: {
          where: { deletedAt: null },
          select: { status: true, completionPercentage: true },
        },
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const withProgress = projects.map((p) => {
      const progress = this.computeProgressFromTasks(p.tasks);
      const { tasks, ...rest } = p;
      const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      return {
        ...rest,
        progress,
        taskStats: {
          total: tasks.length,
          completed: completedTasks,
        },
      };
    });

    // Keep stored progress in sync (fire-and-forget).
    void Promise.all(
      withProgress
        .filter((p) => p.progress !== projects.find((x) => x.id === p.id)?.progress)
        .map((p) =>
          this.prisma.project.update({
            where: { id: p.id },
            data: { progress: p.progress },
          }),
        ),
    ).catch(() => undefined);

    return withProgress;
  }

  async get(id: string, user: AuthUser) {
    const project = await this.prisma.project.findFirst({
      where: { id, deletedAt: null },
      include: {
        manager: { include: { user: { select: { fullName: true, email: true } } } },
        members: {
          include: { employee: { include: { user: { select: { fullName: true } } } } },
        },
        tasks: { where: { deletedAt: null } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');
    this.assertCanView(project, user);
    const progress = this.computeProgressFromTasks(project.tasks);
    if (progress !== project.progress) {
      void this.prisma.project
        .update({ where: { id }, data: { progress } })
        .catch(() => undefined);
    }
    return { ...project, progress };
  }

  async create(dto: CreateProjectDto) {
    return this.prisma.project.create({
      data: {
        name: dto.name,
        description: dto.description,
        managerId: dto.managerId,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        priority: dto.priority,
        status: dto.status,
        members: dto.memberIds?.length
          ? {
              create: dto.memberIds.map((employeeId) => ({ employeeId })),
            }
          : undefined,
      },
      include: {
        manager: { include: { user: { select: { fullName: true } } } },
        members: true,
      },
    });
  }

  async update(id: string, dto: UpdateProjectDto, user: AuthUser) {
    if (this.isProjectManager(user)) {
      throw new ForbiddenException('Project managers have read-only access');
    }
    await this.get(id, user);
    if (dto.memberIds) {
      await this.prisma.projectMember.deleteMany({ where: { projectId: id } });
      if (dto.memberIds.length) {
        await this.prisma.projectMember.createMany({
          data: dto.memberIds.map((employeeId) => ({ projectId: id, employeeId })),
        });
      }
    }

    return this.prisma.project.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        ...(dto.managerId !== undefined ? { managerId: dto.managerId } : {}),
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        priority: dto.priority,
        status: dto.status,
        progress: dto.progress,
      },
      include: {
        manager: { include: { user: { select: { fullName: true } } } },
        members: {
          include: { employee: { include: { user: { select: { fullName: true } } } } },
        },
      },
    });
  }
}
