/**
 * Sync Permission rows + RolePermission links + role display names
 * from @pms/shared ROLE_PERMISSIONS / ROLE_LABELS.
 * Safe to run on live (does not reset users/passwords).
 */
import { PrismaClient, SystemRole } from '@prisma/client';
import { ALL_PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS } from '@pms/shared';

const prisma = new PrismaClient();

async function main() {
  for (const key of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key },
      create: { key, name: key, description: key },
      update: { name: key },
    });
  }

  for (const key of Object.values(SystemRole)) {
    const label = ROLE_LABELS[key];
    const role = await prisma.role.upsert({
      where: { key },
      create: { key, name: label, description: label },
      update: { name: label, description: label },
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

    console.log(`${key} (${label}): ${permissions.length} permissions`);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log('Role permissions synced');
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
