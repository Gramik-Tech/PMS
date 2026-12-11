import { NavLink } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

const adminLinks = [
  { to: '/home', label: 'Dashboard', permission: 'monitoring.read' },
  { to: '/employees', label: 'Employees', permission: 'employees.read' },
  { to: '/project-managers', label: 'Project Managers', permission: 'employees.write' },
  { to: '/projects', label: 'Projects', permission: 'projects.read' },
  { to: '/tasks', label: 'Tasks', permission: 'tasks.read' },
  { to: '/monitoring', label: 'Monitoring', permission: 'monitoring.read' },
  { to: '/screenshots', label: 'Screenshots', permission: 'screenshots.read' },
  { to: '/devices', label: 'Devices', permission: 'devices.read' },
  { to: '/reports', label: 'Reports', permission: 'monitoring.reports' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, hasPermission, primaryRole, isEmployeeOnly, isProjectManager } = useAuth();
  const { theme, toggle } = useTheme();

  const links = [
    ...adminLinks.filter((l) => hasPermission(l.permission)),
    ...(isEmployeeOnly
      ? [
          { to: '/screenshots', label: 'Screenshots' },
          { to: '/activity', label: 'My Activity' },
        ]
      : []),
  ];

  const portalLabel = isEmployeeOnly
    ? 'Employee Portal'
    : isProjectManager
      ? 'Manager Portal'
      : 'Admin Console';

  return (
    <div className="min-h-screen grid lg:grid-cols-[240px_1fr]">
      <aside className="bg-[var(--bg-sidebar)] text-white px-4 py-5 flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}gramik-logo.png`} alt="Gramik" className="h-9 w-auto brightness-0 invert" />
          <div>
            <div className="brand-serif text-xl tracking-tight">Gramik PMS</div>
            <div className="text-xs text-white/60 mt-0.5">{portalLabel}</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/home'}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm transition ${
                  isActive
                    ? 'bg-white/12 text-white'
                    : 'text-white/70 hover:bg-white/8 hover:text-white'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto text-xs text-white/50">
          {isEmployeeOnly
            ? 'Tasks, projects, and your activity on the web. Desktop agent is optional for monitoring.'
            : isProjectManager
              ? 'Read-only view of projects assigned to you as manager.'
              : 'Admin console for projects, monitoring, and screenshots.'}
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-10 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_85%,transparent)] backdrop-blur px-5 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm text-[var(--text-muted)]">{primaryRole.replaceAll('_', ' ')}</div>
            <div className="font-semibold">{user?.fullName}</div>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost" onClick={toggle}>
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
            <button className="btn btn-ghost" onClick={() => void logout()}>
              Logout
            </button>
          </div>
        </header>
        <main className="p-5 lg:p-7">{children}</main>
      </div>
    </div>
  );
}
