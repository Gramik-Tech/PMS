const DASHBOARD_URL = 'https://ticket.gramik.in/';
const LOGO_URL = 'https://ticket.gramik.in/gramik-logo-light.png';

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

function progressBar(pct: number | null | undefined, color = '#2f6f57') {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px">
      <tr>
        <td style="background:#e5e7eb;border-radius:999px;height:8px;overflow:hidden">
          <div style="width:${p}%;height:8px;background:${color};border-radius:999px"></div>
        </td>
        <td style="width:42px;padding-left:8px;font-size:12px;color:#374151;white-space:nowrap">${esc(p)}%</td>
      </tr>
    </table>`;
}

function kpiCard(label: string, value: string | number, accent = '#2f6f57') {
  return `
    <td style="width:25%;padding:6px;vertical-align:top">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:12px">
        <tr>
          <td style="padding:14px 12px;border-top:3px solid ${accent}">
            <div style="font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#6b7280;font-weight:600">${esc(label)}</div>
            <div style="font-size:22px;font-weight:700;color:#134a39;margin-top:6px">${esc(value)}</div>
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

function statusPill(label: string) {
  const color = STATUS_COLORS[label] || '#6b7280';
  return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${color}22;color:${color};font-size:12px;font-weight:600">${esc(label)}</span>`;
}

function avatar(name: string) {
  return `<span style="display:inline-block;width:28px;height:28px;border-radius:999px;background:#134a39;color:#fff;font-size:11px;font-weight:700;line-height:28px;text-align:center;vertical-align:middle">${esc(initials(name))}</span>`;
}

function shell(opts: {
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
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb">
          <tr>
            <td style="background:linear-gradient(135deg,#0f3d2e 0%,#134a39 45%,#1f6b52 100%);padding:28px 28px 24px;color:#fff">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <img src="${LOGO_URL}" alt="Gramik" width="120" style="display:block;height:auto;max-width:120px;margin-bottom:14px" />
                    <div style="font-size:22px;font-weight:700;letter-spacing:-0.02em">${esc(opts.title)}</div>
                    <div style="margin-top:6px;font-size:14px;opacity:.9">${esc(opts.subtitle)}</div>
                  </td>
                  <td align="right" style="vertical-align:top;font-size:12px;opacity:.9;white-space:nowrap">
                    <div><strong>Report date</strong></div>
                    <div style="font-size:15px;font-weight:700;margin-top:4px">${esc(opts.dateLabel)}</div>
                    <div style="margin-top:8px">Generated ${esc(opts.generatedAt)} IST</div>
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
              <a href="${DASHBOARD_URL}" style="display:inline-block;background:#134a39;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px">View Live Dashboard</a>
              <div style="margin-top:16px;font-size:12px;color:#9ca3af">Gramik PMS · Automated workforce report · Asia/Kolkata</div>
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
  dateLabel: string;
  generatedAt: string;
  kpis: { label: string; value: string | number; accent?: string }[];
  rows: MorningRow[];
}) {
  const body = `
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:0 0 12px">Today's Work Planning</div>
    ${kpiRow(input.kpis)}
    <div style="font-size:14px;font-weight:700;color:#134a39;margin:18px 0 10px">Employee-wise assignments</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
      <thead>
        <tr style="background:#eff7f3;color:#134a39">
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
    title: "Gramik IT Team | Today's Work Planning",
    subtitle: 'Morning planning report for the IT workforce',
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}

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

export function buildEveningHtml(input: {
  dateLabel: string;
  generatedAt: string;
  workforceKpis: { label: string; value: string | number; accent?: string }[];
  taskTicketKpis: { label: string; value: string | number; accent?: string }[];
  hoursKpis: { label: string; value: string | number; accent?: string }[];
  employees: EveningEmployee[];
}) {
  const body = `
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:0 0 12px">A. Workforce Summary</div>
    ${kpiRow(input.workforceKpis)}
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:18px 0 12px">B. Task &amp; Ticket Summary</div>
    ${kpiRow(input.taskTicketKpis)}
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:18px 0 12px">C. Working Hours Summary</div>
    ${kpiRow(input.hoursKpis)}
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:18px 0 10px">D. Employee-wise Performance</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:11px">
      <thead>
        <tr style="background:#eff7f3;color:#134a39">
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Employee</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">ID</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Designation</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Location</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Project</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Current Task</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Status</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Tasks</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Tickets</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Hours</th>
          <th align="left" style="padding:8px 6px;border-bottom:1px solid #d1e7dd">Progress</th>
        </tr>
      </thead>
      <tbody>
        ${input.employees
          .map(
            (e) => `<tr>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${avatar(e.fullName)} <strong style="margin-left:4px">${esc(e.fullName)}</strong></td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.employeeCode)}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.designation || '—')}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.locationLabel || '—')}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.project || '—')}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.currentTask || '—')}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${statusPill(e.statusLabel)}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.completedAssigned)}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(e.ticketsResolved)}/${esc(e.ticketsAssigned)}</td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6">${esc(fmtHours(e.actualHours))} / ${esc(fmtHours(e.targetHours))}<div style="color:#6b7280">Rem ${esc(fmtHours(e.remainingHours))}</div></td>
              <td style="padding:8px 6px;border-bottom:1px solid #f3f4f6;min-width:110px">${progressBar(e.completionPct)}</td>
            </tr>`,
          )
          .join('')}
      </tbody>
    </table>
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:22px 0 10px">E. Individual Employee Task Details</div>
    ${input.employees
      .map(
        (e) => `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
        <tr><td style="background:#f8fafc;padding:12px 14px;font-weight:700;color:#134a39">${avatar(e.fullName)} <span style="margin-left:8px">${esc(e.fullName)}</span> <span style="font-weight:500;color:#6b7280">· ${esc(e.employeeCode)}</span></td></tr>
        <tr><td style="padding:12px 14px;font-size:12px;color:#374151">${e.detailHtml || '<em>No task activity recorded for this date.</em>'}</td></tr>
      </table>`,
      )
      .join('')}`;

  return shell({
    title: 'Gramik IT Team | Daily Employee Status Report',
    subtitle: 'End-of-day workforce, tasks, tickets, and hours',
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}

export function buildIndividualHtml(input: {
  employeeName: string;
  dateLabel: string;
  generatedAt: string;
  kpis: { label: string; value: string | number; accent?: string }[];
  detailHtml: string;
}) {
  const body = `
    <div style="font-size:16px;font-weight:700;color:#134a39;margin:0 0 12px">Your Daily Work Status</div>
    ${kpiRow(input.kpis)}
    <div style="margin-top:16px;font-size:12px;color:#374151">${input.detailHtml}</div>`;
  return shell({
    title: `Gramik | Your Daily Work Status | ${input.employeeName}`,
    subtitle: 'Personal task, ticket, and hours summary',
    dateLabel: input.dateLabel,
    generatedAt: input.generatedAt,
    body,
  });
}
