const DASHBOARD_URL = 'https://ticket.gramik.in/';
const LOGO_URL = 'https://ticket.gramik.in/gramik-logo-light.png';
const LOGO_DARK_URL = 'https://ticket.gramik.in/gramik-logo.png';
const BRAND = '#134a39';
const BRAND_SOFT = '#eff7f3';
const BORDER = '#e5e7eb';

const STATUS_COLORS: Record<string, string> = {
  WORKING_TASK: '#16a34a',
  WORKING: '#16a34a',
  COMPLETED: '#16a34a',
  'All Completed': '#16a34a',
  ASSIGNED: '#d97706',
  Assigned: '#d97706',
  FREE: '#2563eb',
  'Free for Task': '#2563eb',
  WORKING_TICKET: '#7c3aed',
  'On Ticket': '#7c3aed',
  ON_BREAK: '#6b7280',
  'On Break': '#6b7280',
  ON_LEAVE: '#ea580c',
  'On Leave': '#ea580c',
  Overdue: '#dc2626',
};

function esc(v: unknown) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function fmtDate(iso?: string | Date | null) {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtHours(h?: number | null) {
  if (h == null || Number.isNaN(h)) return '—';
  return `${Math.round(h * 10) / 10}h`;
}

/** Format locked seconds as 02h 30m (never cumulative decimal hours). */
export function formatLockedDuration(sec?: number | null) {
  const total = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

function kpiCard(label: string, value: string | number, accent = BRAND) {
  return `
    <td style="width:25%;padding:6px;vertical-align:top">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${BORDER};border-radius:12px">
        <tr>
          <td style="padding:14px 12px;border-top:3px solid ${accent}">
            <div style="font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;font-weight:600">${esc(label)}</div>
            <div style="font-size:22px;font-weight:700;color:${BRAND};margin-top:6px">${esc(value)}</div>
          </td>
        </tr>
      </table>
    </td>`;
}

function kpiRow(cards: { label: string; value: string | number; accent?: string }[]) {
  const chunks: string[] = [];
  for (let i = 0; i < cards.length; i += 4) {
    const slice = cards.slice(i, i + 4);
    while (slice.length < 4) slice.push({ label: '', value: '' });
    chunks.push(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:4px">
        <tr>
          ${slice
            .map((c) =>
              c.label
                ? kpiCard(c.label, c.value, c.accent)
                : `<td style="width:25%;padding:6px"></td>`,
            )
            .join('')}
        </tr>
      </table>`);
  }
  return chunks.join('');
}

/** Compact summary cards for the redesigned evening report (4-up rows, reference style). */
function summaryCard(
  label: string,
  value: string | number,
  accent = BRAND,
  icon = '•',
) {
  return `
    <td width="25%" style="padding:4px;vertical-align:top">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${BORDER};border-radius:12px;box-shadow:0 1px 2px rgba(19,74,57,.04)">
        <tr>
          <td style="padding:12px 10px;text-align:center">
            <div style="width:28px;height:28px;line-height:28px;margin:0 auto 6px;border-radius:999px;background:${accent}18;color:${accent};font-size:14px;font-weight:700">${esc(icon)}</div>
            <div style="font-size:18px;font-weight:700;color:${BRAND};line-height:1.2">${esc(value)}</div>
            <div style="font-size:10px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:#6b7280;margin-top:4px">${esc(label)}</div>
          </td>
        </tr>
      </table>
    </td>`;
}

function summaryCards(
  cards: { label: string; value: string | number; accent?: string; icon?: string }[],
) {
  const chunks: string[] = [];
  for (let i = 0; i < cards.length; i += 4) {
    const slice = cards.slice(i, i + 4);
    while (slice.length < 4) slice.push({ label: '', value: '' });
    chunks.push(`
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 2px">
        <tr>
          ${slice
            .map((c) =>
              c.label
                ? summaryCard(c.label, c.value, c.accent, c.icon)
                : `<td width="25%" style="padding:4px"></td>`,
            )
            .join('')}
        </tr>
      </table>`);
  }
  return chunks.join('');
}

function statusPill(label: string) {
  const color = STATUS_COLORS[label] || '#6b7280';
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${color}22;color:${color};font-size:12px;font-weight:600">${esc(label)}</span>`;
}

function statusBadge(kind: EveningStatusKind, label: string) {
  const map: Record<EveningStatusKind, { bg: string; fg: string; icon: string }> = {
    completed: { bg: '#dcfce7', fg: '#15803d', icon: '✓' },
    closed: { bg: '#dcfce7', fg: '#15803d', icon: '✓' },
    progress: { bg: '#dbeafe', fg: '#1d4ed8', icon: '↻' },
    pending: { bg: '#ffedd5', fg: '#c2410c', icon: '•' },
    overdue: { bg: '#fee2e2', fg: '#b91c1c', icon: '!' },
  };
  const c = map[kind] || map.pending;
  return `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${c.bg};color:${c.fg};font-size:11px;font-weight:700;white-space:nowrap">${c.icon} ${esc(label)}</span>`;
}

/** Reference-style evening email shell: white header, logo left, title center, green date box. */
function eveningShell(opts: {
  title: string;
  subtitle: string;
  dateLabel: string;
  generatedAt: string;
  body: string;
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#eef2f0;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f0;padding:20px 10px">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:980px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ${BORDER};box-shadow:0 8px 24px rgba(19,74,57,.06)">
          <tr>
            <td style="background:#ffffff;padding:22px 24px 18px;border-bottom:1px solid ${BORDER}">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="140" style="vertical-align:middle">
                    <img src="${LOGO_DARK_URL}" alt="Gramik" width="118" style="display:block;height:auto;max-width:118px" />
                  </td>
                  <td style="vertical-align:middle;text-align:center;padding:0 12px">
                    <div style="font-size:20px;font-weight:700;color:${BRAND};letter-spacing:-0.02em;line-height:1.25">${esc(opts.title)}</div>
                    <div style="margin-top:6px;font-size:12px;color:#6b7280">${esc(opts.subtitle)}</div>
                  </td>
                  <td width="160" align="right" style="vertical-align:middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;background:${BRAND};border-radius:12px">
                      <tr>
                        <td style="padding:10px 12px;color:#fff;text-align:center">
                          <div style="font-size:10px;opacity:.85;text-transform:uppercase;letter-spacing:.04em">Report Date</div>
                          <div style="font-size:15px;font-weight:700;margin-top:3px">${esc(opts.dateLabel)}</div>
                          <div style="margin-top:4px;font-size:10px;opacity:.8">Automated Daily Report</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 18px 8px">${opts.body}</td>
          </tr>
          <tr>
            <td style="padding:10px 18px 8px;text-align:center">
              <a href="${DASHBOARD_URL}" style="display:inline-block;background:${BRAND};color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 20px;border-radius:999px">View Live Dashboard</a>
            </td>
          </tr>
          <tr>
            <td style="background:${BRAND_SOFT};padding:14px 18px;border-top:1px solid #d1e7dd;text-align:center">
              <div style="font-size:12px;color:#4b5563">This is an automated daily report from the Gramik PMS / Ticket System.</div>
              <div style="margin-top:4px;font-size:11px;color:#9ca3af">Generated ${esc(opts.generatedAt)} IST · Asia/Kolkata</div>
            </td>
          </tr>
          <tr>
            <td style="height:8px;background:linear-gradient(90deg,#0f3d2e,#1f6b52,#134a39)"></td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function avatar(name: string) {
  return `<span style="display:inline-block;width:28px;height:28px;border-radius:999px;background:${BRAND};color:#fff;font-size:11px;font-weight:700;line-height:28px;text-align:center;vertical-align:middle">${esc(initials(name))}</span>`;
}

function shell(opts: {
  title: string;
  subtitle: string;
  dateLabel: string;
  generatedAt: string;
  body: string;
  footerNote?: string;
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ${BORDER}">
          <tr>
            <td style="background:linear-gradient(135deg,#0f3d2e 0%,#134a39 45%,#1f6b52 100%);padding:28px 28px 24px;color:#fff">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:top">
                    <img src="${LOGO_URL}" alt="Gramik" width="120" style="display:block;height:auto;max-width:120px;margin-bottom:14px" />
                    <div style="font-size:22px;font-weight:700;letter-spacing:-0.02em">${esc(opts.title)}</div>
                    <div style="margin-top:6px;font-size:14px;opacity:.9">${esc(opts.subtitle)}</div>
                  </td>
                  <td align="right" style="vertical-align:top;white-space:nowrap">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);border-radius:12px">
                      <tr>
                        <td style="padding:10px 14px;text-align:right">
                          <div style="font-size:11px;opacity:.85;text-transform:uppercase;letter-spacing:.04em">Report Date</div>
                          <div style="font-size:16px;font-weight:700;margin-top:4px">${esc(opts.dateLabel)}</div>
                          <div style="margin-top:6px;font-size:11px;opacity:.85">Automated Daily Report</div>
                          <div style="margin-top:2px;font-size:11px;opacity:.75">Generated ${esc(opts.generatedAt)} IST</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 20px 8px">${opts.body}</td>
          </tr>
          <tr>
            <td style="padding:8px 20px 28px" align="center">
              <a href="${DASHBOARD_URL}" style="display:inline-block;background:${BRAND};color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px">View Live Dashboard</a>
              <div style="margin-top:16px;font-size:12px;color:#9ca3af">${esc(opts.footerNote || 'This is an automated daily report from the Gramik PMS / Ticket System.')}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export type MorningRow = {
  fullName: string;
  designation?: string | null;
  locationLabel?: string | null;
  project?: string | null;
  taskTitle?: string | null;
  priority?: string | null;
  startDate?: string | Date | null;
  dueDate?: string | Date | null;
  estimatedHours?: number | null;
  status?: string | null;
  highlightFree?: boolean;
};

export function buildMorningHtml(input: {
  teamLabel?: string;
  dateLabel: string;
  generatedAt: string;
  kpis: { label: string; value: string | number; accent?: string }[];
  rows: MorningRow[];
}) {
  const teamLabel = input.teamLabel?.trim() || 'IT Team';
  const workforce = teamLabel.replace(/\s+Team$/i, '') || 'IT';
  const body = `
    <div style="font-size:16px;font-weight:700;color:${BRAND};margin:0 0 12px">Today's Work Planning</div>
    ${kpiRow(input.kpis)}
    <div style="font-size:14px;font-weight:700;color:${BRAND};margin:18px 0 10px">Employee-wise assignments</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
      <thead>
        <tr style="background:${BRAND_SOFT};color:${BRAND}">
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Employee</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Designation</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Location</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Project</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Task</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Priority</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Start</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Expected</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Est. Hrs</th>
          <th align="left" style="padding:10px 8px;border-bottom:1px solid #d1e7dd">Status</th>
        </tr>
      </thead>
      <tbody>
        ${input.rows
          .map((r) => {
            const bg = r.highlightFree ? '#eff6ff' : '#fff';
            return `<tr style="background:${bg}">
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${avatar(r.fullName)} <strong style="margin-left:6px">${esc(r.fullName)}</strong>${r.highlightFree ? ' <span style="color:#2563eb;font-size:11px">(available · no task)</span>' : ''}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(r.designation || '—')}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(r.locationLabel || '—')}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(r.project || '—')}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(r.taskTitle || '—')}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(r.priority || '—')}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(fmtDate(r.startDate))}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(fmtDate(r.dueDate))}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${esc(fmtHours(r.estimatedHours))}</td>
              <td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${statusPill(r.status || '—')}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>`;

  return shell({
    title: `Gramik ${teamLabel} | Today's Work Planning`,
    subtitle: `Morning planning report for the ${workforce} workforce`,
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}

