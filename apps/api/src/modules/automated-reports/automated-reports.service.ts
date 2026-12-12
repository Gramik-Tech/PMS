import {
  ForbiddenException,
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import {
  AutomatedReportKind,
  EmailDeliveryStatus,
  GuestTicketStatus,
  TaskStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { WorkforceLiveService } from '../dashboard/workforce-live.service';
import { formatIstDate } from '../kpis/kpi-dashboard.util';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { UpdateAutomatedReportSettingsDto } from './dto/automated-report.dto';
import {
  buildEveningHtml,
  buildIndividualHtml,
  buildMorningHtml,
  type MorningRow,
} from './report-html.builder';

const OPEN_TASK: TaskStatus[] = [
  TaskStatus.NEW,
  TaskStatus.TRIAGED,
  TaskStatus.ASSIGNED,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.REVIEW,
];

@Injectable()
export class AutomatedReportsService {
  private readonly logger = new Logger(AutomatedReportsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private workforce: WorkforceLiveService,
  ) {}

  assertSuperAdmin(user: AuthUser) {
    if (!user.roles?.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only Super Admin can manage automated reports');
    }
  }

  private normalizeEmails(list?: string[] | null) {
    return [...new Set((list || []).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  }

  async getSettings() {
    const existing = await this.prisma.automatedReportSettings.findUnique({
      where: { id: 'default' },
    });
    if (existing) return existing;
    return this.prisma.automatedReportSettings.create({
      data: { id: 'default' },
    });
  }

  async updateSettings(user: AuthUser, dto: UpdateAutomatedReportSettingsDto) {
    this.assertSuperAdmin(user);
    await this.getSettings();
    return this.prisma.automatedReportSettings.update({
      where: { id: 'default' },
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
        ...(dto.employeeIds != null ? { employeeIds: dto.employeeIds } : {}),
        ...(dto.workingDays != null ? { workingDays: dto.workingDays } : {}),
        ...(dto.sendIndividual != null ? { sendIndividual: dto.sendIndividual } : {}),
        ...(dto.sendConsolidated != null ? { sendConsolidated: dto.sendConsolidated } : {}),
        updatedById: user.userId,
      },
    });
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
    };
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

  private async buildEmployeeDetailHtml(employeeId: string, dateStr: string) {
    try {
      const detail = await this.workforce.employeeDetail(employeeId, dateStr);
      const tasks = detail.tasks || [];
      const tickets = detail.tickets || [];
      const timesheet = detail.timesheet || [];

      const completed = tasks.filter((t) => t.status === TaskStatus.COMPLETED);
      const running = tasks.filter((t) => t.status === TaskStatus.IN_PROGRESS || t.isTimerActive);
      const pending = tasks.filter(
        (t) => t.status !== TaskStatus.COMPLETED && !running.some((r) => r.id === t.id),
      );

      const listTasks = (rows: typeof tasks) =>
        rows
          .slice(0, 20)
          .map(
            (t) =>
              `<li><strong>${t.code || ''} ${t.title}</strong> · ${t.status} · ${t.workingHours}h · Due ${t.dueDate ? new Date(t.dueDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</li>`,
          )
          .join('') || '<li>None</li>';

      const ticketLines =
        tickets
          .slice(0, 15)
          .map((t) => `<li><strong>${t.code || ''} ${t.title}</strong> · ${t.status} · ${t.workingHours}h</li>`)
          .join('') || '<li>None</li>';

      const taskTime =
        timesheet
          .filter((s) => s.kind === 'TASK')
          .slice(0, 12)
          .map((s) => {
            const hrs = Math.round(((s.durationSec || 0) / 3600) * 10) / 10;
            return `<li>${s.title} · ${hrs}h</li>`;
          })
          .join('') || '<li>None</li>';

      const ticketTime =
        timesheet
          .filter((s) => s.kind === 'TICKET')
          .slice(0, 12)
          .map((s) => {
            const hrs = Math.round(((s.durationSec || 0) / 3600) * 10) / 10;
            return `<li>${s.title} · ${hrs}h</li>`;
          })
          .join('') || '<li>None</li>';

      return `
        <div><strong>Today's assigned tasks</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${listTasks(tasks)}</ul>
        <div><strong>Completed</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${listTasks(completed)}</ul>
        <div><strong>Running</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${listTasks(running)}</ul>
        <div><strong>Pending</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${listTasks(pending)}</ul>
        <div><strong>Tickets</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${ticketLines}</ul>
        <div><strong>Task-wise time spent</strong></div>
        <ul style="margin:6px 0 12px;padding-left:18px">${taskTime}</ul>
        <div><strong>Ticket-wise time spent</strong></div>
        <ul style="margin:6px 0 0;padding-left:18px">${ticketTime}</ul>`;
    } catch {
      return '<em>Details unavailable.</em>';
    }
  }

  async buildMorningReport(date?: string) {
    const settings = await this.getSettings();
    const dateStr = date || formatIstDate(new Date());
    const ist = this.istParts();
    const overview = await this.workforce.overview({
      date: dateStr,
      location: settings.locationFilter || undefined,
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

    const subject = `Gramik IT Team | Today's Work Planning | ${dateStr}`;
    return { subject, html, dateStr, settings, overview, employees };
  }

  async buildEveningReport(date?: string) {
    const settings = await this.getSettings();
    const dateStr = date || formatIstDate(new Date());
    const ist = this.istParts();
    const overview = await this.workforce.overview({
      date: dateStr,
      location: settings.locationFilter || undefined,
    });
    let employees = this.filterEmployees(overview.employees, settings);
    employees = [...employees].sort((a, b) => b.lockHours - a.lockHours);

    const resolvedTickets = await this.prisma.guestTicket.count({
      where: {
        status: { in: [GuestTicketStatus.RESOLVED, GuestTicketStatus.CLOSED] },
        updatedAt: {
          gte: new Date(`${dateStr}T00:00:00+05:30`),
          lte: new Date(`${dateStr}T23:59:59+05:30`),
        },
      },
    });

    const eveningEmployees = [];
    for (const emp of employees) {
      const remaining = Math.max(0, (emp.targetHours || 8) - (emp.lockHours || 0));
      const detailHtml = await this.buildEmployeeDetailHtml(emp.id, dateStr);
      eveningEmployees.push({
        fullName: emp.fullName,
        employeeCode: emp.employeeCode,
        designation: emp.designation,
        locationLabel: emp.locationLabel,
        project: emp.currentProject,
        currentTask: emp.currentWork?.title || null,
        statusLabel: emp.availabilityLabel,
        completedAssigned: `${emp.completedTaskCount || 0} / ${emp.assignedTaskCount || 0}`,
        ticketsAssigned: emp.assignedTicketCount || 0,
        ticketsResolved: 0,
        actualHours: emp.lockHours || 0,
        targetHours: emp.targetHours || 8,
        remainingHours: remaining,
        completionPct: emp.completionPct,
        detailHtml,
        email: emp.email,
        id: emp.id,
      });
    }

    const remainingTarget = Math.max(
      0,
      overview.summary.totalTargetHours - overview.summary.totalLockHours,
    );

    const html = buildEveningHtml({
      dateLabel: ist.dateLabel,
      generatedAt: ist.generatedAt,
      workforceKpis: [
        { label: 'Total Employees', value: employees.length },
        { label: 'Working', value: overview.summary.workingTask, accent: '#16a34a' },
        { label: 'Assigned', value: overview.summary.assigned, accent: '#d97706' },
        { label: 'All Completed', value: overview.summary.completed, accent: '#16a34a' },
        { label: 'On Tickets', value: overview.summary.workingTicket, accent: '#7c3aed' },
        { label: 'Free for Task', value: overview.summary.free, accent: '#2563eb' },
        { label: 'On Break', value: 0, accent: '#6b7280' },
        { label: 'On Leave', value: overview.summary.onLeave, accent: '#ea580c' },
      ],
      taskTicketKpis: [
        { label: 'Total Tasks', value: overview.taskOverview.total },
        { label: 'Completed', value: overview.taskOverview.completed, accent: '#16a34a' },
        { label: 'Running', value: overview.taskOverview.running },
        { label: 'Pending', value: overview.taskOverview.pending, accent: '#d97706' },
        { label: 'Overdue', value: overview.taskOverview.overdue, accent: '#dc2626' },
        { label: 'Total Tickets', value: overview.ticketOverview.total },
        { label: 'Resolved Today', value: resolvedTickets, accent: '#16a34a' },
        {
          label: 'Open Tickets',
          value: overview.ticketOverview.open + overview.ticketOverview.running,
          accent: '#7c3aed',
        },
      ],
      hoursKpis: [
        { label: 'Target Hours', value: overview.summary.totalTargetHours },
        { label: 'Actual Hours', value: overview.summary.actualWorkingHours, accent: '#16a34a' },
        { label: 'Lock Hours', value: overview.summary.totalLockHours },
        { label: 'Remaining Target', value: Math.round(remainingTarget * 10) / 10 },
        {
          label: 'Completion %',
          value: overview.summary.completionPct ?? '—',
          accent: '#2f6f57',
        },
        { label: 'Active Timers', value: overview.summary.activeTimers, accent: '#2563eb' },
        { label: 'Closed Tickets', value: overview.ticketOverview.closed },
        { label: 'Avg Resolution', value: '—' },
      ],
      employees: eveningEmployees,
    });

    const subject = `Gramik IT Team | Daily Employee Status Report | ${dateStr}`;
    return {
      subject,
      html,
      dateStr,
      settings,
      overview,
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

  async previewHtml(user: AuthUser, type: 'morning' | 'evening', date?: string) {
    this.assertSuperAdmin(user);
    const built =
      type === 'morning'
        ? await this.buildMorningReport(date)
        : await this.buildEveningReport(date);
    return { subject: built.subject, html: built.html, date: built.dateStr };
  }

  /** Preview button: generate + send email to configured recipients. */
  async previewAndSend(user: AuthUser, type: 'morning' | 'evening', date?: string) {
    this.assertSuperAdmin(user);
    return this.dispatch(type, {
      kind: AutomatedReportKind.PREVIEW,
      date,
      triggeredBy: user.userId,
      force: true,
    });
  }

  async sendTest(user: AuthUser, type: 'morning' | 'evening', date?: string) {
    this.assertSuperAdmin(user);
    return this.dispatch(type, {
      kind: AutomatedReportKind.TEST,
      date,
      triggeredBy: user.userId,
      force: true,
    });
  }

  async sendNow(user: AuthUser, type: 'morning' | 'evening', date?: string) {
    this.assertSuperAdmin(user);
    return this.dispatch(type, {
      kind: type === 'morning' ? AutomatedReportKind.MORNING : AutomatedReportKind.EVENING,
      date,
      triggeredBy: user.userId,
      force: true,
      markScheduled: true,
    });
  }

  async history(user: AuthUser, take = 50) {
    this.assertSuperAdmin(user);
    return this.prisma.emailDeliveryLog.findMany({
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
    },
  ) {
    const built =
      type === 'morning'
        ? await this.buildMorningReport(opts.date)
        : await this.buildEveningReport(opts.date);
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

    if (settings.sendConsolidated || opts.kind === AutomatedReportKind.PREVIEW || opts.kind === AutomatedReportKind.TEST) {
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
      for (const emp of built.employees as any[]) {
        if (!emp.email) continue;
        const html = buildIndividualHtml({
          employeeName: emp.fullName,
          dateLabel: built.dateStr,
          generatedAt: this.istParts().generatedAt,
          kpis: [
            { label: 'Actual Hours', value: emp.actualHours },
            { label: 'Target Hours', value: emp.targetHours },
            { label: 'Tasks', value: emp.completedAssigned },
            { label: 'Tickets', value: `${emp.ticketsResolved}/${emp.ticketsAssigned}` },
          ],
          detailHtml: emp.detailHtml || '',
        });
        const subject = `Gramik | Your Daily Work Status | ${emp.fullName} | ${built.dateStr}`;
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
        where: { id: 'default' },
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
    const settings = await this.getSettings();
    const ist = this.istParts();
    if (!settings.workingDays?.includes(ist.weekday)) return;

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
        this.logger.warn(`Automated ${type} report skipped — no recipients`);
        return;
      }
      try {
        await this.dispatch(type, {
          kind: type === 'morning' ? AutomatedReportKind.MORNING : AutomatedReportKind.EVENING,
          date: ist.dateStr,
          triggeredBy: 'scheduler',
          markScheduled: true,
        });
        this.logger.log(`Automated ${type} report sent for ${ist.dateStr}`);
      } catch (err) {
        this.logger.error(
          `Automated ${type} report failed: ${err instanceof Error ? err.message : err}`,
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
