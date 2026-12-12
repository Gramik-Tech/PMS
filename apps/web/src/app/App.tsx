import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { AppShell } from '../components/AppShell';
import { LoginPage } from '../features/auth/LoginPage';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { EmployeesPage } from '../features/employees/EmployeesPage';
import { EmployeeFormPage } from '../features/employees/EmployeeFormPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { TasksPage } from '../features/tasks/TasksPage';
import { ActivityPage } from '../features/activity/ActivityPage';
import { MonitoringPage } from '../features/monitoring/MonitoringPage';
import { ScreenshotsPage } from '../features/monitoring/ScreenshotsPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { KpisPage } from '../features/kpis/KpisPage';
import { DevicesPage } from '../features/monitoring/DevicesPage';
import { ProjectManagersPage } from '../features/managers/ProjectManagersPage';
import { SupportLandingPage } from '../features/support/SupportLandingPage';
import { CreateTicketPage } from '../features/support/CreateTicketPage';
import { OpenTicketsPage } from '../features/support/OpenTicketsPage';
import { HelpFaqPage } from '../features/support/HelpFaqPage';
import { IncomingGuestCallOverlay } from '../features/support/IncomingGuestCallOverlay';
import { StaffSupportPage } from '../features/support/StaffSupportPage';
import { AutomatedReportsPage } from '../features/settings/AutomatedReportsPage';

function AuthLoading() {
  return (
    <div className="auth-loading" role="status" aria-live="polite">
      <div className="auth-loading-brand">
        <div className="page-loading-spinner" aria-hidden />
        <span>Loading PMS…</span>
      </div>
    </div>
  );
}

function Protected({
  children,
  allowPasswordChange = false,
}: {
  children: React.ReactNode;
  allowPasswordChange?: boolean;
}) {
  const { user, loading } = useAuth();
  if (loading) return <AuthLoading />;
  if (!user) return <Navigate to="/" replace />;
  if (user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  return <>{children}</>;
}

function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const { hasPermission, homePath } = useAuth();
  if (!hasPermission(permission)) return <Navigate to={homePath} replace />;
  return <>{children}</>;
}

function ScreenshotsRoute() {
  const { isEmployeeOnly, homePath } = useAuth();
  if (isEmployeeOnly) return <Navigate to={homePath} replace />;
  return (
    <RequirePermission permission="screenshots.read">
      <ScreenshotsPage />
    </RequirePermission>
  );
}

function PublicHome() {
  const { user, loading, homePath } = useAuth();
  // Keep the approved Support Desk visible while auth resolves — no "Loading PMS…" flash.
  if (loading) return <SupportLandingPage />;
  if (user?.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (user) return <Navigate to={homePath} replace />;
  return <SupportLandingPage />;
}

function HomeFallback() {
  const { homePath } = useAuth();
  return <Navigate to={homePath} replace />;
}

const PM_ALLOWED_EXACT = new Set([
  '/home',
  '/projects',
  '/support-desk',
  '/employees',
  '/tasks',
]);

/** Project Managers may only open the view-only portal routes. */
function ProjectManagerRouteGuard({ children }: { children: React.ReactNode }) {
  const { isProjectManager, homePath } = useAuth();
  const { pathname } = useLocation();
  if (isProjectManager && !PM_ALLOWED_EXACT.has(pathname)) {
    return <Navigate to={homePath} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <>
    <IncomingGuestCallOverlay />
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/create" element={<CreateTicketPage />} />
      <Route path="/open" element={<OpenTicketsPage />} />
      <Route path="/help" element={<HelpFaqPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <Protected allowPasswordChange>
            <ChangePasswordPage />
          </Protected>
        }
      />
      <Route path="/support" element={<Navigate to="/" replace />} />
      <Route path="/support/create" element={<Navigate to="/create" replace />} />
      <Route path="/support/open" element={<Navigate to="/open" replace />} />
      <Route path="/support/help" element={<Navigate to="/help" replace />} />
      <Route
        path="/*"
        element={
          <Protected>
            <AppShell>
              <ProjectManagerRouteGuard>
              <Routes>
                <Route
                  path="/home"
                  element={
                    <RequirePermission permission="tasks.read">
                      <DashboardPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/employees"
                  element={
                    <RequirePermission permission="employees.read">
                      <EmployeesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/employees/new"
                  element={
                    <RequirePermission permission="employees.write">
                      <EmployeeFormPage mode="create" />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/employees/:id/edit"
                  element={
                    <RequirePermission permission="employees.write">
                      <EmployeeFormPage mode="edit" />
                    </RequirePermission>
                  }
                />
                <Route path="/project-managers" element={<ProjectManagersPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/tasks" element={<TasksPage mode="all" />} />
                <Route
                  path="/my-tasks"
                  element={
                    <RequirePermission permission="tasks.read">
                      <TasksPage mode="mine" />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/support-desk"
                  element={
                    <RequirePermission permission="tickets.read">
                      <StaffSupportPage mode="all" />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/support-desk/assigned"
                  element={
                    <RequirePermission permission="tickets.read">
                      <StaffSupportPage mode="assigned" />
                    </RequirePermission>
                  }
                />
                <Route path="/kpis" element={<KpisPage />} />
                <Route path="/activity" element={<ActivityPage />} />
                <Route
                  path="/monitoring"
                  element={
                    <RequirePermission permission="monitoring.employees">
                      <MonitoringPage />
                    </RequirePermission>
                  }
                />
                <Route path="/screenshots" element={<ScreenshotsRoute />} />
                <Route
                  path="/devices"
                  element={
                    <RequirePermission permission="devices.read">
                      <DevicesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <RequirePermission permission="monitoring.reports">
                      <ReportsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/automated-reports"
                  element={
                    <RequirePermission permission="settings.write">
                      <AutomatedReportsPage />
                    </RequirePermission>
                  }
                />
                <Route path="*" element={<HomeFallback />} />
              </Routes>
              </ProjectManagerRouteGuard>
            </AppShell>
          </Protected>
        }
      />
    </Routes>
    </>
  );
}
