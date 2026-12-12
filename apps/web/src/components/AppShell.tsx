import { NavLink } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { ActiveWorkGuard } from './ActiveWorkGuard';
import { CheckInPrompt } from '../features/kpis/CheckInPrompt';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

const adminLinks = [
  { to: '/home', label: 'Dashboard', permission: 'monitoring.read' },
  { to: '/support-desk', label: 'All Tickets', permission: 'tickets.assign' },
  { to: '/support-desk/assigned', label: 'My Assigned Tickets', permission: 'tickets.read' },
  { to: '/employees', label: 'Employees', permission: 'employees.read' },
  { to: '/project-managers', label: 'Project Managers', permission: 'employees.write' },
  { to: '/projects', label: 'Projects', permission: 'projects.read' },
  { to: '/tasks', label: 'Task Planning', permission: 'tasks.read' },
  { to: '/my-tasks', label: 'My Tasks', permission: 'tasks.read' },
  { to: '/kpis', label: 'KPI Management', permission: 'kpi.read' },
  { to: '/monitoring', label: 'Monitoring', permission: 'monitoring.employees' },
  { to: '/screenshots', label: 'Screenshots', permission: 'screenshots.read' },
  { to: '/devices', label: 'Devices', permission: 'devices.read' },
  { to: '/reports', label: 'Reports', permission: 'monitoring.reports' },
];

/** Project Manager portal: these menus only, all view-only. */
const projectManagerPaths = new Set([
  '/home',
  '/projects',
  '/support-desk',
  '/employees',
  '/tasks',
]);

const icons: Record<string, string> = {
  Dashboard: 'M4 13h7V4H4v9zm9 7h7V4h-7v16zM4 20h7v-5H4v5z',
  Employees: 'M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 20a8 8 0 0 1 16 0',
  Projects: 'M4 7h16v12H4zM8 7V5h8v2',
  Tasks: 'M5 7h14M5 12h14M5 17h9',
  'Task Planning': 'M5 7h14M5 12h14M5 17h9',
  'My Tasks': 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  Monitoring: 'M4 12h3l2-5 4 10 2-5h5',
  Screenshots: 'M5 7h14v10H5zM9 7l1.5-2h3L15 7',
  Devices: 'M5 6h14v9H5zM9 18h6',
  Reports: 'M6 18V9m6 9V5m6 13v-6',
  KPIs: 'M5 19V9m5 10V5m5 14v-7m5 7V8',
  'KPI Management': 'M5 19V9m5 10V5m5 14v-7m5 7V8',
  'Project Managers': 'M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-7 8a7 7 0 0 1 14 0M17 8h4M19 6v4',
  'My Activity': 'M4 12h3l2-5 4 10 2-5h5',
  'All Tickets': 'M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z',
  'My Assigned Tickets': 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
};

function NavIcon({ name }: { name: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path
        d={icons[name] || icons.Dashboard}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission, primaryRole, isEmployeeOnly, isProjectManager } = useAuth();
  const { theme, toggle } = useTheme();

  const links = [
    ...(isEmployeeOnly ? [{ to: '/kpis', label: 'Dashboard' }] : []),
    ...adminLinks.filter((l) => {
      // Project Manager: only Dashboard, Projects, All Tickets, Employees, Task Planning.
      if (isProjectManager) {
        if (!projectManagerPaths.has(l.to)) return false;
        // All Tickets is tickets.assign for admins; PMs use tickets.read (view-only).
        if (l.to === '/support-desk') return hasPermission('tickets.read');
        return hasPermission(l.permission);
      }
      // Employees land on /kpis as home — hide duplicate KPI + monitoring home links.
      if (isEmployeeOnly && (l.to === '/home' || l.to === '/kpis')) return false;
      // Employees only see assigned tickets (not All Tickets).
      if (isEmployeeOnly && l.to === '/support-desk') return false;
      return hasPermission(l.permission);
    }),
    ...(isEmployeeOnly ? [{ to: '/activity', label: 'My Activity' }] : []),
  ];

  const initials = (user?.fullName || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const portalLabel = isEmployeeOnly
    ? 'Employee Portal'
    : isProjectManager
      ? 'Manager Portal'
      : primaryRole === 'SUPER_ADMIN'
        ? 'Super Admin'
        : 'Admin Console';

  return (
    <div className="app-shell min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="app-sidebar px-3 py-4 lg:sticky lg:top-0 lg:h-screen flex flex-col gap-4">
        <div className="px-2">
          <BrandLogo onDark />
          <div className="shell-portal-badge">{portalLabel}</div>
        </div>
        <nav className="shell-nav flex flex-col gap-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/home'}
              className={({ isActive }) =>
                `rounded-[10px] px-3 py-2.5 text-[13px] font-medium transition flex items-center gap-2.5 ${
                  isActive ? 'active-link' : ''
                }`
              }
            >
              <NavIcon name={link.label} />
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden lg:block px-2 text-[11px] leading-relaxed text-[var(--sidebar-muted)]">
          {isEmployeeOnly
            ? 'Tasks, projects, and your activity on the web. Desktop agent is optional for monitoring.'
            : isProjectManager
              ? 'View-only: Dashboard, Projects, All Tickets, Employees, and Task Planning.'
              : 'Admin console for employees, projects, tasks, and KPIs.'}
        </div>
      </aside>

      <div className="min-w-0 app-main">
        <header className="app-header sticky top-0 z-10 px-4 lg:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="user-avatar h-9 w-9 rounded-xl grid place-items-center text-xs font-bold shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="font-semibold truncate tracking-tight">{user?.fullName}</div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                {primaryRole.replaceAll('_', ' ')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost btn-sm" onClick={toggle} type="button">
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => void logout()} type="button">
              Logout
            </button>
          </div>
        </header>
        <main className="p-4 lg:p-6">{children}</main>
        <CheckInPrompt />
        <ActiveWorkGuard />
      </div>
    </div>
  );
}
