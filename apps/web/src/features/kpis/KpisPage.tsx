import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

type KpiDefinition = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  category: string;
  unit: string;
  direction: string;
  frequency: string;
  source: string;
  defaultTarget: number;
  weight: number;
  isActive: boolean;
  _count?: { assignments: number };
};

type Assignment = {
  id: string;
  targetValue: number;
  weight: number;
  currentValue: number;
  score: number;
  periodStart: string;
  periodEnd: string;
  status: string;
  reviewNote?: string | null;
  kpi: KpiDefinition;
  employee: {
    id: string;
    employeeCode: string;
    user: { fullName: string; email: string };
    department?: { name: string } | null;
  };
  progress: { id: string; value: number; note?: string | null; recordedAt: string }[];
};

type Person = {
  id: string;
  employeeCode: string;
  designation?: string | null;
  user: { fullName: string; email: string };
};

type CheckIn = {
  id: string;
  question: string;
  status: string;
  currentWork?: string | null;
  blocker?: string | null;
  askedAt: string;
  answeredAt?: string | null;
  employee: { user: { fullName: string } };
  project?: { name: string } | null;
  task?: { title: string } | null;
  assignment?: { kpi: { name: string } } | null;
};

type Summary = {
  definitions: number;
  assignments: number;
  teamScore: number;
  onTrack: number;
  atRisk: number;
  pendingCheckIns: number;
  answeredToday: number;
  myScore: number;
  people: { employeeId: string; name: string; code: string; kpiCount: number; score: number }[];
  recentCheckIns: CheckIn[];
};

const tabs = ['Overview', 'KPIs', 'Library', 'Check-ins'] as const;

function unitLabel(unit: string) {
  if (unit === 'PERCENT') return '%';
  if (unit === 'HOURS') return 'h';
  if (unit === 'SCORE') return ' pts';
  return '';
}

