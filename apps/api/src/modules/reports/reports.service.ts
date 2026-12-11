import { Injectable } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async analytics(period: 'daily' | 'weekly' | 'monthly' = 'weekly') {
    const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [summaries, tasks, overdue, screenshots, devices] = await Promise.all([
      this.prisma.monitoringDailySummary.findMany({
        where: { summaryDate: { gte: from } },
        include: { employee: { include: { user: { select: { fullName: true } } } } },
      }),
      this.prisma.itTask.groupBy({
        by: ['status'],
        where: { deletedAt: null, updatedAt: { gte: from } },
        _count: { _all: true },
      }),
      this.prisma.itTask.count({
        where: {
          deletedAt: null,
          status: { not: TaskStatus.COMPLETED },
          dueDate: { lt: new Date() },
        },
      }),
      this.prisma.itScreenshot.count({ where: { capturedAt: { gte: from } } }),
      this.prisma.monitoringDevice.findMany({
        where: { isRevoked: false },
        select: {
          deviceName: true,
          lastHeartbeatAt: true,
          lastPresence: true,
          agentVersion: true,
          employee: { include: { user: { select: { fullName: true } } } },
        },
      }),
    ]);

    const estimatedVsActual = await this.prisma.itTask.findMany({
      where: { deletedAt: null, status: TaskStatus.COMPLETED, updatedAt: { gte: from } },
      select: { id: true, title: true, estimatedHours: true, actualHours: true },
      take: 100,
    });

    return {
      period,
      from,
      to: new Date(),
      workingHours: summaries.map((s) => ({
        employee: s.employee.user.fullName,
        date: s.summaryDate,
        activeSeconds: s.activeSeconds,
        idleSeconds: s.idleSeconds,
        pausedSeconds: s.pausedSeconds,
      })),
      taskCompletion: tasks,
      pendingTasks: tasks
        .filter((t) =>
          (
            [
              TaskStatus.NEW,
              TaskStatus.TRIAGED,
              TaskStatus.ASSIGNED,
              TaskStatus.IN_PROGRESS,
            ] as TaskStatus[]
          ).includes(t.status),
        )
        .reduce((n, t) => n + t._count._all, 0),
      overdueTasks: overdue,
      estimatedVsActual,
      screenshotCoverage: screenshots,
      deviceHealth: devices,
      teamProductivity: {
        activeSeconds: summaries.reduce((n, s) => n + s.activeSeconds, 0),
        idleSeconds: summaries.reduce((n, s) => n + s.idleSeconds, 0),
        tasksCompleted: summaries.reduce((n, s) => n + s.tasksCompleted, 0),
      },
    };
  }

  async exportCsv(period: 'daily' | 'weekly' | 'monthly' = 'weekly') {
    const data = await this.analytics(period);
    const header = 'employee,date,activeSeconds,idleSeconds,pausedSeconds\n';
    const rows = data.workingHours
      .map(
        (r) =>
          `"${r.employee}",${new Date(r.date).toISOString().slice(0, 10)},${r.activeSeconds},${r.idleSeconds},${r.pausedSeconds}`,
      )
      .join('\n');
    return header + rows;
  }

  async exportExcel(period: 'daily' | 'weekly' | 'monthly' = 'weekly') {
    const data = await this.analytics(period);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Working Hours');
    sheet.columns = [
      { header: 'Employee', key: 'employee', width: 24 },
      { header: 'Date', key: 'date', width: 14 },
      { header: 'Active Seconds', key: 'activeSeconds', width: 16 },
      { header: 'Idle Seconds', key: 'idleSeconds', width: 14 },
      { header: 'Paused Seconds', key: 'pausedSeconds', width: 16 },
    ];
    for (const row of data.workingHours) {
      sheet.addRow({
        employee: row.employee,
        date: new Date(row.date).toISOString().slice(0, 10),
        activeSeconds: row.activeSeconds,
        idleSeconds: row.idleSeconds,
        pausedSeconds: row.pausedSeconds,
      });
    }

    const tasksSheet = workbook.addWorksheet('Tasks');
    tasksSheet.columns = [
      { header: 'Title', key: 'title', width: 32 },
      { header: 'Estimated Hours', key: 'estimatedHours', width: 16 },
      { header: 'Actual Hours', key: 'actualHours', width: 14 },
    ];
    for (const row of data.estimatedVsActual) {
      tasksSheet.addRow(row);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
