import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { IncomingStaffCallOverlay } from '../features/support/IncomingStaffCallOverlay';
import { ActiveWorkGuard } from './ActiveWorkGuard';
import { HeaderWorkControl } from './HeaderWorkControl';
import { NotificationBell } from './NotificationBell';
import { NotifyPermissionPrompt } from './NotifyPermissionPrompt';
import { CheckInPrompt } from '../features/kpis/CheckInPrompt';
import { useAuth } from '../lib/auth';
import { roleLabel } from '../lib/roleLabels';
import { useTheme } from '../lib/theme';

type NavItem = {
  to: string;
  label: string;
  permission: string;
  group: 'overview' | 'work' | 'people' | 'support' | 'insights' | 'system';
};

const adminLinks: NavItem[] = [
  { to: '/home', label: 'Dashboard', permission: 'tasks.read', group: 'overview' },
  { to: '/projects', label: 'Projects', permission: 'projects.read', group: 'work' },
  { to: '/tasks', label: 'Task Planning', permission: 'tasks.read', group: 'work' },
  { to: '/my-tasks', label: 'My Tasks', permission: 'tasks.read', group: 'work' },
  { to: '/employees', label: 'Employees', permission: 'employees.read', group: 'people' },
  {
    to: '/project-managers',
    label: 'Project Managers',
    permission: 'employees.write',
    group: 'people',
  },
  { to: '/support-desk', label: 'All Tickets', permission: 'tickets.assign', group: 'support' },
  {
    to: '/support-desk/assigned',
    label: 'My Assigned Tickets',
    permission: 'tickets.read',
    group: 'support',
  },
  { to: '/kpis', label: 'KPI Management', permission: 'kpi.read', group: 'insights' },
  { to: '/reports', label: 'Reports', permission: 'monitoring.reports', group: 'insights' },
  {
    to: '/automated-reports',
    label: 'Automated Reports',
    permission: 'settings.write',
    group: 'system',
  },
  {
    to: '/monitoring',
    label: 'Monitoring',
    permission: 'monitoring.employees',
    group: 'system',
  },
  { to: '/screenshots', label: 'Screenshots', permission: 'screenshots.read', group: 'system' },
  { to: '/devices', label: 'Devices', permission: 'devices.read', group: 'system' },
];

/** Project Manager portal: these menus only, all view-only. */
const projectManagerPaths = new Set([
  '/home',
  '/projects',
  '/support-desk',
  '/employees',
  '/tasks',
]);

const GROUP_LABELS: Record<NavItem['group'], string> = {
  overview: 'Overview',
  work: 'Work',
  people: 'People',
  support: 'Support',
  insights: 'Insights',
  system: 'System',
};

const GROUP_ORDER: NavItem['group'][] = [
  'overview',
  'work',
  'people',
  'support',
  'insights',
  'system',
];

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
  'Automated Reports':
    'M4 4h16v4H4zM4 10h10v10H4zM16 10h4v4h-4zM16 16h4v4h-4z',
  KPIs: 'M5 19V9m5 10V5m5 14v-7m5 7V8',
  'KPI Management': 'M5 19V9m5 10V5m5 14v-7m5 7V8',
  'Project Managers': 'M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-7 8a7 7 0 0 1 14 0M17 8h4M19 6v4',
  'My Activity': 'M4 12h3l2-5 4 10 2-5h5',
  'All Tickets':
    'M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z',
  'My Assigned Tickets':
    'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
};

