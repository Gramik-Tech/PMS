import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { AppShell } from '../components/AppShell';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { EmployeesPage } from '../features/employees/EmployeesPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { TasksPage } from '../features/tasks/TasksPage';
import { ActivityPage } from '../features/activity/ActivityPage';
import { MonitoringPage } from '../features/monitoring/MonitoringPage';
import { ScreenshotsPage } from '../features/monitoring/ScreenshotsPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { KpisPage } from '../features/kpis/KpisPage';
import { DevicesPage } from '../features/monitoring/DevicesPage';
import { SupportLandingPage } from '../features/support/SupportLandingPage';
import { CreateTicketPage } from '../features/support/CreateTicketPage';
import { OpenTicketsPage } from '../features/support/OpenTicketsPage';

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center text-[var(--text-muted)]">
        Loading PMS…
      </div>
    );
  }
  if (!user) return <Navigate to="/support" replace />;
  return <>{children}</>;
}

function HomeRoute() {
  const { isEmployeeOnly } = useAuth();
  if (isEmployeeOnly) return <Navigate to="/tasks" replace />;
  return <DashboardPage />;
}

export function App() {
  return (
    <Routes>
      <Route path="/support" element={<SupportLandingPage />} />
      <Route path="/support/create" element={<CreateTicketPage />} />
      <Route path="/support/open" element={<OpenTicketsPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/*"
        element={
          <Protected>
            <AppShell>
              <Routes>
                <Route path="/" element={<HomeRoute />} />
                <Route path="/employees" element={<EmployeesPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/kpis" element={<KpisPage />} />
                <Route path="/activity" element={<ActivityPage />} />
                <Route path="/monitoring" element={<MonitoringPage />} />
                <Route path="/screenshots" element={<ScreenshotsPage />} />
                <Route path="/devices" element={<DevicesPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </Protected>
        }
      />
    </Routes>
  );
}