export type EveningStatusKind = 'completed' | 'closed' | 'progress' | 'pending' | 'overdue';

export type EveningTaskRow = {
  id: string;
  code: string;
  title: string;
  description: string;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  statusLabel: string;
  statusKind: EveningStatusKind;
  takenSec: number;
  url: string;
};

export type EveningTicketRow = {
  id: string;
  code: string;
  subject: string;
  requestedBy: string;
  statusLabel: string;
  statusKind: EveningStatusKind;
  takenSec: number;
  url: string;
};

export type EveningDayStatus = 'LEAVE' | 'FREE_FROM_TASK' | 'WORKING';

export type EveningEmployeeSection = {
  id: string;
  fullName: string;
  employeeCode: string;
  designation?: string | null;
  email?: string | null;
  dayStatus: EveningDayStatus;
  taskCount: number;
  ticketCount: number;
  taskLockedSec: number;
  ticketLockedSec: number;
  totalLockedSec: number;
  /** Same as total locked timer time for the day (dashboard “working hours”). */
  workingSec: number;
  /** Cumulative free-from-task seconds for the day. */
  freeFromTaskSec: number;
  expectedHours: number;
  remainingHours: number;
  tasks: EveningTaskRow[];
  tickets: EveningTicketRow[];
};

function emptyState(message: string, cols = 8) {
  return `<tr><td colspan="${cols}" style="padding:16px 12px;text-align:center;color:#6b7280;font-size:12px;background:#fafafa">${esc(message)}</td></tr>`;
}