function NavIcon({ name }: { name: string }) {
  return (
    <span className="nav-icon-wrap">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d={icons[name] || icons.Dashboard}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function ThemeIcon({ theme }: { theme: 'light' | 'dark' }) {
  if (theme === 'light') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M21 14.5A7.5 7.5 0 1 1 9.5 3 6 6 0 0 0 21 14.5z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      {open ? (
        <path
          d="M6 6l12 12M18 6L6 18"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M4 7h16M4 12h16M4 17h16"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission, primaryRole, isEmployeeOnly, isProjectManager } =
    useAuth();
  const isSuperAdmin = Boolean(user?.roles?.includes('SUPER_ADMIN'));
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const links = useMemo(() => {
    const filtered = adminLinks.filter((l) => {
      // Automated Reports: Super Admin (global) or department Admin (own dept).
      if (l.to === '/automated-reports') {
        const isDeptAdmin =
          Boolean(user?.roles?.includes('ADMIN')) && !isSuperAdmin;
        if (!isSuperAdmin && !isDeptAdmin) return false;
      }
      if (isProjectManager) {
        if (!projectManagerPaths.has(l.to)) return false;
        if (l.to === '/support-desk') return hasPermission('tickets.read');
        return hasPermission(l.permission);
      }
      if (isEmployeeOnly && l.to === '/support-desk') return false;
      return hasPermission(l.permission);
    });

    const withActivity = isEmployeeOnly
      ? [
          ...filtered,
          {
            to: '/activity',
            label: 'My Activity',
            permission: 'tasks.read',
            group: 'insights' as const,
          },
        ]
      : filtered;

    return withActivity;
  }, [hasPermission, isEmployeeOnly, isProjectManager, isSuperAdmin, user?.roles]);

  const grouped = useMemo(() => {
    return GROUP_ORDER.map((group) => ({
      group,
      label: GROUP_LABELS[group],
      items: links.filter((l) => l.group === group),
    })).filter((g) => g.items.length > 0);
  }, [links]);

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
      : primaryRole === 'SUPER_ADMIN' || primaryRole === 'ADMIN'
        ? roleLabel(primaryRole)
        : 'Admin Console';

  const footerCopy = isEmployeeOnly
    ? 'Tasks, projects, and your activity on the web.'
    : isProjectManager
      ? 'View-only access to dashboard, projects, tickets, employees, and planning.'
      : 'Enterprise console for workforce, projects, and performance.';

  function renderNav(onNavigate?: () => void) {
    return (
      <nav className="shell-nav flex flex-col gap-0.5 overflow-y-auto pr-0.5" aria-label="Main">
        {grouped.map((g) => (
          <div key={g.group} className="shell-nav-group">
            <div className="shell-nav-label">{g.label}</div>
            {g.items.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/home'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition flex items-center gap-2.5 ${
                    isActive ? 'active-link' : ''
                  }`
                }
              >
                <NavIcon name={link.label} />
                <span className="truncate">{link.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className="app-shell min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="app-sidebar hidden lg:flex px-3 py-4 sticky top-0 h-screen flex-col gap-4">
        <div className="px-2 shrink-0">
          <BrandLogo onDark />
          <div className="shell-portal-badge">{portalLabel}</div>
        </div>
        {renderNav()}
        <div className="mt-auto px-2 pt-2 text-[11px] leading-relaxed text-[var(--sidebar-muted)] border-t border-[var(--sidebar-border)]">
          <div className="pt-3">{footerCopy}</div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <button
          type="button"
          className="shell-mobile-backdrop lg:hidden"
          aria-label="Close menu"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
      <aside
        className={`app-sidebar shell-mobile-drawer lg:hidden flex flex-col gap-4 px-3 py-4 ${
          mobileOpen ? 'is-open' : ''
        }`}
        aria-hidden={!mobileOpen}
      >
        <div className="px-2 flex items-start justify-between gap-2">
          <div>
            <BrandLogo onDark />
            <div className="shell-portal-badge">{portalLabel}</div>
          </div>
          <button
            type="button"
            className="header-icon-btn !bg-transparent !border-[var(--sidebar-border)] !text-white"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <MenuIcon open />
          </button>
        </div>
        {renderNav(() => setMobileOpen(false))}
      </aside>

      <div className="min-w-0 app-main flex flex-col">
        <header className="app-header sticky top-0 z-30 px-4 lg:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              className="header-icon-btn lg:hidden shrink-0"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <MenuIcon open={false} />
            </button>
            <div className="user-avatar h-9 w-9 rounded-xl grid place-items-center text-xs font-bold shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="font-semibold truncate tracking-tight text-[0.92rem]">
                {user?.fullName}
              </div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)] truncate">
                {roleLabel(primaryRole)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <HeaderWorkControl />
            <NotificationBell />
            <button
              className="header-icon-btn"
              onClick={toggle}
              type="button"
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Dark mode' : 'Light mode'}
            >
              <ThemeIcon theme={theme} />
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => void logout()} type="button">
              Logout
            </button>
          </div>
        </header>
        <main className="p-4 lg:p-6 flex-1">
          <div className="app-main-inner">{children}</div>
        </main>
        <CheckInPrompt />
        <NotifyPermissionPrompt />
        <ActiveWorkGuard />
        <IncomingStaffCallOverlay />
      </div>
    </div>
  );
}
