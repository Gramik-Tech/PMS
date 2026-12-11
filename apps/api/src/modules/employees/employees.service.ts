import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { EmployeeLocation, SystemRole, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

@Injectable()
export class EmployeesService {
  constructor(private prisma: PrismaService) {}

  async list(search?: string) {
    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        deletedAt: null,
        // Super Admin stays out of workforce lists; Admin users still show
        user: {
          roles: {
            none: {
              role: { key: SystemRole.SUPER_ADMIN },
            },
          },
        },
        ...(search
          ? {
              OR: [
                { employeeCode: { contains: search, mode: 'insensitive' } },
                { user: { fullName: { contains: search, mode: 'insensitive' } } },
                { user: { email: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            isActive: true,
            roles: { include: { role: { select: { key: true, name: true } } } },
          },
        },
        department: true,
        reportingManager: { include: { user: { select: { fullName: true } } } },
        devices: { where: { isRevoked: false } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const ids = employees.map((e) => e.id);
    if (!ids.length) return [];

    // Free/busy follows the active work timer only (task or support ticket).
    const [activeSessions, activeTicketSessions] = await Promise.all([
      this.prisma.itTaskWorkSession.findMany({
        where: {
          employeeId: { in: ids },
          isActive: true,
          task: { deletedAt: null },
        },
        include: {
          task: { select: { id: true, title: true, status: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.guestTicketWorkSession.findMany({
        where: { employeeId: { in: ids }, isActive: true },
        include: {
          ticket: { select: { id: true, title: true, ticketNumber: true, status: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    const runningByEmployee = new Map<
      string,
      { id: string; title: string; status: TaskStatus | string }
    >();
    for (const row of activeSessions) {
      if (!runningByEmployee.has(row.employeeId)) {
        runningByEmployee.set(row.employeeId, row.task);
      }
    }
    for (const row of activeTicketSessions) {
      if (!runningByEmployee.has(row.employeeId)) {
        runningByEmployee.set(row.employeeId, {
          id: row.ticket.id,
          title: `${row.ticket.ticketNumber}: ${row.ticket.title}`,
          status: row.ticket.status,
        });
      }
    }

    return employees.map((emp) => {
      const runningTask = runningByEmployee.get(emp.id) || null;
      return {
        ...emp,
        runningTask,
        freeFromTask: !runningTask,
      };
    });
  }

  async get(id: string) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id, deletedAt: null },
      include: {
        user: { select: { id: true, email: true, fullName: true, isActive: true } },
        department: true,
        reportingManager: { include: { user: { select: { fullName: true } } } },
        devices: true,
        projectMembers: { include: { project: true } },
      },
    });
    if (!emp) throw new NotFoundException('Employee not found');
    return emp;
  }

  async create(dto: CreateEmployeeDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) throw new BadRequestException('Email already in use');

    const roleKey = dto.role ?? SystemRole.EMPLOYEE;
    const role = await this.prisma.role.findUnique({ where: { key: roleKey } });
    if (!role) throw new BadRequestException('Role not seeded');

    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          fullName: dto.fullName,
          passwordHash,
          mustChangePassword: true,
          roles: { create: [{ roleId: role.id }] },
        },
      });

      return tx.employeeProfile.create({
        data: {
          userId: user.id,
          employeeCode: dto.employeeCode,
          departmentId: dto.departmentId,
          designation: dto.designation,
          location: dto.location ?? EmployeeLocation.NOIDA,
          reportingManagerId: dto.reportingManagerId,
          joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : undefined,
          workSchedule: (dto.workSchedule as object | undefined) ?? {
            timezone: 'Asia/Kolkata',
            days: {
              mon: { start: '09:00', end: '18:00' },
              tue: { start: '09:00', end: '18:00' },
              wed: { start: '09:00', end: '18:00' },
              thu: { start: '09:00', end: '18:00' },
              fri: { start: '09:00', end: '18:00' },
            },
          },
          status: dto.status,
        },
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          department: true,
        },
      });
    });
  }

  async update(id: string, dto: UpdateEmployeeDto) {
    await this.get(id);
    if (dto.fullName !== undefined || dto.isActive !== undefined) {
      const emp = await this.prisma.employeeProfile.findUniqueOrThrow({ where: { id } });
      await this.prisma.user.update({
        where: { id: emp.userId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    }

    return this.prisma.employeeProfile.update({
      where: { id },
      data: {
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
        ...(dto.designation !== undefined ? { designation: dto.designation } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.reportingManagerId !== undefined
          ? { reportingManagerId: dto.reportingManagerId }
          : {}),
        ...(dto.joiningDate !== undefined ? { joiningDate: new Date(dto.joiningDate) } : {}),
        ...(dto.workSchedule !== undefined
          ? { workSchedule: dto.workSchedule as object }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
      include: {
        user: { select: { id: true, email: true, fullName: true, isActive: true } },
        department: true,
      },
    });
  }
}