function formatValue(value: number, unit: string) {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded}${unitLabel(unit)}`;
}

function scoreTone(score: number) {
  if (score >= 80) return 'status-ok';
  if (score >= 50) return 'status-idle';
  return 'status-offline';
}

export function KpisPage() {
  const { push } = useToast();
  const { hasPermission, isEmployeeOnly, user } = useAuth();
  const canWrite = hasPermission('kpi.write');
  const canReview = hasPermission('kpi.review');
  const [tab, setTab] = useState<(typeof tabs)[number]>('Overview');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [definitions, setDefinitions] = useState<KpiDefinition[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [progressId, setProgressId] = useState<string | null>(null);
  const [progressValue, setProgressValue] = useState('');
  const [progressNote, setProgressNote] = useState('');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [askEmployeeId, setAskEmployeeId] = useState('');
  const [kpiForm, setKpiForm] = useState({
    name: '',
    description: '',
    category: 'CUSTOM',
    unit: 'PERCENT',
    direction: 'HIGHER_BETTER',
    frequency: 'MONTHLY',
    source: 'MANUAL',
    defaultTarget: '100',
    weight: '1',
  });
  const [assignForm, setAssignForm] = useState({
    kpiId: '',
    employeeId: '',
    targetValue: '',
    weight: '',
  });

  const visibleTabs = tabs.filter((item) => (item === 'Library' ? canWrite : true));

  async function load() {
    const [nextSummary, nextDefinitions, nextAssignments, nextCheckIns] = await Promise.all([
      api<Summary>('/kpis/summary'),
      api<KpiDefinition[]>('/kpis/definitions'),
      api<Assignment[]>(`/kpis/assignments${employeeFilter ? `?employeeId=${employeeFilter}` : ''}`),
      api<CheckIn[]>(`/kpis/checkins${employeeFilter ? `?employeeId=${employeeFilter}` : ''}`),
    ]);
    setSummary(nextSummary);
    setDefinitions(nextDefinitions);
    setAssignments(nextAssignments);
    setCheckIns(nextCheckIns);
    if (canWrite || canReview) {
      setPeople(await api<Person[]>('/kpis/people'));
    }
  }

  useEffect(() => {
    load().catch((e) => push(e.message));
  }, [employeeFilter]);

  useEffect(() => {
    const refresh = () => {
      load().catch((e) => push(e.message));
    };
    window.addEventListener('pms:checkin', refresh);
    return () => window.removeEventListener('pms:checkin', refresh);
  }, [employeeFilter]);

  const myAssignments = useMemo(
    () => assignments.filter((row) => row.employee.id === user?.employee?.id || isEmployeeOnly),
    [assignments, isEmployeeOnly, user?.employee?.id],
  );

  async function onCreateKpi(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/kpis/definitions', {
        method: 'POST',
        body: JSON.stringify({
          ...kpiForm,
          defaultTarget: Number(kpiForm.defaultTarget),
          weight: Number(kpiForm.weight),
        }),
      });
      push('KPI created');
      setKpiForm({
        name: '',
        description: '',
        category: 'CUSTOM',
        unit: 'PERCENT',
        direction: 'HIGHER_BETTER',
        frequency: 'MONTHLY',
        source: 'MANUAL',
        defaultTarget: '100',
        weight: '1',
      });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function onAssign(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/kpis/assignments', {
        method: 'POST',
        body: JSON.stringify({
          kpiId: assignForm.kpiId,
          employeeId: assignForm.employeeId,
          targetValue: assignForm.targetValue ? Number(assignForm.targetValue) : undefined,
          weight: assignForm.weight ? Number(assignForm.weight) : undefined,
        }),
      });
      push('KPI assigned');
      setAssignForm({ kpiId: '', employeeId: '', targetValue: '', weight: '' });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function saveProgress(id: string) {
    try {
      await api(`/kpis/assignments/${id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ value: Number(progressValue), note: progressNote || undefined }),
      });
      push('Progress saved');
      setProgressId(null);
      setProgressValue('');
      setProgressNote('');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function saveReview(id: string, close = false) {
    try {
      await api(`/kpis/assignments/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote, close }),
      });
      push(close ? 'KPI closed' : 'Review saved');
      setReviewId(null);
      setReviewNote('');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function askCheckIn() {
    if (!askEmployeeId) {
      push('Choose an employee');
      return;
    }
    try {
      await api('/kpis/checkins/ask', {
        method: 'POST',
        body: JSON.stringify({ employeeId: askEmployeeId, question: 'What are you doing?' }),
      });
      push('Check-in requested');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function toggleActive(kpi: KpiDefinition) {
    try {
      await api(`/kpis/definitions/${kpi.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !kpi.isActive }),
      });
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  async function archiveKpi(id: string) {
    try {
      await api(`/kpis/definitions/${id}`, { method: 'DELETE' });
      push('KPI archived');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="brand-serif text-3xl">KPI management</h1>
          <p className="text-[var(--text-muted)] mt-1">
            Track targets, review progress, and ask what people are doing.
          </p>
        </div>
        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            <select
              className="input"
              style={{ width: 220 }}
              value={askEmployeeId}
              onChange={(e) => setAskEmployeeId(e.target.value)}
            >
              <option value="">Ask employee…</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.user.fullName}
                </option>
              ))}
            </select>
            <button className="btn btn-primary" onClick={() => void askCheckIn()}>
              What are you doing?
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((item) => (
          <button
            key={item}
            className={`btn chip ${tab === item ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === 'Overview' ? (
        <div className="space-y-4">
          <div className="metric-grid">
            <div className="card metric-card p-4">
              <h2>{isEmployeeOnly ? 'My score' : 'Team score'}</h2>
              <div className="metric-list">
                <div>
                  <span>Weighted score</span>
                  <strong>{isEmployeeOnly ? summary?.myScore ?? 0 : summary?.teamScore ?? 0}</strong>
                </div>
                <div>
                  <span>Active assignments</span>
                  <strong>{summary?.assignments ?? 0}</strong>
                </div>
                <div>
                  <span>KPI library</span>
                  <strong>{summary?.definitions ?? 0}</strong>
                </div>
              </div>
            </div>
            <div className="card metric-card p-4">
              <h2>Health</h2>
              <div className="metric-list">
                <div>
                  <span>On track</span>
                  <strong>{summary?.onTrack ?? 0}</strong>
                </div>
                <div>
                  <span>At risk</span>
                  <strong>{summary?.atRisk ?? 0}</strong>
                </div>
                <div>
                  <span>Pending check-ins</span>
                  <strong>{summary?.pendingCheckIns ?? 0}</strong>
                </div>
              </div>
            </div>
            <div className="card metric-card p-4">
              <h2>Check-ins</h2>
              <div className="metric-list">
                <div>
                  <span>Answered today</span>
                  <strong>{summary?.answeredToday ?? 0}</strong>
                </div>
                <div>
                  <span>Waiting</span>
                  <strong>{summary?.pendingCheckIns ?? 0}</strong>
                </div>
              </div>
            </div>
          </div>

          {!isEmployeeOnly ? (
            <div className="card table-card">
              <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">Team scores</div>
              {!summary?.people.length ? (
                <div className="empty-state">
                  <strong>No scored employees yet</strong>
                  Assign KPIs to start tracking.
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Code</th>
                      <th>KPIs</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.people.map((person) => (
                      <tr key={person.employeeId}>
                        <td>{person.name}</td>
                        <td>{person.code}</td>
                        <td>{person.kpiCount}</td>
                        <td>
                          <span className={`badge ${scoreTone(person.score)}`}>{person.score}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : null}

          <div className="card">
            <div className="px-4 py-3 border-b border-[var(--border)] font-semibold">Latest “What are you doing?” answers</div>
            {!summary?.recentCheckIns.length ? (
              <div className="empty-state">
                <strong>No check-ins yet</strong>
                Answers appear here after people report current work.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {summary.recentCheckIns.map((item) => (
                  <div key={item.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{item.employee.user.fullName}</strong>
                      <span className={`badge ${item.status === 'ANSWERED' ? '' : 'status-idle'}`}>{item.status}</span>
                    </div>
                    <p className="text-sm mt-1">{item.currentWork || item.question}</p>
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      {[item.project?.name, item.task?.title, item.assignment?.kpi.name]
                        .filter(Boolean)
                        .join(' · ') || 'No linked work'}
                      {' · '}
                      {new Date(item.answeredAt || item.askedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {tab === 'KPIs' ? (
        <div className="space-y-4">
          {canWrite ? (
            <form onSubmit={onAssign} className="card p-4 grid md:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="text-sm">KPI</span>
                <select
                  className="input"
                  required
                  value={assignForm.kpiId}
                  onChange={(e) => setAssignForm({ ...assignForm, kpiId: e.target.value })}
                >
                  <option value="">Select KPI</option>
                  {definitions
                    .filter((kpi) => kpi.isActive)
                    .map((kpi) => (
                      <option key={kpi.id} value={kpi.id}>
                        {kpi.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-sm">Employee</span>
                <select
                  className="input"
                  required
                  value={assignForm.employeeId}
                  onChange={(e) => setAssignForm({ ...assignForm, employeeId: e.target.value })}
                >
                  <option value="">Select employee</option>
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.user.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-sm">Target</span>
                <input
                  className="input"
                  type="number"
                  value={assignForm.targetValue}
                  onChange={(e) => setAssignForm({ ...assignForm, targetValue: e.target.value })}
                  placeholder="Default target"
                />
              </label>
              <div className="flex items-end">
                <button className="btn btn-primary">Assign KPI</button>
              </div>
            </form>
          ) : null}

          {!isEmployeeOnly ? (
            <div className="toolbar">
              <select
                className="input"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
              >
                <option value="">All employees</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.user.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="grid gap-3">
            {(isEmployeeOnly ? myAssignments : assignments).length === 0 ? (
              <div className="card empty-state">
                <strong>No KPIs assigned</strong>
                Assigned targets will show progress here.
              </div>
            ) : (
              (isEmployeeOnly ? myAssignments : assignments).map((row) => (
                <div key={row.id} className="card p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{row.kpi.name}</div>
                      <div className="text-sm text-[var(--text-muted)]">
                        {row.employee.user.fullName} · {row.kpi.category} · {row.kpi.frequency.toLowerCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`badge ${row.status === 'ACTIVE' ? '' : 'status-idle'}`}>{row.status}</span>
                      <span className={`badge ${scoreTone(row.score)}`}>{Math.round(row.score)}%</span>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>
                        {formatValue(row.currentValue, row.kpi.unit)} of {formatValue(row.targetValue, row.kpi.unit)}
                      </span>
                      <span className="text-[var(--text-muted)]">Weight {row.weight}</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, row.score))}%` }} />
                    </div>
                  </div>
                  {row.reviewNote ? (
                    <p className="text-sm text-[var(--text-muted)]">Review: {row.reviewNote}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {row.status === 'ACTIVE' && row.kpi.source === 'MANUAL' ? (
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setProgressId(row.id);
                          setProgressValue(String(row.currentValue));
                          setProgressNote('');
                        }}
                      >
                        Update progress
                      </button>
                    ) : null}
                    {canReview && row.status === 'ACTIVE' ? (
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setReviewId(row.id);
                          setReviewNote(row.reviewNote || '');
                        }}
                      >
                        Review
                      </button>
                    ) : null}
                  </div>
                  {progressId === row.id ? (
                    <div className="grid md:grid-cols-[120px_1fr_auto] gap-2">
                      <input
                        className="input"
                        type="number"
                        value={progressValue}
                        onChange={(e) => setProgressValue(e.target.value)}
                      />
                      <input
                        className="input"
                        value={progressNote}
                        onChange={(e) => setProgressNote(e.target.value)}
                        placeholder="Progress note"
                      />
                      <button className="btn btn-primary" onClick={() => void saveProgress(row.id)}>
                        Save
                      </button>
                    </div>
                  ) : null}
                  {reviewId === row.id ? (
                    <div className="grid md:grid-cols-[1fr_auto_auto] gap-2">
                      <input
                        className="input"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Review note"
                      />
                      <button className="btn btn-primary" onClick={() => void saveReview(row.id)}>
                        Save review
                      </button>
                      <button className="btn btn-ghost" onClick={() => void saveReview(row.id, true)}>
                        Close period
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {tab === 'Library' && canWrite ? (
        <div className="space-y-4">
          <form onSubmit={onCreateKpi} className="card p-4 grid md:grid-cols-3 gap-3">
            <label className="space-y-1 md:col-span-2">
              <span className="text-sm">Name</span>
              <input
                className="input"
                required
                value={kpiForm.name}
                onChange={(e) => setKpiForm({ ...kpiForm, name: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Category</span>
              <select
                className="input"
                value={kpiForm.category}
                onChange={(e) => setKpiForm({ ...kpiForm, category: e.target.value })}
              >
                {['DELIVERY', 'QUALITY', 'PRODUCTIVITY', 'ATTENDANCE', 'COLLABORATION', 'CUSTOM'].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="text-sm">Description</span>
              <input
                className="input"
                value={kpiForm.description}
                onChange={(e) => setKpiForm({ ...kpiForm, description: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Unit</span>
              <select className="input" value={kpiForm.unit} onChange={(e) => setKpiForm({ ...kpiForm, unit: e.target.value })}>
                {['PERCENT', 'COUNT', 'HOURS', 'SCORE', 'BOOLEAN'].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm">Direction</span>
              <select
                className="input"
                value={kpiForm.direction}
                onChange={(e) => setKpiForm({ ...kpiForm, direction: e.target.value })}
              >
                <option value="HIGHER_BETTER">Higher is better</option>
                <option value="LOWER_BETTER">Lower is better</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm">Frequency</span>
              <select
                className="input"
                value={kpiForm.frequency}
                onChange={(e) => setKpiForm({ ...kpiForm, frequency: e.target.value })}
              >
                {['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm">Source</span>
              <select
                className="input"
                value={kpiForm.source}
                onChange={(e) => setKpiForm({ ...kpiForm, source: e.target.value })}
              >
                <option value="MANUAL">Manual</option>
                <option value="TASK_COMPLETION">Task completion</option>
                <option value="ON_TIME_DELIVERY">On-time delivery</option>
                <option value="ACTIVE_HOURS">Active hours</option>
                <option value="CHECKIN_RESPONSE">Check-in response</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm">Default target</span>
              <input
                className="input"
                type="number"
                value={kpiForm.defaultTarget}
                onChange={(e) => setKpiForm({ ...kpiForm, defaultTarget: e.target.value })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm">Weight</span>
              <input
                className="input"
                type="number"
                step="0.1"
                value={kpiForm.weight}
                onChange={(e) => setKpiForm({ ...kpiForm, weight: e.target.value })}
              />
            </label>
            <div className="md:col-span-3">
              <button className="btn btn-primary">Add KPI</button>
            </div>
          </form>

          <div className="card table-card">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Source</th>
                  <th>Target</th>
                  <th>Assigned</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {definitions.map((kpi) => (
                  <tr key={kpi.id}>
                    <td>{kpi.code}</td>
                    <td>{kpi.name}</td>
                    <td>{kpi.category}</td>
                    <td>{kpi.source.replaceAll('_', ' ')}</td>
                    <td>
                      {kpi.defaultTarget}
                      {unitLabel(kpi.unit)}
                    </td>
                    <td>{kpi._count?.assignments ?? 0}</td>
                    <td>
                      <span className={`badge ${kpi.isActive ? '' : 'status-offline'}`}>
                        {kpi.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => void toggleActive(kpi)}>
                          {kpi.isActive ? 'Disable' : 'Enable'}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => void archiveKpi(kpi.id)}>
                          Archive
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'Check-ins' ? (
        <div className="card table-card">
          {checkIns.length === 0 ? (
            <div className="empty-state">
              <strong>No check-ins yet</strong>
              Ask someone what they are doing, or wait for the next prompt.
            </div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Status</th>
                  <th>What they are doing</th>
                  <th>Linked work</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {checkIns.map((item) => (
                  <tr key={item.id}>
                    <td>{item.employee.user.fullName}</td>
                    <td>
                      <span className={`badge ${item.status === 'ANSWERED' ? '' : 'status-idle'}`}>{item.status}</span>
                    </td>
                    <td className="checkin-work">{item.currentWork || '—'}</td>
                    <td>
                      {[item.project?.name, item.task?.title, item.assignment?.kpi.name].filter(Boolean).join(' · ') ||
                        '—'}
                    </td>
                    <td>{new Date(item.answeredAt || item.askedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </div>
  );
}
