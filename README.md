# PMS – Project Management System

Standalone IT Project Management and Employee Monitoring System.

Independent of Gramik CRM and any other existing applications in this workspace.

## Stack

- **Web:** React + TypeScript + Vite + Tailwind CSS
- **API:** NestJS + Prisma + PostgreSQL + JWT/RBAC
- **Queues/cache:** Redis (BullMQ-ready)
- **Screenshots:** S3-compatible storage (MinIO locally)
- **Desktop agent:** Electron (Windows + macOS)

## Monorepo layout

```
PMS/
  apps/api        NestJS REST API (/api/v1)
  apps/web        Admin / employee portal
  apps/agent      Electron monitoring agent
  packages/shared Shared enums and permission maps
  docker-compose.yml
```

## Prerequisites

- Node.js 20+
- Docker Desktop (or compatible) for Postgres, Redis, MinIO — preferred local infra
- For agent builds: macOS for DMG, Windows for NSIS (or CI)

If Docker is unavailable, point `DATABASE_URL` / `REDIS_URL` / `S3_*` at any compatible local or remote services.

## Environment

```bash
cp .env.example .env
cp .env apps/api/.env
cp apps/web/.env.example apps/web/.env   # or use committed apps/web/.env template values
```

Do not commit real production secrets. `.env` is gitignored.

## Local development

```bash
# 1) Infrastructure
docker compose up -d

# 2) Install
npm install

# 3) Shared + DB
npm run build -w @pms/shared
npm run db:generate
cd apps/api && npx prisma migrate dev --name init && cd ../..
npm run db:seed

# 4) Run API + Web
npm run dev:api
npm run dev:web
```

Default seed admin (from `.env.example`):

- Email: `admin@pms.local`
- Password: `ChangeMeAdmin123!`

Web: http://localhost:5173  
API: http://localhost:4000/api/v1

## Desktop agent

```bash
npm run build -w @pms/agent
npm run dev:agent
```

Build installers:

```bash
npm run dist:mac -w @pms/agent
npm run dist:win -w @pms/agent
```

Agent behavior:

- Employee login + device enrollment
- Heartbeat every 60s
- Idle after 5 minutes
- Screenshots every 15 minutes during scheduled work hours only
- Never captures when locked
- Never collects keystrokes, passwords, clipboard, webcam, or microphone
- Visible monitoring indicator + required policy acknowledgement
- Encrypted local offline queue with sync on reconnect

## Core API map

### Auth
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/auth/me`

### Employees / Projects / Tasks / KPIs
- `GET|POST /api/v1/employees`
- `GET|PUT /api/v1/employees/:id`
- `GET|POST /api/v1/projects`
- `PUT /api/v1/projects/:id`
- `GET|POST /api/v1/kpis/definitions`
- `GET|POST /api/v1/kpis/assignments`
- `POST /api/v1/kpis/assignments/:id/progress`
- `POST /api/v1/kpis/assignments/:id/review`
- `GET /api/v1/kpis/checkins`
- `POST /api/v1/kpis/checkins/ask`
- `POST /api/v1/kpis/checkins/:id/answer`
- `GET /api/v1/kpis/dashboard/filters`
- `GET /api/v1/kpis/dashboard/overview` (default date preset: `today`, timezone Asia/Kolkata)
- `GET /api/v1/kpis/dashboard/summary`
- `GET /api/v1/kpis/dashboard/locations`
- `GET /api/v1/kpis/dashboard/employees`
- `GET /api/v1/kpis/dashboard/employees/:id`
- `GET /api/v1/kpis/dashboard/leaderboard`
- `GET /api/v1/kpis/dashboard/working-hours`
- `GET /api/v1/kpis/dashboard/tasks`
- `GET /api/v1/kpis/dashboard/tickets`
- `GET /api/v1/kpis/dashboard/export` (`format=csv|xlsx|pdf`)
- `GET|POST /api/v1/it/tasks`
- `GET|PUT /api/v1/it/tasks/:id`
- `POST /api/v1/it/tasks/:id/assign`
- `POST /api/v1/it/tasks/:id/status`
- `POST /api/v1/it/tasks/:id/timer/start`
- `POST /api/v1/it/tasks/:id/timer/stop`
- `POST /api/v1/it/tasks/:id/comments`

### Monitoring
- `GET /api/v1/dashboard/summary`
- `GET /api/v1/monitoring/dashboard`
- `GET /api/v1/monitoring/employees`
- `GET /api/v1/monitoring/employees/:id/timeline`
- `GET /api/v1/monitoring/screenshots`
- `GET /api/v1/monitoring/screenshots/:id/download`
- `GET /api/v1/monitoring/devices`
- `GET /api/v1/reports`
- `GET /api/v1/reports/export.csv`
- `GET /api/v1/reports/export.xlsx`

### Agent
- `POST /api/v1/agent/enroll`
- `GET /api/v1/agent/config`
- `POST /api/v1/agent/policy/accept`
- `POST /api/v1/agent/heartbeat`
- `POST /api/v1/agent/sessions/start|end`
- `POST /api/v1/agent/activity/batch`
- `POST /api/v1/agent/screenshots/presign|complete`
- `POST /api/v1/agent/pause|resume`

## Deployment notes

1. Provision managed PostgreSQL, Redis, and private S3-compatible bucket.
2. Set production secrets via environment variables (never hardcode).
3. Build API (`npm run build -w @pms/api`) and run `node dist/main` behind HTTPS reverse proxy.
4. Build web (`npm run build -w @pms/web`) and serve `apps/web/dist` via CDN/nginx.
5. Distribute signed Electron installers for Windows/macOS.
6. Run `prisma migrate deploy` on release; seed only for bootstrap environments.

## Security notes

- bcrypt password hashing
- JWT access + refresh token rotation/revocation
- RBAC permission guards
- Device JWT for agent endpoints
- Private screenshot objects + short-lived signed URLs + access audit
- Rate limiting enabled globally
- Active/idle metrics are activity indicators, not definitive productivity proof

## Completed vs pending

See `docs/STATUS.md`.
