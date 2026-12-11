import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class ProjectsService {
  constructor(private prisma: PrismaService) {}

  private isElevated(user: AuthUser) {
    return user.roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER', 'PROJECT_MANAGER', 'TEAM_LEADER'].includes(r),
    );
  }

  list(user: AuthUser) {
    const employeeOnly = !this.isElevated(user);
    return this.prisma.project.findMany({
      where: {
        deletedAt: null,
        ...(employeeOnly && user.employeeId
          ? { members: { some: { employeeId: user.employeeId } } }
          : employeeOnly
            ? { id: '__none__' }
            : {}),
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
    if (!this.isElevated(user)) {
      const allowed = project.members.some((m) => m.employeeId === user.employeeId);
      if (!allowed) throw new ForbiddenException('Not assigned to this project');
    }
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
