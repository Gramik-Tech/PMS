import {
  ForbiddenException,
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import {
  AutomatedReportKind,
  EmailDeliveryStatus,
  EmployeeStatus,
  GuestTicketStatus,
  SystemRole,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { WorkforceLiveService } from '../dashboard/workforce-live.service';
import { FreeFromTaskService } from '../notifications/free-from-task.service';
import {
  endOfIstDay,
  expectedHoursForIstDay,
  formatIstDate,
  mergeOverlapSeconds,
  sessionOverlapInterval,
  startOfIstDay,
  type WorkSchedule,
} from '../kpis/kpi-dashboard.util';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { isDepartmentScopedAdmin } from '../../common/admin-department-scope.util';
import { UpdateAutomatedReportSettingsDto } from './dto/automated-report.dto';
import {
  buildEveningHtml,
  buildIndividualHtml,
  buildMorningHtml,
  type EveningDayStatus,
  type EveningEmployeeSection,
  type EveningStatusKind,
  type EveningTaskRow,
  type EveningTicketRow,
  type MorningRow,
} from './report-html.builder';

const DEFAULT_SETTINGS_ID = 'default';
const DEPT_SETTINGS_PREFIX = 'dept:';

export type NamedReportKey = 'it' | 'finance';

const NAMED_REPORT_DEPARTMENT: Record<NamedReportKey, string> = {
  it: 'IT',
  finance: 'Finance',
};

const OPEN_TASK: TaskStatus[] = [
  TaskStatus.NEW,
  TaskStatus.TRIAGED,
  TaskStatus.ASSIGNED,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.REVIEW,
];

const APP_BASE_URL = (process.env.PMS_APP_URL || 'https://ticket.gramik.in').replace(
  /\/$/,
  '',
);
const DEFAULT_EXPECTED_HOURS = 8;

@Injectable()
export class AutomatedReportsService {
  private readonly logger = new Logger(AutomatedReportsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private workforce: WorkforceLiveService,
    private freeFromTask: FreeFromTaskService,
  ) {}

  /** Super Admin (global) or department Admin (own department only). */
  assertCanManageReports(user: AuthUser) {
    if (user.roles?.includes('SUPER_ADMIN')) return;
    if (isDepartmentScopedAdmin(user)) {
      if (!user.departmentId) {
        throw new ForbiddenException(
          'Assign a department to your admin account to manage daily reports',
        );
      }
      return;
    }
    throw new ForbiddenException('Only Super Admin or department Admin can manage automated reports');
  }

  /** @deprecated use assertCanManageReports */
  assertSuperAdmin(user: AuthUser) {
    this.assertCanManageReports(user);
  }

  settingsIdFor(user: AuthUser) {
    if (isDepartmentScopedAdmin(user)) {
      if (!user.departmentId) {
        throw new ForbiddenException(
          'Assign a department to your admin account to manage daily reports',
        );
      }
      return `${DEPT_SETTINGS_PREFIX}${user.departmentId}`;
    }
    return DEFAULT_SETTINGS_ID;
  }

  private normalizeReportKey(reportKey?: string | null): NamedReportKey {
    return reportKey === 'finance' ? 'finance' : 'it';
  }

  private async departmentByName(name: string) {
    const dept = await this.prisma.department.findFirst({
      where: { name, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!dept) {
      throw new BadRequestException(`${name} department not found`);
    }
    return dept;
  }

  private async settingsIdForNamedReport(reportKey: NamedReportKey) {
    const dept = await this.departmentByName(NAMED_REPORT_DEPARTMENT[reportKey]);
    return `${DEPT_SETTINGS_PREFIX}${dept.id}`;
  }

  /** Super Admin IT/Finance reports live on department settings rows. */
  private async ensureNamedReportSettings() {
    const itId = await this.settingsIdForNamedReport('it');
    const financeId = await this.settingsIdForNamedReport('finance');
    const defaults = await this.getSettingsById(DEFAULT_SETTINGS_ID);
    const it = await this.getSettingsById(itId);
    await this.getSettingsById(financeId);

    const itNeedsCopy =
      !(it.toEmails || []).length &&
      Boolean((defaults.toEmails || []).length || (defaults.ccEmails || []).length);
    if (itNeedsCopy) {
      await this.prisma.automatedReportSettings.update({
        where: { id: itId },
        data: {
          morningEnabled: defaults.morningEnabled,
          eveningEnabled: defaults.eveningEnabled,
          morningTime: defaults.morningTime,
          eveningTime: defaults.eveningTime,
          toEmails: defaults.toEmails,
          ccEmails: defaults.ccEmails,
          bccEmails: defaults.bccEmails,
          locationFilter: defaults.locationFilter,
          workingDays: defaults.workingDays,
          sendIndividual: defaults.sendIndividual,
          sendConsolidated: defaults.sendConsolidated,
          lastMorningSentDate: defaults.lastMorningSentDate,
          lastEveningSentDate: defaults.lastEveningSentDate,
        },
      });
    }

    // Stop the old all-departments global report so IT/Finance do not double-send.
    if (defaults.morningEnabled || defaults.eveningEnabled) {
      await this.prisma.automatedReportSettings.update({
        where: { id: DEFAULT_SETTINGS_ID },
        data: { morningEnabled: false, eveningEnabled: false },
      });
    }
  }

  private async resolveSettingsId(user: AuthUser, reportKey?: string | null) {
    if (isDepartmentScopedAdmin(user)) {
      return this.settingsIdFor(user);
    }
    await this.ensureNamedReportSettings();
    return this.settingsIdForNamedReport(this.normalizeReportKey(reportKey));
  }

  private departmentIdFromSettingsId(settingsId: string): string | null {
    if (settingsId.startsWith(DEPT_SETTINGS_PREFIX)) {
      return settingsId.slice(DEPT_SETTINGS_PREFIX.length) || null;
    }
    return null;
  }

  private normalizeEmails(list?: string[] | null) {
    return [...new Set((list || []).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  }

  async getSettingsById(id = DEFAULT_SETTINGS_ID) {
    const existing = await this.prisma.automatedReportSettings.findUnique({
      where: { id },
    });
    if (existing) return existing;
    return this.prisma.automatedReportSettings.create({
      data: { id },
    });
  }

  /** Scheduler / internal — global default settings. */
  async getSettings() {
    return this.getSettingsById(DEFAULT_SETTINGS_ID);
  }

  async getSettingsForUser(user: AuthUser, reportKey?: string | null) {
    this.assertCanManageReports(user);
    const settings = await this.getSettingsById(
      await this.resolveSettingsId(user, reportKey),
    );
    const departmentId = this.departmentIdFromSettingsId(settings.id);
    let departmentName: string | null = null;
    if (departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: departmentId, deletedAt: null },
        select: { name: true },
      });
      departmentName = dept?.name ?? null;
    }
    const namedKey =
      departmentName === 'Finance' ? 'finance' : departmentName === 'IT' ? 'it' : null;
    return {
      ...settings,
      scope: departmentId ? ('department' as const) : ('global' as const),
      departmentId,
      departmentName,
      reportKey: isDepartmentScopedAdmin(user) ? namedKey : this.normalizeReportKey(reportKey),
    };
  }

  async updateSettings(user: AuthUser, dto: UpdateAutomatedReportSettingsDto) {
    this.assertCanManageReports(user);
    const settingsId = await this.resolveSettingsId(user, dto.reportKey);
    await this.getSettingsById(settingsId);

    // Department admins may only include employees from their own department.
    let employeeIds = dto.employeeIds;
    if (employeeIds != null && isDepartmentScopedAdmin(user) && user.departmentId) {
      const allowed = await this.prisma.employeeProfile.findMany({
        where: {
          id: { in: employeeIds },
          departmentId: user.departmentId,
          deletedAt: null,
        },
        select: { id: true },
      });
      employeeIds = allowed.map((e) => e.id);
    }

    await this.prisma.automatedReportSettings.update({
      where: { id: settingsId },
      data: {
        ...(dto.morningEnabled != null ? { morningEnabled: dto.morningEnabled } : {}),
        ...(dto.eveningEnabled != null ? { eveningEnabled: dto.eveningEnabled } : {}),
        ...(dto.morningTime != null ? { morningTime: dto.morningTime } : {}),
        ...(dto.eveningTime != null ? { eveningTime: dto.eveningTime } : {}),
        ...(dto.toEmails != null ? { toEmails: this.normalizeEmails(dto.toEmails) } : {}),
        ...(dto.ccEmails != null ? { ccEmails: this.normalizeEmails(dto.ccEmails) } : {}),
        ...(dto.bccEmails != null ? { bccEmails: this.normalizeEmails(dto.bccEmails) } : {}),
        ...(dto.locationFilter !== undefined
          ? { locationFilter: dto.locationFilter || null }
          : {}),
        ...(employeeIds != null ? { employeeIds } : {}),
        ...(dto.workingDays != null ? { workingDays: dto.workingDays } : {}),
        ...(dto.sendIndividual != null ? { sendIndividual: dto.sendIndividual } : {}),
        ...(dto.sendConsolidated != null ? { sendConsolidated: dto.sendConsolidated } : {}),
        updatedById: user.userId,
      },
    });
    return this.getSettingsForUser(user, dto.reportKey);
  }

  /** Email/report heading team name: IT → IT Team, Finance → Finance Team. */
  private async teamLabelForSettings(settingsId: string) {
    const departmentId = this.departmentIdFromSettingsId(settingsId);
    if (!departmentId) return 'IT Team';
    const dept = await this.prisma.department.findFirst({
      where: { id: departmentId, deletedAt: null },
      select: { name: true },
    });
    const name = dept?.name?.trim();
    if (!name) return 'Team';
    return / team$/i.test(name) ? name : `${name} Team`;
  }

  private istParts(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'short',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const weekdayMap: Record<string, number> = {
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
      Sun: 7,
    };
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      hhmm: `${get('hour')}:${get('minute')}`,
      weekday: weekdayMap[get('weekday')] || 1,
      generatedAt: `${get('hour')}:${get('minute')}`,
      dateLabel: new Date(now).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
      /** Subject / header short date: 16 Dec 2026 */
      shortDateLabel: new Date(now).toLocaleDateString('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    };
  }

  private formatReportDateLabel(dateStr: string) {
    const d = startOfIstDay(dateStr);
    return d.toLocaleDateString('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  private truncateText(value?: string | null, max = 120) {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    if (text.length <= max) return text;
    return `${text.slice(0, max - 1)}…`;
  }

  private taskStatusMeta(
    status: TaskStatus,
    dueDate: Date | null | undefined,
    now: Date,
  ): { label: string; kind: EveningStatusKind } {
    if (status === TaskStatus.COMPLETED) {
      return { label: 'Completed', kind: 'completed' };
    }
    if (dueDate && dueDate < now) {
      return { label: 'Overdue', kind: 'overdue' };
    }
    if (status === TaskStatus.IN_PROGRESS || status === TaskStatus.REVIEW) {
      return { label: 'In Progress', kind: 'progress' };
    }
    if (status === TaskStatus.ASSIGNED) {
      return { label: 'Assigned', kind: 'pending' };
    }
    return { label: 'Pending', kind: 'pending' };
  }

  private ticketStatusMeta(status: GuestTicketStatus): {
    label: string;
    kind: EveningStatusKind;
  } {
    if (status === GuestTicketStatus.RESOLVED || status === GuestTicketStatus.CLOSED) {
      return { label: 'Closed', kind: 'closed' };
    }
    if (status === GuestTicketStatus.IN_PROGRESS) {
      return { label: 'In Progress', kind: 'progress' };
    }
    if (status === GuestTicketStatus.WAITING_ON_GUEST) {
      return { label: 'Pending', kind: 'pending' };
    }
    return { label: 'Open', kind: 'pending' };
  }

  private expectedHoursForEmployee(
    schedule: WorkSchedule,
    dateStr: string,
    onFullDayLeave: boolean,
  ) {
    if (onFullDayLeave) return 0;
    const fromSchedule = expectedHoursForIstDay(schedule, dateStr);
    if (fromSchedule == null) return DEFAULT_EXPECTED_HOURS;
    return fromSchedule;
  }

  private filterEmployees<T extends { id: string }>(
    employees: T[],
    settings: { employeeIds: string[] },
  ) {
    if (!settings.employeeIds?.length) return employees;
    const set = new Set(settings.employeeIds);
    return employees.filter((e) => set.has(e.id));
  }

  private async loadAssignments(employeeIds: string[]) {
    if (!employeeIds.length) return [];
    return this.prisma.itTaskAssignment.findMany({
      where: {
        employeeId: { in: employeeIds },
        isPrimary: true,
        task: { deletedAt: null, status: { in: OPEN_TASK } },
      },
      select: {
        employeeId: true,
        task: {
          select: {
            id: true,
            title: true,
            priority: true,
            status: true,
            startDate: true,
            dueDate: true,
            estimatedHours: true,
            project: { select: { name: true } },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });
  }

  async buildMorningReport(date?: string, settingsId = DEFAULT_SETTINGS_ID) {
    const settings = await this.getSettingsById(settingsId);
    const departmentId = this.departmentIdFromSettingsId(settings.id);
    const teamLabel = await this.teamLabelForSettings(settings.id);
    const dateStr = date || formatIstDate(new Date());
    const ist = this.istParts();
    const overview = await this.workforce.overview({
      date: dateStr,
      location: settings.locationFilter || undefined,
      departmentId: departmentId || undefined,
    });
    const employees = this.filterEmployees(overview.employees, settings);
    const assignments = await this.loadAssignments(employees.map((e) => e.id));
    const byEmp = new Map<string, (typeof assignments)[0][]>();
    for (const a of assignments) {
      const list = byEmp.get(a.employeeId) || [];
      list.push(a);
      byEmp.set(a.employeeId, list);
    }

    const onLeave = employees.filter((e) => e.availability === 'ON_LEAVE').length;
    const available = employees.length - onLeave;
    const freeNoTask = employees.filter(
      (e) => e.availability === 'FREE' || (e.availability !== 'ON_LEAVE' && !e.assignedTaskCount),
    );
    const pendingTasks = overview.taskOverview.pending;
    const openTickets = overview.ticketOverview.open + overview.ticketOverview.running;

    const rows: MorningRow[] = employees.flatMap((emp) => {
      const list = byEmp.get(emp.id) || [];
      if (!list.length) {
        const row: MorningRow = {
          fullName: emp.fullName,
          designation: emp.designation,
          locationLabel: emp.locationLabel,
          project: emp.currentProject,
          taskTitle: emp.currentWork?.title || null,
          priority: null,
          startDate: null,
          dueDate: null,
          estimatedHours: null,
          status: emp.availabilityLabel,
          highlightFree: emp.availability === 'FREE' || !emp.assignedTaskCount,
        };
        return [row];
      }
      return list.map((a): MorningRow => ({
        fullName: emp.fullName,
        designation: emp.designation,
        locationLabel: emp.locationLabel,
        project: a.task.project?.name || null,
        taskTitle: a.task.title,
        priority: a.task.priority,
        startDate: a.task.startDate,
        dueDate: a.task.dueDate,
        estimatedHours: a.task.estimatedHours,
        status: a.task.status,
        highlightFree: false,
      }));
    });

    const html = buildMorningHtml({
      teamLabel,
      dateLabel: ist.dateLabel,
      generatedAt: ist.generatedAt,
      kpis: [
        { label: 'Total Employees', value: employees.length },
        { label: 'Available', value: available, accent: '#16a34a' },
        { label: 'On Leave', value: onLeave, accent: '#ea580c' },
        { label: 'Assigned Tasks', value: overview.taskOverview.total },
        { label: 'Pending Tasks', value: pendingTasks, accent: '#d97706' },
        { label: 'Open Tickets', value: openTickets, accent: '#7c3aed' },
        { label: 'Target Hours', value: overview.summary.totalTargetHours },
        {
          label: 'Free for New Tasks',
          value: freeNoTask.length,
          accent: '#2563eb',
        },
      ],
      rows,
    });

    const subject = `Gramik ${teamLabel} | Today's Work Planning | ${dateStr}`;
    return { subject, html, dateStr, settings, overview, employees };
  }

  /**
   * Evening EOD report — confirmed locked time only (IST day), consolidated employee sections.
   * Excludes running / unlocked / unconfirmed timer sessions.
   */
  async buildEveningReport(date?: string, settingsId = DEFAULT_SETTINGS_ID) {
    const settings = await this.getSettingsById(settingsId);
    const departmentId = this.departmentIdFromSettingsId(settings.id);
    const teamLabel = await this.teamLabelForSettings(settings.id);
    const dateStr =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : formatIstDate(new Date());
    const ist = this.istParts();
    const from = startOfIstDay(dateStr);
    const to = endOfIstDay(dateStr);
    const now = new Date();
    const leaveDate = (() => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    })();
    const dateLabel = this.formatReportDateLabel(dateStr);

    const employees = await this.prisma.employeeProfile.findMany({
      where: {
        deletedAt: null,
        status: { in: [EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE] },
        ...(departmentId ? { departmentId } : {}),
        user: {
          isActive: true,
          roles: {
            none: {
              role: {
                key: { in: [SystemRole.SUPER_ADMIN, SystemRole.PROJECT_MANAGER] },
              },
            },
          },
        },
        ...(settings.locationFilter ? { location: settings.locationFilter as any } : {}),
      },
      select: {
        id: true,
        employeeCode: true,
        designation: true,
        status: true,
        workSchedule: true,
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });

    const eligible = this.filterEmployees(employees, settings);
    const ids = eligible.map((e) => e.id);
    const userIds = eligible.map((e) => e.user.id);
    const empByUserId = new Map(eligible.map((e) => [e.user.id, e]));

    if (!ids.length) {
      const html = buildEveningHtml({
        teamLabel,
        dateLabel,
        generatedAt: ist.generatedAt,
        summary: {
          totalEmployees: 0,
          totalTasks: 0,
          completedTasks: 0,
          inProgressTasks: 0,
          pendingTasks: 0,
          totalTickets: 0,
          closedTickets: 0,
          openTickets: 0,
          totalLockedSec: 0,
          totalWorkingSec: 0,
          totalFreeFromTaskSec: 0,
        },
        employees: [],
      });
      return {
        subject: `Gramik ${teamLabel} | Daily Task & Ticket Report | ${dateLabel}`,
        html,
        dateStr,
        settings,
        employees: [] as EveningEmployeeSection[],
      };
    }

    const [leaves, taskSessions, ticketSessions, assignments, guestTickets] =
      await Promise.all([
        this.prisma.employeeDayLeave.findMany({
          where: { leaveDate, employeeId: { in: ids } },
          select: { employeeId: true, leaveType: true },
        }),
        // Confirmed locked task sessions only — no running / unlocked timers.
        this.prisma.itTaskWorkSession.findMany({
          where: {
            employeeId: { in: ids },
            isActive: false,
            endedAt: { not: null, gte: from },
            startedAt: { lte: to },
            task: { deletedAt: null },
          },
          select: {
            employeeId: true,
            startedAt: true,
            endedAt: true,
            taskId: true,
            task: {
              select: {
                id: true,
                taskNumber: true,
                title: true,
                description: true,
                status: true,
                startDate: true,
                dueDate: true,
                createdAt: true,
              },
            },
          },
        }),
        this.prisma.guestTicketWorkSession.findMany({
          where: {
            employeeId: { in: ids },
            isActive: false,
            endedAt: { not: null, gte: from },
            startedAt: { lte: to },
          },
          select: {
            employeeId: true,
            startedAt: true,
            endedAt: true,
            ticketId: true,
            ticket: {
              select: {
                id: true,
                ticketNumber: true,
                title: true,
                status: true,
                email: true,
                requesterName: true,
              },
            },
          },
        }),
        this.prisma.itTaskAssignment.findMany({
          where: {
            employeeId: { in: ids },
            isPrimary: true,
            task: { deletedAt: null },
          },
          select: {
            employeeId: true,
            assignedAt: true,
            task: {
              select: {
                id: true,
                taskNumber: true,
                title: true,
                description: true,
                status: true,
                startDate: true,
                dueDate: true,
                createdAt: true,
                updatedAt: true,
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
            email: true,
            requesterName: true,
            assignedToId: true,
            assignedAt: true,
            createdAt: true,
            updatedAt: true,
            resolvedAt: true,
          },
        }),
      ]);

    const leaveByEmp = new Map(leaves.map((l) => [l.employeeId, l.leaveType]));

    type Interval = { start: number; end: number };
    const taskIntervalsByEmp = new Map<string, Interval[]>();
    const ticketIntervalsByEmp = new Map<string, Interval[]>();
    const taskIntervalsByKey = new Map<string, Interval[]>();
    const ticketIntervalsByKey = new Map<string, Interval[]>();
    const taskMetaByEmp = new Map<string, Map<string, (typeof taskSessions)[number]['task']>>();
    const ticketMetaByEmp = new Map<
      string,
      Map<string, (typeof ticketSessions)[number]['ticket']>
    >();

    const push = (
      map: Map<string, Interval[]>,
      key: string,
      interval: Interval | null,
    ) => {
      if (!interval) return;
      const list = map.get(key) || [];
      list.push(interval);
      map.set(key, list);
    };

    for (const s of taskSessions) {
      if (!s.endedAt) continue;
      const interval = sessionOverlapInterval(s.startedAt, s.endedAt, from, to, now);
      if (!interval) continue;
      push(taskIntervalsByEmp, s.employeeId, interval);
      push(taskIntervalsByKey, `${s.employeeId}:${s.taskId}`, interval);
      const meta = taskMetaByEmp.get(s.employeeId) || new Map();
      meta.set(s.taskId, s.task);
      taskMetaByEmp.set(s.employeeId, meta);
    }

    for (const s of ticketSessions) {
      if (!s.endedAt) continue;
      const interval = sessionOverlapInterval(s.startedAt, s.endedAt, from, to, now);
      if (!interval) continue;
      push(ticketIntervalsByEmp, s.employeeId, interval);
      push(ticketIntervalsByKey, `${s.employeeId}:${s.ticketId}`, interval);
      const meta = ticketMetaByEmp.get(s.employeeId) || new Map();
      meta.set(s.ticketId, s.ticket);
      ticketMetaByEmp.set(s.employeeId, meta);
    }

    const inDay = (d?: Date | null) =>
      Boolean(d && d.getTime() >= from.getTime() && d.getTime() <= to.getTime());

    const assignmentsByEmp = new Map<string, typeof assignments>();
    for (const a of assignments) {
      const list = assignmentsByEmp.get(a.employeeId) || [];
      list.push(a);
      assignmentsByEmp.set(a.employeeId, list);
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

    const freeWatches = await this.prisma.employeeFreeFromTaskWatch.findMany({
      where: { employeeId: { in: eligible.map((e) => e.id) } },
      select: {
        employeeId: true,
        dailyFreeSec: true,
        freeDay: true,
        lockedFreeSec: true,
        freeSince: true,
        onBreak: true,
      },
    });
    const freeWatchByEmp = new Map(freeWatches.map((w) => [w.employeeId, w]));
    const todayStr = formatIstDate(now);

    const eveningEmployees: EveningEmployeeSection[] = [];

    for (const emp of eligible) {
      const onLeave =
        leaveByEmp.has(emp.id) || emp.status === EmployeeStatus.ON_LEAVE;
      const onFullDayLeave =
        leaveByEmp.get(emp.id) === 'FULL_DAY' || emp.status === EmployeeStatus.ON_LEAVE;
      const expectedHours = this.expectedHoursForEmployee(
        emp.workSchedule as WorkSchedule,
        dateStr,
        onFullDayLeave,
      );

      const taskSecs = mergeOverlapSeconds(taskIntervalsByEmp.get(emp.id) || []);
      const ticketSecs = mergeOverlapSeconds(ticketIntervalsByEmp.get(emp.id) || []);
      const totalSecs = mergeOverlapSeconds([
        ...(taskIntervalsByEmp.get(emp.id) || []),
        ...(ticketIntervalsByEmp.get(emp.id) || []),
      ]);

      let freeFromTaskSec = 0;
      if (dateStr === todayStr) {
        freeFromTaskSec = await this.freeFromTask.todayFreeSec(emp.id, now);
      } else {
        const watch = freeWatchByEmp.get(emp.id);
        if (watch?.freeDay && formatIstDate(watch.freeDay) === dateStr) {
          freeFromTaskSec =
            watch.lockedFreeSec != null ? watch.lockedFreeSec : watch.dailyFreeSec;
        }
      }

      const taskMap = new Map<string, EveningTaskRow>();
      const lockedTaskMeta = taskMetaByEmp.get(emp.id) || new Map();

      for (const [taskId, task] of lockedTaskMeta) {
        const takenSec = mergeOverlapSeconds(
          taskIntervalsByKey.get(`${emp.id}:${taskId}`) || [],
        );
        const status = this.taskStatusMeta(task.status, task.dueDate, now);
        taskMap.set(taskId, {
          id: task.id,
          code: task.taskNumber || task.id.slice(-6).toUpperCase(),
          title: task.title,
          description: this.truncateText(task.description),
          startDate: task.startDate || task.createdAt,
          endDate: task.dueDate,
          statusLabel: status.label,
          statusKind: status.kind,
          takenSec,
          url: `${APP_BASE_URL}/tasks?taskId=${encodeURIComponent(task.id)}`,
        });
      }

      for (const a of assignmentsByEmp.get(emp.id) || []) {
        const task = a.task;
        const assignedToday =
          inDay(a.assignedAt) || inDay(task.startDate) || inDay(task.createdAt);
        const completedToday =
          task.status === TaskStatus.COMPLETED && inDay(task.updatedAt);
        // Daily scope: assigned today, completed today, or already included via locked time.
        if (!assignedToday && !completedToday) continue;
        if (taskMap.has(task.id)) continue;
        const status = this.taskStatusMeta(task.status, task.dueDate, now);
        taskMap.set(task.id, {
          id: task.id,
          code: task.taskNumber || task.id.slice(-6).toUpperCase(),
          title: task.title,
          description: this.truncateText(task.description),
          startDate: task.startDate || task.createdAt,
          endDate: task.dueDate,
          statusLabel: status.label,
          statusKind: status.kind,
          takenSec: 0,
          url: `${APP_BASE_URL}/tasks?taskId=${encodeURIComponent(task.id)}`,
        });
      }

      const ticketMap = new Map<string, EveningTicketRow>();
      const lockedTicketMeta = ticketMetaByEmp.get(emp.id) || new Map();

      for (const [ticketId, ticket] of lockedTicketMeta) {
        const takenSec = mergeOverlapSeconds(
          ticketIntervalsByKey.get(`${emp.id}:${ticketId}`) || [],
        );
        const status = this.ticketStatusMeta(ticket.status);
        ticketMap.set(ticketId, {
          id: ticket.id,
          code: ticket.ticketNumber,
          subject: ticket.title,
          requestedBy: ticket.requesterName || ticket.email || '—',
          statusLabel: status.label,
          statusKind: status.kind,
          takenSec,
          url: `${APP_BASE_URL}/support-desk?ticketId=${encodeURIComponent(ticket.id)}`,
        });
      }

      for (const t of ticketsByEmp.get(emp.id) || []) {
        const assignedToday = inDay(t.assignedAt) || inDay(t.createdAt);
        const closedToday =
          (t.status === GuestTicketStatus.RESOLVED ||
            t.status === GuestTicketStatus.CLOSED) &&
          (inDay(t.resolvedAt) || inDay(t.updatedAt));
        // Daily scope: assigned today, closed today, or already included via locked time.
        if (!assignedToday && !closedToday) continue;
        if (ticketMap.has(t.id)) continue;
        const status = this.ticketStatusMeta(t.status);
        ticketMap.set(t.id, {
          id: t.id,
          code: t.ticketNumber,
          subject: t.title,
          requestedBy: t.requesterName || t.email || '—',
          statusLabel: status.label,
          statusKind: status.kind,
          takenSec: 0,
          url: `${APP_BASE_URL}/support-desk?ticketId=${encodeURIComponent(t.id)}`,
        });
      }

      const tasks = [...taskMap.values()].sort((a, b) => {
        if (b.takenSec !== a.takenSec) return b.takenSec - a.takenSec;
        return a.code.localeCompare(b.code);
      });
      const tickets = [...ticketMap.values()].sort((a, b) => {
        if (b.takenSec !== a.takenSec) return b.takenSec - a.takenSec;
        return a.code.localeCompare(b.code);
      });

      const remainingHours = Math.max(
        0,
        Math.round((expectedHours - totalSecs / 3600) * 100) / 100,
      );

      // Leave first; otherwise no locked task time today → Free from Task.
      const dayStatus: EveningDayStatus = onLeave
        ? 'LEAVE'
        : taskSecs === 0
          ? 'FREE_FROM_TASK'
          : 'WORKING';

      eveningEmployees.push({
        id: emp.id,
        fullName: emp.user.fullName,
        employeeCode: emp.employeeCode,
        designation: emp.designation,
        email: emp.user.email,
        dayStatus,
        taskCount: tasks.length,
        ticketCount: tickets.length,
        taskLockedSec: taskSecs,
        ticketLockedSec: ticketSecs,
        totalLockedSec: totalSecs,
        workingSec: totalSecs,
        freeFromTaskSec,
        expectedHours,
        remainingHours,
        tasks,
        tickets,
      });
    }

    eveningEmployees.sort((a, b) => {
      if (b.totalLockedSec !== a.totalLockedSec) {
        return b.totalLockedSec - a.totalLockedSec;
      }
      return a.fullName.localeCompare(b.fullName);
    });

    let completedTasks = 0;
    let inProgressTasks = 0;
    let pendingTasks = 0;
    let closedTickets = 0;
    let openTickets = 0;
    let totalTasks = 0;
    let totalTickets = 0;
    let totalLockedSec = 0;
    let totalFreeFromTaskSec = 0;

    for (const emp of eveningEmployees) {
      totalLockedSec += emp.totalLockedSec;
      totalFreeFromTaskSec += emp.freeFromTaskSec;
      totalTasks += emp.tasks.length;
      totalTickets += emp.tickets.length;
      for (const t of emp.tasks) {
        if (t.statusKind === 'completed') completedTasks += 1;
        else if (t.statusKind === 'progress') inProgressTasks += 1;
        else pendingTasks += 1;
      }
      for (const t of emp.tickets) {
        if (t.statusKind === 'closed') closedTickets += 1;
        else openTickets += 1;
      }
    }

    const html = buildEveningHtml({
      teamLabel,
      dateLabel,
      generatedAt: ist.generatedAt,
      summary: {
        totalEmployees: eveningEmployees.length,
        totalTasks,
        completedTasks,
        inProgressTasks,
        pendingTasks,
        totalTickets,
        closedTickets,
        openTickets,
        totalLockedSec,
        totalWorkingSec: totalLockedSec,
        totalFreeFromTaskSec,
      },
      employees: eveningEmployees,
    });

    const subject = `Gramik ${teamLabel} | Daily Task & Ticket Report | ${dateLabel}`;
    return {
      subject,
      html,
      dateStr,
      settings,
      employees: eveningEmployees,
    };
  }

  private async logDelivery(input: {
    kind: AutomatedReportKind;
    subject: string;
    toEmails: string[];
    ccEmails?: string[];
    bccEmails?: string[];
    status: EmailDeliveryStatus;
    error?: string | null;
    reportDate?: string;
    triggeredBy?: string;
  }) {
    return this.prisma.emailDeliveryLog.create({
      data: {
        kind: input.kind,
        subject: input.subject,
        toEmails: input.toEmails,
        ccEmails: input.ccEmails || [],
        bccEmails: input.bccEmails || [],
        status: input.status,
        error: input.error || null,
        reportDate: input.reportDate,
        triggeredBy: input.triggeredBy,
      },
    });
  }

  async previewHtml(
    user: AuthUser,
    type: 'morning' | 'evening',
    date?: string,
    reportKey?: string | null,
  ) {
    this.assertCanManageReports(user);
    const settingsId = await this.resolveSettingsId(user, reportKey);
    const built =
      type === 'morning'
        ? await this.buildMorningReport(date, settingsId)
        : await this.buildEveningReport(date, settingsId);
    return { subject: built.subject, html: built.html, date: built.dateStr };
  }

  /** Preview button: generate + send email to configured recipients. */
  async previewAndSend(
    user: AuthUser,
    type: 'morning' | 'evening',
    date?: string,
    reportKey?: string | null,
  ) {
    this.assertCanManageReports(user);
    return this.dispatch(type, {
      kind: AutomatedReportKind.PREVIEW,
      date,
      triggeredBy: user.userId,
      force: true,
      settingsId: await this.resolveSettingsId(user, reportKey),
    });
  }

  async sendTest(
    user: AuthUser,
    type: 'morning' | 'evening',
    date?: string,
    reportKey?: string | null,
  ) {
    this.assertCanManageReports(user);
    return this.dispatch(type, {
      kind: AutomatedReportKind.TEST,
      date,
      triggeredBy: user.userId,
      force: true,
      settingsId: await this.resolveSettingsId(user, reportKey),
    });
  }

  async sendNow(
    user: AuthUser,
    type: 'morning' | 'evening',
    date?: string,
    reportKey?: string | null,
  ) {
    this.assertCanManageReports(user);
    return this.dispatch(type, {
      kind: type === 'morning' ? AutomatedReportKind.MORNING : AutomatedReportKind.EVENING,
      date,
      triggeredBy: user.userId,
      force: true,
      markScheduled: true,
      settingsId: await this.resolveSettingsId(user, reportKey),
    });
  }

  async history(user: AuthUser, take = 50) {
    this.assertCanManageReports(user);
    const settingsId = isDepartmentScopedAdmin(user)
      ? this.settingsIdFor(user)
      : null;
    const where =
      isDepartmentScopedAdmin(user) && settingsId
        ? {
            OR: [
              { triggeredBy: user.userId },
              { triggeredBy: `scheduler:${settingsId}` },
            ],
          }
        : {};
    return this.prisma.emailDeliveryLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, take)),
    });
  }

  async dispatch(
    type: 'morning' | 'evening',
    opts: {
      kind: AutomatedReportKind;
      date?: string;
      triggeredBy?: string;
      force?: boolean;
      markScheduled?: boolean;
      settingsId?: string;
    },
  ) {
    const settingsId = opts.settingsId || DEFAULT_SETTINGS_ID;
    const built =
      type === 'morning'
        ? await this.buildMorningReport(opts.date, settingsId)
        : await this.buildEveningReport(opts.date, settingsId);
    const settings = built.settings;
    const to = this.normalizeEmails(settings.toEmails);
    const cc = this.normalizeEmails(settings.ccEmails);
    const bcc = this.normalizeEmails(settings.bccEmails);

    if (!to.length && !opts.force) {
      await this.logDelivery({
        kind: opts.kind,
        subject: built.subject,
        toEmails: [],
        status: EmailDeliveryStatus.SKIPPED,
        error: 'No To recipients configured',
        reportDate: built.dateStr,
        triggeredBy: opts.triggeredBy,
      });
      throw new BadRequestException('Configure at least one To email recipient');
    }
    if (!to.length) {
      throw new BadRequestException('Configure at least one To email recipient');
    }

    const results: { consolidated?: boolean; individual?: number; delivered: boolean } = {
      delivered: false,
    };

    // Evening daily report is always one consolidated email (all employees).
    const sendConsolidated =
      settings.sendConsolidated ||
      type === 'evening' ||
      opts.kind === AutomatedReportKind.PREVIEW ||
      opts.kind === AutomatedReportKind.TEST;

    if (sendConsolidated) {
      const sent = await this.mail.sendHtmlEmail({
        to,
        cc,
        bcc,
        subject: built.subject,
        html: built.html,
      });
      await this.logDelivery({
        kind: opts.kind,
        subject: built.subject,
        toEmails: to,
        ccEmails: cc,
        bccEmails: bcc,
        status: sent.delivered ? EmailDeliveryStatus.SENT : EmailDeliveryStatus.FAILED,
        error: sent.error,
        reportDate: built.dateStr,
        triggeredBy: opts.triggeredBy,
      });
      results.consolidated = sent.delivered;
      results.delivered = sent.delivered;
      if (!sent.delivered) {
        throw new BadRequestException(sent.error || 'Email delivery failed');
      }
    }

    if (settings.sendIndividual && type === 'evening') {
      let n = 0;
      for (const emp of built.employees as EveningEmployeeSection[]) {
        if (!emp.email) continue;
        const html = buildIndividualHtml({
          employeeName: emp.fullName,
          dateLabel: this.formatReportDateLabel(built.dateStr),
          generatedAt: this.istParts().generatedAt,
          employee: emp,
        });
        const subject = `Gramik | Your Daily Work Status | ${emp.fullName} | ${this.formatReportDateLabel(built.dateStr)}`;
        const sent = await this.mail.sendHtmlEmail({
          to: emp.email,
          subject,
          html,
        });
        await this.logDelivery({
          kind: AutomatedReportKind.INDIVIDUAL,
          subject,
          toEmails: [emp.email],
          status: sent.delivered ? EmailDeliveryStatus.SENT : EmailDeliveryStatus.FAILED,
          error: sent.error,
          reportDate: built.dateStr,
          triggeredBy: opts.triggeredBy,
        });
        if (sent.delivered) n += 1;
      }
      results.individual = n;
    }

    if (opts.markScheduled) {
      await this.prisma.automatedReportSettings.update({
        where: { id: settings.id },
        data:
          type === 'morning'
            ? { lastMorningSentDate: built.dateStr }
            : { lastEveningSentDate: built.dateStr },
      });
    }

    return { ok: true, ...results, subject: built.subject, date: built.dateStr };
  }

  /** Called by scheduler — respects enable flags, working days, and once-per-day lock. */
  async runScheduledIfDue() {
    const ist = this.istParts();
    await this.ensureNamedReportSettings();
    const allSettings = await this.prisma.automatedReportSettings.findMany();

    for (const settings of allSettings) {
      if (settings.id === DEFAULT_SETTINGS_ID) continue;
      if (!settings.workingDays?.includes(ist.weekday)) continue;

      const trySend = async (
        type: 'morning' | 'evening',
        enabled: boolean,
        time: string,
        lastSent: string | null | undefined,
      ) => {
        if (!enabled) return;
        if (ist.hhmm !== time) return;
        if (lastSent === ist.dateStr) return;
        if (!settings.toEmails?.length) {
          this.logger.warn(
            `Automated ${type} report skipped for ${settings.id} — no recipients`,
          );
          return;
        }
        try {
          await this.dispatch(type, {
            kind:
              type === 'morning' ? AutomatedReportKind.MORNING : AutomatedReportKind.EVENING,
            date: ist.dateStr,
            triggeredBy: `scheduler:${settings.id}`,
            markScheduled: true,
            settingsId: settings.id,
          });
          this.logger.log(
            `Automated ${type} report sent for ${ist.dateStr} (${settings.id})`,
          );
        } catch (err) {
          this.logger.error(
            `Automated ${type} report failed (${settings.id}): ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      };

      await trySend(
        'morning',
        settings.morningEnabled,
        settings.morningTime,
        settings.lastMorningSentDate,
      );
      await trySend(
        'evening',
        settings.eveningEnabled,
        settings.eveningTime,
        settings.lastEveningSentDate,
      );
    }
  }
}