function employeeHoursSummary(emp: EveningEmployeeSection) {
  const items = [
    { label: 'Lock Time', value: formatLockedDuration(emp.totalLockedSec) },
    { label: 'Working Time', value: formatLockedDuration(emp.workingSec) },
    { label: 'Free From Task', value: formatLockedDuration(emp.freeFromTaskSec) },
    { label: 'Task Lock', value: formatLockedDuration(emp.taskLockedSec) },
    { label: 'Ticket Lock', value: formatLockedDuration(emp.ticketLockedSec) },
    { label: 'Expected', value: formatLockedDuration(Math.round(emp.expectedHours * 3600)) },
  ];
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background:${BRAND_SOFT};border:1px solid #d1e7dd;border-radius:10px">
      <tr>
        <td style="padding:12px 14px">
          <div style="font-size:12px;font-weight:700;color:${BRAND};margin-bottom:8px">Employee Working Hours Summary</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              ${items
                .map(
                  (it) => `
                <td style="padding:4px 6px;vertical-align:top;width:16.6%">
                  <div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.03em;font-weight:600">${esc(it.label)}</div>
                  <div style="font-size:14px;font-weight:700;color:${BRAND};margin-top:3px">${esc(it.value)}</div>
                </td>`,
                )
                .join('')}
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
}

