# PMS delivery status

## Completed

### Phase 1 – Foundation
- Standalone monorepo under `PMS/`
- Docker Compose for Postgres, Redis, MinIO
- NestJS API bootstrap with validation, rate limiting, exception filter
- Prisma schema for identity, org, tasks, monitoring, notifications, audit
- JWT auth (login/logout/refresh/me) + RBAC permissions seed
- React dashboard shell with light/dark mode and live `/dashboard/summary`

### Phase 2 – Core PMS
- Employee CRUD APIs + UI
- Project CRUD APIs + UI
- Task CRUD, assign, status, comments, list + Kanban UI
- Task timer start/stop with overlapping-timer prevention
- Notifications list/mark-read APIs

### Phase 3 – Monitoring backend
- Agent enroll, config, policy accept
- Heartbeat, sessions, activity batch
- Screenshot presign/complete + signed download with access audit
- Monitoring dashboard, employee presence, timeline, devices APIs
- Default monitoring policy seed

### Phase 4 – Desktop agent
- Electron TypeScript agent (Windows/macOS targets)
- Login/device pairing, visible indicator, policy acknowledgement
- Heartbeat, idle/locked/pause presence, work-hours gate
- Screenshot capture via desktopCapturer (skip locked / outside hours / paused)
- Encrypted offline queue + flush on reconnect
- electron-builder scripts for macOS DMG and Windows NSIS

### Phase 5 – Reports & production docs
- Daily/weekly/monthly analytics endpoint
- CSV and Excel export endpoints + web export actions
- README with setup, API map, agent build, deployment notes
- `.env.example` without real infrastructure credentials

### KPI management
- KPI library, employee assignments, progress, scoring, and manager review
- Periodic “What are you doing?” check-ins with project, task, and KPI updates

### KPI & Employee Performance Dashboard (`/kpis`)
- Shared read-only performance dashboard for all authenticated roles with `kpi.read` (employees, PMs, admins)
- Default date filter: Today (Asia/Kolkata); presets + custom range
- Global filters: location (drives employee dropdown), department, project, task/ticket status
- Summary cards, location performance, employee table, leaderboards, working hours, tasks, tickets
- Working hours from `ItTaskWorkSession` with overlap merge; expected hours from `workSchedule` (no hardcoded 8h)
- Auto-refresh every 60s (paused when tab hidden); CSV / Excel / PDF exports
- Existing KPI Library, assignments, and Check-ins preserved as tabs
- Non-destructive index migration `20261211234500_kpi_dashboard_indexes`

## Pending / follow-ups
- Calendar task view polish
- Task attachment binary upload UI (metadata model exists)
- BullMQ workers for screenshot retention purge and daily summary rollups
- End-to-end installer signing / notarization
- Automated integration test suite and CI pipeline
- Production hardening pass (CSP headers, WAF, secret manager wiring)
