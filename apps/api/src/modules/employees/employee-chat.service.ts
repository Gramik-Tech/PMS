import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, SystemRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class EmployeeChatService {
  constructor(private prisma: PrismaService) {}

  private async assertCanAccess(employeeId: string, user: AuthUser) {
    const emp = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId, deletedAt: null },
      select: { id: true, userId: true },
    });
    if (!emp) throw new NotFoundException('Employee not found');

    const isSelf = user.employeeId === employeeId;
    const manageRoles = new Set<string>([
      SystemRole.ADMIN,
      SystemRole.SUPER_ADMIN,
      SystemRole.PROJECT_MANAGER,
      SystemRole.TEAM_LEADER,
    ]);
    const canManage =
      user.permissions.includes('employees.read') ||
      user.permissions.includes('employees.write') ||
      user.permissions.includes('tasks.assign') ||
      user.roles.some((r) => manageRoles.has(r));

    if (!isSelf && !canManage) {
      throw new ForbiddenException('Not allowed to open this employee chat');
    }
    return emp;
  }

  async list(employeeId: string, user: AuthUser) {
    await this.assertCanAccess(employeeId, user);
    const messages = await this.prisma.employeeDirectMessage.findMany({
      where: { employeeId, deletedAt: null },
      include: { author: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });

    await this.markRead(employeeId, user);

    return {
      employeeId,
      messages: messages.map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        authorId: m.authorId,
        authorName: m.author.fullName,
        mine: m.authorId === user.userId,
      })),
    };
  }

  async send(employeeId: string, body: string, user: AuthUser) {
    const emp = await this.assertCanAccess(employeeId, user);
    const text = body.trim();
    if (text.length < 1) throw new BadRequestException('Message required');

    const row = await this.prisma.employeeDirectMessage.create({
      data: { employeeId, authorId: user.userId, body: text },
      include: { author: { select: { id: true, fullName: true } } },
    });

    await this.markRead(employeeId, user);
    await this.notifyPeers(emp.userId, employeeId, user, row.author.fullName, text);

    return {
      id: row.id,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      authorId: row.authorId,
      authorName: row.author.fullName,
      mine: true,
    };
  }

  async markRead(employeeId: string, user: AuthUser) {
    await this.assertCanAccess(employeeId, user);
    const now = new Date();
    await this.prisma.employeeChatReadCursor.upsert({
      where: {
        employeeId_readerId: { employeeId, readerId: user.userId },
      },
      create: { employeeId, readerId: user.userId, lastReadAt: now },
      update: { lastReadAt: now },
    });
    return { ok: true };
  }

  /** Unread counts for planning board badges. */
  async unreadByEmployee(user: AuthUser, employeeIds?: string[]) {
    const manageRoles = new Set<string>([
      SystemRole.ADMIN,
      SystemRole.SUPER_ADMIN,
      SystemRole.PROJECT_MANAGER,
      SystemRole.TEAM_LEADER,
    ]);
    const canManage =
      user.permissions.includes('employees.read') ||
      user.permissions.includes('employees.write') ||
      user.permissions.includes('tasks.assign') ||
      user.roles.some((r) => manageRoles.has(r));

    let ids =
      employeeIds && employeeIds.length
        ? employeeIds
        : (
            await this.prisma.employeeProfile.findMany({
              where: { deletedAt: null },
              select: { id: true },
              take: 500,
            })
          ).map((e) => e.id);

    if (!canManage) {
      ids = user.employeeId ? ids.filter((id) => id === user.employeeId) : [];
    }

    const accessible = ids;

    const cursors = await this.prisma.employeeChatReadCursor.findMany({
      where: { readerId: user.userId, employeeId: { in: accessible } },
      select: { employeeId: true, lastReadAt: true },
    });
    const cursorMap = new Map(cursors.map((c) => [c.employeeId, c.lastReadAt]));

    const byEmployeeId: Record<string, number> = {};
    let total = 0;
    for (const employeeId of accessible) {
      const since = cursorMap.get(employeeId) || new Date(0);
      const count = await this.prisma.employeeDirectMessage.count({
        where: {
          employeeId,
          deletedAt: null,
          authorId: { not: user.userId },
          createdAt: { gt: since },
        },
      });
      if (count > 0) {
        byEmployeeId[employeeId] = count;
        total += count;
      }
    }
    return { byEmployeeId, total };
  }

  private async notifyPeers(
    employeeUserId: string,
    employeeId: string,
    author: AuthUser,
    authorName: string,
    body: string,
  ) {
    const title = `${authorName} · employee chat`;
    const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body;
    const recipientIds = new Set<string>();

    if (author.userId !== employeeUserId) {
      recipientIds.add(employeeUserId);
    } else {
      const managers = await this.prisma.user.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          roles: {
            some: {
              role: {
                key: {
                  in: [
                    SystemRole.ADMIN,
                    SystemRole.SUPER_ADMIN,
                    SystemRole.PROJECT_MANAGER,
                    SystemRole.TEAM_LEADER,
                  ],
                },
              },
            },
          },
        },
        select: { id: true },
      });
      for (const m of managers) {
        if (m.id !== author.userId) recipientIds.add(m.id);
      }
    }

    // Also notify anyone else who already participated in this thread.
    const peers = await this.prisma.employeeDirectMessage.findMany({
      where: { employeeId, deletedAt: null, authorId: { not: author.userId } },
      select: { authorId: true },
      distinct: ['authorId'],
      take: 40,
    });
    for (const p of peers) recipientIds.add(p.authorId);

    recipientIds.delete(author.userId);
    if (recipientIds.size === 0) return;

    await this.prisma.notification.createMany({
      data: [...recipientIds].map((userId) => ({
        userId,
        type: NotificationType.EMPLOYEE_CHAT,
        title,
        body: preview,
        meta: { employeeId, kind: 'EMPLOYEE_CHAT' },
      })),
    });
  }
}
