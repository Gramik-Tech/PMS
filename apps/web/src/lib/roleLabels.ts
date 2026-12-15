/** Keep in sync with packages/shared ROLE_LABELS (web avoids CJS named-import issues). */
export const ROLE_LABELS = {
  SUPER_ADMIN: 'Gramik',
  ADMIN: 'Super Admin',
  IT_MANAGER: 'IT Manager',
  PROJECT_MANAGER: 'Project Manager',
  TEAM_LEADER: 'Team Leader',
  EMPLOYEE: 'Employee',
} as const;

export function roleLabel(key: string | null | undefined): string {
  if (!key) return '—';
  return ROLE_LABELS[key as keyof typeof ROLE_LABELS] ?? key.replace(/_/g, ' ');
}
