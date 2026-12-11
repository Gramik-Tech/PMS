import { PrismaClient, SystemRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  ALL_PERMISSIONS,
  DEFAULT_MONITORING_POLICY,
  ROLE_PERMISSIONS,
} from '@pms/shared';

const prisma = new PrismaClient();

async function main() {
  for (const key of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key },
      create: { key, name: key, description: key },
      update: { name: key },
    });
  }

  const roleNames: Record<SystemRole, string> = {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: 'Admin',
    IT_MANAGER: 'IT Manager',
    PROJECT_MANAGER: 'Project Manager',
    TEAM_LEADER: 'Team Leader',
    EMPLOYEE: 'Employee',
  };

  for (const key of Object.values(SystemRole)) {
    const role = await prisma.role.upsert({
      where: { key },
      create: { key, name: roleNames[key], description: roleNames[key] },
      update: { name: roleNames[key] },
    });

    const permissionKeys = ROLE_PERMISSIONS[key as keyof typeof ROLE_PERMISSIONS];
    const permissions = await prisma.permission.findMany({
      where: { key: { in: permissionKeys } },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
      skipDuplicates: true,
    });
  }

  await prisma.monitoringPolicy.upsert({
    where: { name: 'Default Monitoring Policy' },
    create: {
      name: 'Default Monitoring Policy',
      isDefault: true,
      version: 1,
      config: DEFAULT_MONITORING_POLICY,
    },
    update: {
      isDefault: true,
      config: DEFAULT_MONITORING_POLICY,
    },
  });

  await prisma.department.upsert({
    where: { name: 'Engineering' },
    create: { name: 'Engineering', description: 'Product & Engineering' },
    update: {},
  });

  const email = (process.env.SEED_SUPER_ADMIN_EMAIL || 'admin@pms.local').toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD || 'Lucknow@123';
  const fullName = process.env.SEED_SUPER_ADMIN_NAME || 'PMS Super Admin';
  const passwordHash = await bcrypt.hash(password, 12);
  const superRole = await prisma.role.findUniqueOrThrow({
    where: { key: SystemRole.SUPER_ADMIN },
  });

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      fullName,
      passwordHash,
      mustChangePassword: true,
      roles: { create: [{ roleId: superRole.id }] },
      employeeProfile: {
        create: {
          employeeCode: 'EMP-0001',
          designation: 'Super Admin',
          status: 'ACTIVE',
          workSchedule: {
            timezone: 'Asia/Kolkata',
            days: {
              mon: { start: '09:00', end: '18:00' },
              tue: { start: '09:00', end: '18:00' },
              wed: { start: '09:00', end: '18:00' },
              thu: { start: '09:00', end: '18:00' },
              fri: { start: '09:00', end: '18:00' },
            },
          },
        },
      },
    },
    update: {
      fullName,
      passwordHash,
      isActive: true,
      mustChangePassword: true,
    },
  });

  const hasRole = await prisma.userRole.findUnique({
    where: { userId_roleId: { userId: user.id, roleId: superRole.id } },
  });
  if (!hasRole) {
    await prisma.userRole.create({ data: { userId: user.id, roleId: superRole.id } });
  }

  const empEmail = (process.env.SEED_EMPLOYEE_EMAIL || 'emp@pms.local').toLowerCase();
  const empPassword = process.env.SEED_EMPLOYEE_PASSWORD || 'Lucknow@123';
  const empName = process.env.SEED_EMPLOYEE_NAME || 'PMS Demo Employee';
  const empPasswordHash = await bcrypt.hash(empPassword, 12);
  const employeeRole = await prisma.role.findUniqueOrThrow({
    where: { key: SystemRole.EMPLOYEE },
  });
  const department = await prisma.department.findUnique({ where: { name: 'Engineering' } });

  const employeeUser = await prisma.user.upsert({
    where: { email: empEmail },
    create: {
      email: empEmail,
      fullName: empName,
      passwordHash: empPasswordHash,
      mustChangePassword: true,
      roles: { create: [{ roleId: employeeRole.id }] },
      employeeProfile: {
        create: {
          employeeCode: 'EMP-1001',
          designation: 'Software Engineer',
          status: 'ACTIVE',
          departmentId: department?.id,
          workSchedule: {
            timezone: 'Asia/Kolkata',
            days: {
              mon: { start: '09:00', end: '18:00' },
              tue: { start: '09:00', end: '18:00' },
              wed: { start: '09:00', end: '18:00' },
              thu: { start: '09:00', end: '18:00' },
              fri: { start: '09:00', end: '18:00' },
            },
          },
        },
      },
    },
    update: {
      fullName: empName,
      passwordHash: empPasswordHash,
      isActive: true,
      mustChangePassword: true,
    },
  });

  const hasEmpRole = await prisma.userRole.findUnique({
    where: { userId_roleId: { userId: employeeUser.id, roleId: employeeRole.id } },
  });
  if (!hasEmpRole) {
    await prisma.userRole.create({
      data: { userId: employeeUser.id, roleId: employeeRole.id },
    });
  }

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0, 23, 59, 59, 999);
  const kpiSeeds = [
    {
      code: 'TASK-DONE',
      name: 'Task completion rate',
      description: 'Share of assigned tasks completed in the period.',
      category: 'DELIVERY' as const,
      unit: 'PERCENT' as const,
      source: 'TASK_COMPLETION' as const,
      defaultTarget: 90,
      weight: 1.4,
      currentValue: 0,
    },
    {
      code: 'ON-TIME',
      name: 'On-time delivery',
      description: 'Completed tasks finished by the due date.',
      category: 'QUALITY' as const,
      unit: 'PERCENT' as const,
      source: 'ON_TIME_DELIVERY' as const,
      defaultTarget: 85,
      weight: 1.2,
      currentValue: 0,
    },
    {
      code: 'FOCUS',
      name: 'Focused work hours',
      description: 'Hours logged on tasks during the period.',
      category: 'PRODUCTIVITY' as const,
      unit: 'HOURS' as const,
      source: 'ACTIVE_HOURS' as const,
      defaultTarget: 140,
      weight: 1,
      currentValue: 0,
    },
    {
      code: 'CHECKIN',
      name: 'Check-in response',
      description: 'Share of “What are you doing?” prompts answered.',
      category: 'ATTENDANCE' as const,
      unit: 'PERCENT' as const,
      source: 'CHECKIN_RESPONSE' as const,
      defaultTarget: 90,
      weight: 0.8,
      frequency: 'WEEKLY' as const,
      currentValue: 0,
    },
    {
      code: 'QUALITY',
      name: 'Work quality score',
      description: 'Manager-reviewed quality score out of 10.',
      category: 'QUALITY' as const,
      unit: 'SCORE' as const,
      source: 'MANUAL' as const,
      defaultTarget: 8,
      weight: 1.3,
      currentValue: 7,
    },
  ];

  const employeeProfile = await prisma.employeeProfile.findUnique({
    where: { userId: employeeUser.id },
  });

  for (const item of kpiSeeds) {
    const kpi = await prisma.kpiDefinition.upsert({
      where: { code: item.code },
      create: {
        code: item.code,
        name: item.name,
        description: item.description,
        category: item.category,
        unit: item.unit,
        source: item.source,
        defaultTarget: item.defaultTarget,
        weight: item.weight,
        frequency: item.frequency ?? 'MONTHLY',
      },
      update: {
        name: item.name,
        description: item.description,
        isActive: true,
        deletedAt: null,
      },
    });

    if (employeeProfile) {
      const existing = await prisma.kpiAssignment.findFirst({
        where: {
          kpiId: kpi.id,
          employeeId: employeeProfile.id,
          periodStart: monthStart,
        },
      });
      if (!existing) {
        await prisma.kpiAssignment.create({
          data: {
            kpiId: kpi.id,
            employeeId: employeeProfile.id,
            targetValue: item.defaultTarget,
            weight: item.weight,
            currentValue: item.currentValue,
            score:
              item.defaultTarget === 0
                ? 0
                : Math.max(0, Math.min(100, (item.currentValue / item.defaultTarget) * 100)),
            periodStart: monthStart,
            periodEnd: monthEnd,
          },
        });
      }
    }
  }

  if (employeeProfile) {
    const existingCheckIn = await prisma.workCheckIn.findFirst({
      where: { employeeId: employeeProfile.id, status: 'ANSWERED' },
    });
    if (!existingCheckIn) {
      await prisma.workCheckIn.create({
        data: {
          employeeId: employeeProfile.id,
          question: 'What are you doing?',
          status: 'ANSWERED',
          currentWork: 'Reviewing assigned tasks and updating project progress.',
          answeredAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
          askedAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
        },
      });
    }
  }

  // eslint-disable-next-line no-console
  console.log(`Seeded super admin: ${email}`);
  // eslint-disable-next-line no-console
  console.log(`Seeded employee: ${empEmail}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
