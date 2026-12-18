import { useEffect, useMemo, useState } from 'react';
import { EmailChipsInput, PageHeader, SectionCard, PageLoading } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

type ReportSettings = {
  id: string;
  morningEnabled: boolean;
  eveningEnabled: boolean;
  morningTime: string;
  eveningTime: string;
  toEmails: string[];
  ccEmails: string[];
  bccEmails: string[];
  locationFilter: string | null;
  employeeIds: string[];
  workingDays: number[];
  sendIndividual: boolean;
  sendConsolidated: boolean;
  lastMorningSentDate: string | null;
  lastEveningSentDate: string | null;
  scope?: 'global' | 'department';
  departmentId?: string | null;
  departmentName?: string | null;
  reportKey?: 'it' | 'finance' | null;
};

type ReportKey = 'it' | 'finance';

type DeliveryLog = {
  id: string;
  kind: string;
  subject: string;
  toEmails: string[];
  status: string;
  error: string | null;
  reportDate: string | null;
  createdAt: string;
};

const WEEKDAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

export function AutomatedReportsPage() {
  const { push } = useToast();
  const { user } = useAuth();
  const isDeptAdmin =
    Boolean(user?.roles?.includes('ADMIN')) &&
    !user?.roles?.includes('SUPER_ADMIN');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [settings, setSettings] = useState<ReportSettings | null>(null);
  const [history, setHistory] = useState<DeliveryLog[]>([]);
  const [reportType, setReportType] = useState<'morning' | 'evening'>('evening');
  const [reportDate, setReportDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()),
  );
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewSubject, setPreviewSubject] = useState<string | null>(null);
  const [toEmails, setToEmails] = useState<string[]>([]);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [bccEmails, setBccEmails] = useState<string[]>([]);
  const [reportKey, setReportKey] = useState<ReportKey>('it');

  function reportQuery(extra?: Record<string, string>) {
    const q = new URLSearchParams(extra);
    if (!isDeptAdmin) q.set('reportKey', reportKey);
    return q.toString();
  }

  async function load() {
    setLoading(true);
    try {
      const settingsPath = isDeptAdmin
        ? '/automated-reports/settings'
        : `/automated-reports/settings?${reportQuery()}`;
      const [s, h] = await Promise.all([
        api<ReportSettings>(settingsPath),
        api<DeliveryLog[]>('/automated-reports/history?take=40'),
      ]);
      setSettings(s);
      setToEmails(s.toEmails || []);
      setCcEmails(s.ccEmails || []);
      setBccEmails(s.bccEmails || []);
      setHistory(h);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setPreviewHtml(null);
    setPreviewSubject(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportKey]);

  const workingDaySet = useMemo(
    () => new Set(settings?.workingDays || []),
    [settings?.workingDays],
  );

  function patch<K extends keyof ReportSettings>(key: K, value: ReportSettings[K]) {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const next = await api<ReportSettings>('/automated-reports/settings', {
        method: 'PUT',
        body: JSON.stringify({
          morningEnabled: settings.morningEnabled,
          eveningEnabled: settings.eveningEnabled,
          morningTime: settings.morningTime,
          eveningTime: settings.eveningTime,
          toEmails,
          ccEmails,
          bccEmails,
          locationFilter: settings.locationFilter || null,
          employeeIds: settings.employeeIds,
          workingDays: settings.workingDays,
          sendIndividual: settings.sendIndividual,
          sendConsolidated: settings.sendConsolidated,
          ...(!isDeptAdmin ? { reportKey } : {}),
        }),
      });
      setSettings(next);
      setToEmails(next.toEmails || []);
      setCcEmails(next.ccEmails || []);
      setBccEmails(next.bccEmails || []);
      push('Automated report settings saved');
    } catch (e) {
      push(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function runAction(path: string, label: string) {
    setBusy(label);
    try {
      const res = await api<{ subject: string; date: string }>(path, {
        method: 'POST',
        body: JSON.stringify({
          type: reportType,
          date: reportDate || undefined,
          ...(!isDeptAdmin ? { reportKey } : {}),
        }),
      });
      push(`${label} OK — ${res.subject}`);
      const h = await api<DeliveryLog[]>('/automated-reports/history?take=40');
      setHistory(h);
    } catch (e) {
      push(e instanceof Error ? e.message : `${label} failed`);
    } finally {
      setBusy(null);
    }
  }

  async function loadPreviewHtml() {
    setBusy('Preview Report');
    try {
      const q = reportQuery({
        type: reportType,
        ...(reportDate ? { date: reportDate } : {}),
      });
      const res = await api<{ html: string; subject: string }>(
        `/automated-reports/preview?${q}`,
      );
      setPreviewHtml(res.html);
      setPreviewSubject(res.subject);
      push(`Preview loaded — ${res.subject}`);
    } catch (e) {
      push(e instanceof Error ? e.message : 'Preview failed');
    } finally {
      setBusy(null);
    }
  }

  /** Optional: generate report and email configured recipients (does not mark scheduled). */
  async function previewAndSend() {
    await runAction('/automated-reports/preview-send', 'Preview & Send');
    await loadPreviewHtml();
  }

  if (loading || !settings) return <PageLoading label="Loading automated reports…" />;

  const scopeLabel =
    settings.scope === 'department'
      ? settings.departmentName
        ? `${settings.departmentName} department`
        : 'your department'
      : reportKey === 'finance'
        ? 'Finance department'
        : 'IT department';
  const pageDescription = isDeptAdmin
    ? `Daily morning / evening Task & Ticket report for ${scopeLabel} (Asia/Kolkata). Set recipients below, then preview or send.`
    : reportKey === 'finance'
      ? 'Finance report includes only Finance department employees. Recipients stay blank until you add emails (Asia/Kolkata).'
      : 'IT report includes only IT department employees and goes to the IT recipient list (Asia/Kolkata).';

  return (
    <div className="page-stack">
      <PageHeader
        title="Automated Reports"
        description={pageDescription}
        actions={
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        }
      />

      {!isDeptAdmin ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`btn ${reportKey === 'it' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setReportKey('it')}
          >
            IT Report
          </button>
          <button
            type="button"
            className={`btn ${reportKey === 'finance' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setReportKey('finance')}
          >
            Finance Report
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Schedule">
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Morning report (Work Planning)</span>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.morningEnabled}
                  onChange={(e) => patch('morningEnabled', e.target.checked)}
                />
                <input
                  type="time"
                  className="input"
                  value={settings.morningTime}
                  onChange={(e) => patch('morningTime', e.target.value)}
                />
                <span className="text-xs text-[var(--text-muted)]">IST · default 10:00</span>
              </div>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Evening report (EOD Status)</span>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  checked={settings.eveningEnabled}
                  onChange={(e) => patch('eveningEnabled', e.target.checked)}
                />
                <input
                  type="time"
                  className="input"
                  value={settings.eveningTime}
                  onChange={(e) => patch('eveningTime', e.target.value)}
                />
                <span className="text-xs text-[var(--text-muted)]">IST · default 19:00</span>
              </div>
            </label>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Working days</span>
              <div className="flex flex-wrap gap-2 mt-1">
                {WEEKDAYS.map((d) => {
                  const on = workingDaySet.has(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => {
                        const next = on
                          ? settings.workingDays.filter((x) => x !== d.id)
                          : [...settings.workingDays, d.id].sort((a, b) => a - b);
                        patch('workingDays', next);
                      }}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Location filter</span>
              <select
                className="input"
                value={settings.locationFilter || ''}
                onChange={(e) => patch('locationFilter', e.target.value || null)}
              >
                <option value="">All locations</option>
                <option value="NOIDA">Noida</option>
                <option value="LUCKNOW">Lucknow</option>
              </select>
            </label>
          </div>
        </SectionCard>

        <SectionCard title="Recipients & delivery">
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-muted)]">
              Report includes only <strong>{scopeLabel}</strong> employees.
              {reportKey === 'finance' && !isDeptAdmin
                ? ' Finance emails are blank until you add recipients.'
                : ' Add who should receive this department\u2019s daily email.'}
            </p>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">To emails</span>
              <EmailChipsInput
                value={toEmails}
                onChange={setToEmails}
                placeholder="Add email and press Enter"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">CC</span>
              <EmailChipsInput value={ccEmails} onChange={setCcEmails} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">BCC</span>
              <EmailChipsInput value={bccEmails} onChange={setBccEmails} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.sendConsolidated}
                onChange={(e) => patch('sendConsolidated', e.target.checked)}
              />
              <span>Send consolidated management report</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.sendIndividual}
                onChange={(e) => patch('sendIndividual', e.target.checked)}
              />
              <span>Send individual employee report (evening)</span>
            </label>
            <p className="text-xs text-[var(--text-muted)]">
              Last morning: {settings.lastMorningSentDate || '—'} · Last evening:{' '}
              {settings.lastEveningSentDate || '—'}
            </p>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Actions">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <select
            className="input"
            style={{ width: 'auto', minWidth: 220 }}
            value={reportType}
            onChange={(e) => setReportType(e.target.value as 'morning' | 'evening')}
          >
            <option value="morning">Morning — Work Planning</option>
            <option value="evening">Evening — Daily Task & Ticket Report</option>
          </select>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-[var(--text-muted)]">Report date</span>
            <input
              type="date"
              className="input"
              style={{ width: 'auto' }}
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(busy)}
            onClick={() => void loadPreviewHtml()}
          >
            {busy === 'Preview Report' ? 'Loading…' : 'Preview Report'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={Boolean(busy)}
            onClick={() => void runAction('/automated-reports/send-test', 'Send Test Email')}
          >
            {busy === 'Send Test Email' ? 'Sending…' : 'Send Test Email'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={Boolean(busy)}
            onClick={() => void previewAndSend()}
          >
            {busy === 'Preview & Send' ? 'Sending…' : 'Preview & Send'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={Boolean(busy)}
            onClick={() => void runAction('/automated-reports/send-now', 'Send now')}
          >
            Send report now
          </button>
        </div>
        {previewSubject ? (
          <p className="text-xs text-[var(--text-muted)] mb-2">Subject: {previewSubject}</p>
        ) : null}
        {previewHtml ? (
          <iframe
            title="Report preview"
            srcDoc={previewHtml}
            style={{
              width: '100%',
              minHeight: 640,
              border: '1px solid var(--border)',
              borderRadius: 12,
              background: '#fff',
            }}
          />
        ) : (
          <p className="text-sm text-[var(--text-muted)]">
            Use <strong>Preview Report</strong> to review the HTML template without sending, then{' '}
            <strong>Send Test Email</strong> before enabling the scheduled evening delivery.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Email delivery history" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border)]">
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Kind</th>
                <th className="px-4 py-3 font-medium">Subject</th>
                <th className="px-4 py-3 font-medium">To</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-[var(--text-muted)]">
                    No deliveries yet.
                  </td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--border)]">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      })}
                    </td>
                    <td className="px-4 py-3">{row.kind}</td>
                    <td className="px-4 py-3">{row.subject}</td>
                    <td className="px-4 py-3">{row.toEmails.join(', ') || '—'}</td>
                    <td className="px-4 py-3">
                      {row.status}
                      {row.error ? ` · ${row.error}` : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
