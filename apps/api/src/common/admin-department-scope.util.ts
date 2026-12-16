import { AuthUser } from './decorators/current-user.decorator';

/** ADMIN (not SUPER_ADMIN) is limited to their own department's people/data. */
export function isDepartmentScopedAdmin(user: AuthUser): boolean {
  return user.roles.includes('ADMIN') && !user.roles.includes('SUPER_ADMIN');
}

/**
 * Prisma where fragment for EmployeeProfile.
 * SUPER_ADMIN / non-admin: no extra filter.
 * ADMIN with department: only that department.
 * ADMIN without department: match nothing until department is assigned.
 */
export function adminDepartmentEmployeeWhere(
  user: AuthUser,
): { departmentId: string } | { id: { in: string[] } } | Record<string, never> {
  if (!isDepartmentScopedAdmin(user)) return {};
  if (!user.departmentId) return { id: { in: [] } };
  return { departmentId: user.departmentId };
}

/** Effective department filter for query params (ADMIN cannot pick another dept). */
export function resolveScopedDepartmentId(
  user: AuthUser,
  requestedDepartmentId?: string | null,
): string | undefined {
  if (isDepartmentScopedAdmin(user)) {
    return user.departmentId ?? undefined;
  }
  return requestedDepartmentId || undefined;
}
