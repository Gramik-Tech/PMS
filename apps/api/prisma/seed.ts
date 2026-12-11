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
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD || 'ChangeMeAdmin123!';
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
    },
  });

  const hasRole = await prisma.userRole.findUnique({
    where: { userId_roleId: { userId: user.id, roleId: superRole.id } },
  });
  if (!hasRole) {
    await prisma.userRole.create({ data: { userId: user.id, roleId: superRole.id } });
  }

  const empEmail = (process.env.SEED_EMPLOYEE_EMAIL || 'emp@pms.local').toLowerCase();
  const empPassword = process.env.SEED_EMPLOYEE_PASSWORD || 'ChangeMeEmp123!';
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