function dayStatusBadge(status: EveningDayStatus) {
  if (status === 'LEAVE') {
    return `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#ffedd5;color:#c2410c;font-size:12px;font-weight:700;vertical-align:middle">Leave</span>`;
  }
  if (status === 'FREE_FROM_TASK') {
    return `<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:12px;font-weight:700;vertical-align:middle">Free from Task</span>`;
  }
  return '';
}

function employeeSectionHtml(emp: EveningEmployeeSection, index: number) {
  const taskEmptyMessage =
    emp.dayStatus === 'LEAVE'
      ? 'On Leave — no tasks today.'
      : emp.dayStatus === 'FREE_FROM_TASK'
        ? 'Free from Task — no task work locked today.'
        : 'No tasks assigned or worked today.';
  const ticketEmptyMessage =
    emp.dayStatus === 'LEAVE'
      ? 'On Leave — no tickets today.'
      : 'No tickets assigned or worked today.';

  const taskRows =
    emp.tasks.length === 0
      ? emptyState(taskEmptyMessage)
      : emp.tasks
          .map((t, i) => {
            const code = t.url
              ? `<a href="${esc(t.url)}" style="color:${BRAND};font-weight:700;text-decoration:none">${esc(t.code || '-')}</a>`
              : esc(t.code || '-');
            const bg = i % 2 ? '#fafafa' : '#fff';
            return [
              `<tr style="background:${bg}">`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;color:#6b7280;font-size:11px">${i + 1}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap">${code}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;font-weight:600;color:#111827">${esc(t.title)}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;color:#4b5563;max-width:180px">${esc(t.description || '-')}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap">${esc(fmtDate(t.startDate))}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap">${esc(fmtDate(t.endDate))}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap;font-weight:600;color:${BRAND}">${esc(formatLockedDuration(t.takenSec))}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${statusBadge(t.statusKind, t.statusLabel)}</td>`,
              `</tr>`,
            ].join('');
          })
          .join('');

  const ticketRows =
    emp.tickets.length === 0
      ? emptyState(ticketEmptyMessage, 6)
      : emp.tickets
          .map((t, i) => {
            const code = t.url
              ? `<a href="${esc(t.url)}" style="color:${BRAND};font-weight:700;text-decoration:none">${esc(t.code || '-')}</a>`
              : esc(t.code || '-');
            const bg = i % 2 ? '#fafafa' : '#fff';
            return [
              `<tr style="background:${bg}">`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;color:#6b7280;font-size:11px">${i + 1}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap">${code}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;font-weight:600;color:#111827">${esc(t.subject)}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;color:#4b5563">${esc(t.requestedBy || '-')}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6;white-space:nowrap;font-weight:600;color:${BRAND}">${esc(formatLockedDuration(t.takenSec))}</td>`,
              `<td style="padding:9px 8px;border-bottom:1px solid #f3f4f6">${statusBadge(t.statusKind, t.statusLabel)}</td>`,
              `</tr>`,
            ].join('');
          })
          .join('');

  const statusBadgeHtml = dayStatusBadge(emp.dayStatus);

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:${index === 0 ? '0' : '18px'} 0 0;border:1px solid ${BORDER};border-radius:14px;overflow:hidden">
      <tr>
        <td style="background:${BRAND};padding:14px 16px;color:#fff">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="vertical-align:middle">
                ${avatar(emp.fullName)}
                <span style="margin-left:10px;font-size:16px;font-weight:700;vertical-align:middle">${esc(emp.fullName)}</span>
                ${statusBadgeHtml ? `<span style="margin-left:12px;vertical-align:middle">${statusBadgeHtml}</span>` : ''}
              </td>
              <td align="right" style="vertical-align:middle;font-size:11px;line-height:1.55">
                <div>Tasks: <strong>${esc(emp.taskCount)}</strong> &nbsp;·&nbsp; Tickets: <strong>${esc(emp.ticketCount)}</strong></div>
                <div>Lock time: <strong>${esc(formatLockedDuration(emp.totalLockedSec))}</strong></div>
                <div>Working time: <strong>${esc(formatLockedDuration(emp.workingSec))}</strong></div>
                <div>Free from task: <strong>${esc(formatLockedDuration(emp.freeFromTaskSec))}</strong></div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:16px">
          <div style="font-size:13px;font-weight:700;color:${BRAND};margin:0 0 8px">A. Employee Task Details</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;border:1px solid ${BORDER};border-radius:8px;overflow:hidden">
            <thead>
              <tr style="background:${BRAND_SOFT};color:${BRAND}">
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">#</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Task Code</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Task Title</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Task Description</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Start Date</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">End Date</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Taken Time</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Status</th>
              </tr>
            </thead>
            <tbody>${taskRows}</tbody>
          </table>

          <div style="font-size:13px;font-weight:700;color:${BRAND};margin:16px 0 8px">B. Employee Ticket Details</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;border:1px solid ${BORDER};border-radius:8px;overflow:hidden">
            <thead>
              <tr style="background:${BRAND_SOFT};color:${BRAND}">
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">#</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Ticket ID</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Subject</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Requested By</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Taken Time</th>
                <th align="left" style="padding:9px 8px;border-bottom:1px solid #d1e7dd">Status</th>
              </tr>
            </thead>
            <tbody>${ticketRows}</tbody>
          </table>

          ${employeeHoursSummary(emp)}
        </td>
      </tr>
    </table>`;
}

export function buildEveningHtml(input: {
  teamLabel?: string;
  dateLabel: string;
  generatedAt: string;
  summary: {
    totalEmployees: number;
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    pendingTasks: number;
    totalTickets: number;
    closedTickets: number;
    openTickets: number;
    totalLockedSec: number;
    totalWorkingSec: number;
    totalFreeFromTaskSec: number;
  };
  employees: EveningEmployeeSection[];
}) {
  const s = input.summary;
  const body = `
    ${summaryCards([
      { label: 'Total Employees', value: s.totalEmployees, accent: BRAND, icon: 'E' },
      { label: 'Total Tasks', value: s.totalTasks, accent: BRAND, icon: 'T' },
      { label: 'Completed', value: s.completedTasks, accent: '#16a34a', icon: '✓' },
      { label: 'In Progress', value: s.inProgressTasks, accent: '#2563eb', icon: '↻' },
      { label: 'Pending', value: s.pendingTasks, accent: '#ea580c', icon: 'P' },
      { label: 'Total Tickets', value: s.totalTickets, accent: '#c2410c', icon: 'K' },
      { label: 'Closed', value: s.closedTickets, accent: '#16a34a', icon: '✓' },
      { label: 'Open', value: s.openTickets, accent: '#ea580c', icon: 'O' },
      {
        label: 'Lock Time',
        value: formatLockedDuration(s.totalLockedSec),
        accent: BRAND,
        icon: 'L',
      },
      {
        label: 'Working Time',
        value: formatLockedDuration(s.totalWorkingSec),
        accent: '#16a34a',
        icon: 'W',
      },
      {
        label: 'Free From Task',
        value: formatLockedDuration(s.totalFreeFromTaskSec),
        accent: '#dc2626',
        icon: 'F',
      },
    ])}

    <div style="font-size:15px;font-weight:700;color:${BRAND};margin:18px 0 4px">Individual Employee Report</div>
    <div style="font-size:12px;color:#6b7280;margin:0 0 12px">Employee-wise Tasks &amp; Tickets | Daily Progress | Automated Report</div>
    ${
      input.employees.length
        ? input.employees.map((e, i) => employeeSectionHtml(e, i)).join('')
        : `<div style="padding:20px;text-align:center;color:#6b7280;border:1px dashed ${BORDER};border-radius:12px">No eligible employees for this report date.</div>`
    }

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0 0;background:${BRAND_SOFT};border:1px solid #d1e7dd;border-radius:12px">
      <tr>
        <td style="padding:14px 16px">
          <div style="font-size:13px;font-weight:700;color:${BRAND};margin-bottom:6px">Overall Team Summary</div>
          <div style="font-size:12px;color:#374151;line-height:1.6">
            <strong>${esc(s.totalTasks)}</strong> Tasks
            (${esc(s.completedTasks)} Completed, ${esc(s.inProgressTasks)} In Progress, ${esc(s.pendingTasks)} Pending)
            &nbsp;·&nbsp;
            <strong>${esc(s.totalTickets)}</strong> Tickets
            (${esc(s.closedTickets)} Closed, ${esc(s.openTickets)} Open)
            &nbsp;·&nbsp;
            Lock: <strong style="color:${BRAND}">${esc(formatLockedDuration(s.totalLockedSec))}</strong>
            &nbsp;·&nbsp;
            Working: <strong style="color:${BRAND}">${esc(formatLockedDuration(s.totalWorkingSec))}</strong>
            &nbsp;·&nbsp;
            Free from task: <strong style="color:#dc2626">${esc(formatLockedDuration(s.totalFreeFromTaskSec))}</strong>
          </div>
        </td>
      </tr>
    </table>`;

  const teamLabel = input.teamLabel?.trim() || 'IT Team';

  return eveningShell({
    title: `${teamLabel} – Daily Employee Task & Ticket Report`,
    subtitle: 'Employee-wise Tasks & Tickets | Daily Progress | Automated Report',
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}

/** @deprecated Prefer structured evening employees; kept for optional individual digests. */
export type EveningEmployee = {
  fullName: string;
  employeeCode: string;
  designation?: string | null;
  locationLabel?: string | null;
  project?: string | null;
  currentTask?: string | null;
  statusLabel: string;
  completedAssigned: string;
  ticketsAssigned: number;
  ticketsResolved: number;
  actualHours: number;
  targetHours: number;
  remainingHours: number;
  completionPct: number | null;
  detailHtml?: string;
};

export function buildIndividualHtml(input: {
  employeeName: string;
  dateLabel: string;
  generatedAt: string;
  employee: EveningEmployeeSection;
}) {
  const body = `
    <div style="font-size:16px;font-weight:700;color:${BRAND};margin:0 0 12px">Your Daily Work Status</div>
    ${employeeSectionHtml(input.employee, 0)}`;
  return shell({
    title: `Gramik | Your Daily Work Status | ${input.employeeName}`,
    subtitle: 'Personal task, ticket, and locked-hours summary',
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}
