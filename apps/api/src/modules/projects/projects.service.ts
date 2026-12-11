import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { AuthUser } from '../../common/decorators/current-user.decorator';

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
    if (this.isAdminElevated(user)) return {};
    if (this.isProjectManager(user)) {
      if (!user.employeeId) return { id: '__none__' };
      return { managerId: user.employeeId };
    }
    // Employee: only member projects
    if (user.employeeId) {
      return { members: { some: { employeeId: user.employeeId } } };
    }
    return { id: '__none__' };
  }

  private assertCanView(project: { managerId: string | null; members: { employeeId: string }[] }, user: AuthUser) {
    if (this.isAdminElevated(user)) return;
    if (this.isProjectManager(user)) {
      if (project.managerId !== user.employeeId) {
        throw new ForbiddenException('Not the manager of this project');
      }
      return;
    }
    const allowed = project.members.some((m) => m.employeeId === user.employeeId);
    if (!allowed) throw new ForbiddenException('Not assigned to this project');
  }

  list(user: AuthUser) {
    return this.prisma.project.findMany({
      where: {
        deletedAt: null,
        ...this.projectScope(user),
      },
      include: {
        manager: { include: { user: { select: { fullName: true, email: true } } } },
        members: {
          include: { employee: { include: { user: { select: { fullName: true } } } } },
        },
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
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
    return project;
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
