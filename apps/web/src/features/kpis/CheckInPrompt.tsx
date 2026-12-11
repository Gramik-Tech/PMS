import { FormEvent, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

type Context = {
  projects: { id: string; name: string }[];
  tasks: { id: string; title: string; projectId?: string | null }[];
  assignments: {
    id: string;
    kpi: { name: string; unit: string; source: string };
  }[];
  suggestion: { taskId: string; projectId?: string | null; currentWork: string } | null;
};

type PromptResponse = {
  due: boolean;
  checkIn: { id: string; question: string } | null;
  context: Context | null;
};

export function CheckInPrompt() {
  const { user, hasPermission } = useAuth();
  const { push } = useToast();
  const [prompt, setPrompt] = useState<PromptResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    currentWork: '',
    projectId: '',
    taskId: '',
    assignmentId: '',
    progressValue: '',
    blocker: '',
  });

  async function load() {
    if (!user || !hasPermission('kpi.checkin')) {
      setPrompt(null);
      return;
    }
    const data = await api<PromptResponse>('/kpis/checkins/prompt');
    setPrompt(data);
    if (data.due && data.context?.suggestion && !form.currentWork) {
      setForm((prev) => ({
        ...prev,
        currentWork: prev.currentWork || data.context?.suggestion?.currentWork || '',
        taskId: prev.taskId || data.context?.suggestion?.taskId || '',
        projectId: prev.projectId || data.context?.suggestion?.projectId || '',
      }));
    }
  }

  useEffect(() => {
    load().catch(() => undefined);
    const timer = window.setInterval(() => {
      load().catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  if (!prompt?.due || !prompt.checkIn) return null;

  const context = prompt.context;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!prompt?.checkIn) return;
    setSaving(true);
    try {
      await api(`/kpis/checkins/${prompt.checkIn.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          currentWork: form.currentWork,
          projectId: form.projectId || undefined,
          taskId: form.taskId || undefined,
          assignmentId: form.assignmentId || undefined,
          progressValue: form.progressValue ? Number(form.progressValue) : undefined,
          blocker: form.blocker || undefined,
        }),
      });
      push('Check-in saved');
      setForm({
        currentWork: '',
        projectId: '',
        taskId: '',
        assignmentId: '',
        progressValue: '',
        blocker: '',
      });
      setPrompt({ due: false, checkIn: null, context: null });
      window.dispatchEvent(new Event('pms:checkin'));
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not save check-in');
    } finally {
      setSaving(false);
    }
  }

  async function onSkip() {
    if (!prompt?.checkIn) return;
    setSaving(true);
    try {
      await api(`/kpis/checkins/${prompt.checkIn.id}/skip`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setPrompt({ due: false, checkIn: null, context: null });
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not skip check-in');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="checkin-overlay" role="dialog" aria-modal="true" aria-labelledby="checkin-title">
      <form className="card checkin-card p-5 space-y-3" onSubmit={onSubmit}>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Work check-in</div>
          <h2 id="checkin-title" className="text-xl font-bold mt-1">
            {prompt.checkIn.question || 'What are you doing?'}
          </h2>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Tell your team what you are working on right now. This updates your KPI check-in record.
          </p>
        </div>

        <label className="space-y-1 block">
          <span className="text-sm">What are you doing?</span>
          <textarea
            className="input min-h-24"
            value={form.currentWork}
            onChange={(e) => setForm({ ...form, currentWork: e.target.value })}
            placeholder="Describe the work you are doing now"
            required
            minLength={3}
          />
        </label>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-sm">Project</span>
            <select
              className="input"
              value={form.projectId}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
            >
              <option value="">No project</option>
              {context?.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-sm">Task</span>
            <select
              className="input"
              value={form.taskId}
              onChange={(e) => {
                const task = context?.tasks.find((item) => item.id === e.target.value);
                setForm({
                  ...form,
                  taskId: e.target.value,
                  projectId: task?.projectId || form.projectId,
                });
              }}
            >
              <option value="">No task</option>
              {context?.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-sm">Related KPI</span>
            <select
              className="input"
              value={form.assignmentId}
              onChange={(e) => setForm({ ...form, assignmentId: e.target.value })}
            >
              <option value="">None</option>
              {context?.assignments.map((assignment) => (
                <option key={assignment.id} value={assignment.id}>
                  {assignment.kpi.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-sm">KPI progress</span>
            <input
              className="input"
              type="number"
              step="0.1"
              value={form.progressValue}
              onChange={(e) => setForm({ ...form, progressValue: e.target.value })}
              placeholder="Optional"
            />
          </label>
        </div>

        <label className="space-y-1 block">
          <span className="text-sm">Blocker</span>
          <input
            className="input"
            value={form.blocker}
            onChange={(e) => setForm({ ...form, blocker: e.target.value })}
            placeholder="Anything slowing this work down?"
          />
        </label>

        <div className="flex flex-wrap gap-2 pt-1">
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Submit check-in'}
          </button>
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => void onSkip()}>
            Skip for now
          </button>
        </div>
      </form>
    </div>
  );
}
