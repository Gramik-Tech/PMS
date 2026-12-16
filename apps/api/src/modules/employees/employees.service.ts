import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  EmployeeDayLeaveType,
  EmployeeLocation,
  SystemRole,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  adminDepartmentEmployeeWhere,
  isDepartmentScopedAdmin,
} from '../../common/admin-department-scope.util';
import { formatIstDate } from '../kpis/kpi-dashboard.util';
import { MailService } from '../mail/mail.service';
import { FreeFromTaskService } from '../notifications/free-from-task.service';
import {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  UpsertDayLeaveDto,
} from './dto/employee.dto';

function toLeaveDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function leaveDateToStr(value: Date): string {
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, '0');
  const d = String(value.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DEFAULT_DEPARTMENTS = ['Finance', 'IT', 'Marketing'] as const;

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger(EmployeesService.name);

  constructor(
    private prisma: PrismaService,
    private freeFromTask: FreeFromTaskService,
    private mail: MailService,
  ) {}

  async listDepartments(user?: AuthUser) {
    await Promise.all(
      DEFAULT_DEPARTMENTS.map((name) =>
        this.prisma.department.upsert({
          where: { name },
          create: { name },
          update: { deletedAt: null },
        }),
      ),
    );

    if (user && isDepartmentScopedAdmin(user)) {
      if (!user.departmentId) return [];
      const row = await this.prisma.department.findFirst({
        where: { id: user.departmentId, deletedAt: null },
        select: { id: true, name: true },
      });
      return row ? [row] : [];
    }

    const preferred: string[] = [...DEFAULT_DEPARTMENTS];
    const rows = await this.prisma.department.findMany({
      where: { deletedAt: null, name: { in: preferred } },
      select: { id: true, name: true },
    });
    rows.sort((a, b) => preferred.indexOf(a.name) - preferred.indexOf(b.name));
    return rows;
  }

  private assertAdminCanAccessEmployee(
    user: AuthUser,
    emp: { departmentId: string | null },
  ) {
    if (!isDepartmentScopedAdmin(user)) return;
    if (!user.departmentId || emp.departmentId !== user.departmentId) {
      throw new ForbiddenException('Employee is outside your department');
    }
  }

  async list(user: AuthUser, search?: string) {
    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        deletedAt: null,
        ...adminDepartmentEmployeeWhere(user),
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

  async get(id: string, actor?: AuthUser) {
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
    if (actor) this.assertAdminCanAccessEmployee(actor, emp);
    return emp;
  }

  async create(dto: CreateEmployeeDto, actor?: AuthUser) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) throw new BadRequestException('Email already in use');

    const roleKey = dto.role ?? SystemRole.EMPLOYEE;
    const role = await this.prisma.role.findUnique({ where: { key: roleKey } });
    if (!role) throw new BadRequestException('Role not seeded');

    let departmentId = dto.departmentId;
    if (actor && isDepartmentScopedAdmin(actor)) {
      if (!actor.departmentId) {
        throw new BadRequestException('Your admin account has no department assigned');
      }
      departmentId = actor.departmentId;
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const email = dto.email.toLowerCase();

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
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
          departmentId,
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

    const mailResult = await this.mail.sendAccountCredentialsEmail({
      to: email,
      fullName: dto.fullName,
      password: dto.password,
      loginUrl: 'https://ticket.gramik.in',
    });
    if (!mailResult.delivered) {
      this.logger.warn(
        `Account created for ${email} but login email was not delivered: ${mailResult.error || 'unknown'}`,
      );
    }

    return created;
  }

  async update(id: string, dto: UpdateEmployeeDto, actor?: AuthUser) {
    const existing = await this.get(id, actor);
    if (
      actor &&
      isDepartmentScopedAdmin(actor) &&
      dto.departmentId !== undefined &&
      dto.departmentId !== existing.departmentId
    ) {
      throw new ForbiddenException('Cannot move employees to another department');
    }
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

  async listDayLeaves(date?: string) {
    const dateStr =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : formatIstDate(new Date());
    const leaveDate = toLeaveDate(dateStr);
    const rows = await this.prisma.employeeDayLeave.findMany({
      where: { leaveDate },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            user: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      date: dateStr,
      items: rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employee.user.fullName,
        employeeCode: r.employee.employeeCode,
        date: leaveDateToStr(r.leaveDate),
        leaveType: r.leaveType,
        reason: r.reason,
        createdById: r.createdById,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async upsertDayLeave(
    employeeId: string,
    dto: UpsertDayLeaveDto,
    createdById: string,
    actor?: AuthUser,
  ) {
    await this.get(employeeId, actor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.date)) {
      throw new BadRequestException('date must be YYYY-MM-DD');
    }
    const leaveDate = toLeaveDate(dto.date);
    const leaveType = dto.leaveType || EmployeeDayLeaveType.FULL_DAY;
    const row = await this.prisma.employeeDayLeave.upsert({
      where: {
        employeeId_leaveDate: { employeeId, leaveDate },
      },
      create: {
        employeeId,
        leaveDate,
        leaveType,
        reason: dto.reason?.trim() || null,
        createdById,
      },
      update: {
        leaveType,
        reason: dto.reason?.trim() || null,
      },
    });
    // Leave employees must not get free-from-task auto notifications.
    if (dto.date === formatIstDate(new Date())) {
      await this.freeFromTask.clearFree(employeeId);
    }
    return {
      id: row.id,
      employeeId: row.employeeId,
      date: leaveDateToStr(row.leaveDate),
      leaveType: row.leaveType,
      reason: row.reason,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async removeDayLeave(employeeId: string, date?: string, actor?: AuthUser) {
    await this.get(employeeId, actor);
    const dateStr =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : formatIstDate(new Date());
    const leaveDate = toLeaveDate(dateStr);
    const existing = await this.prisma.employeeDayLeave.findUnique({
      where: { employeeId_leaveDate: { employeeId, leaveDate } },
    });
    if (!existing) throw new NotFoundException('Leave not found for this date');
    await this.prisma.employeeDayLeave.delete({
      where: { id: existing.id },
    });
    return { ok: true, employeeId, date: dateStr };
  }
}
