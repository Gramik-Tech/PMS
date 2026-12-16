import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { PageHeader, PageLoading, SectionCard } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ROLE_LABELS } from '../../lib/roleLabels';
import { useToast } from '../../lib/toast';
import type { EmployeeFormState, EmployeeMaster } from './employeeTypes';

const CREATE_ROLES = [
  { value: 'EMPLOYEE', label: ROLE_LABELS.EMPLOYEE },
  { value: 'TEAM_LEADER', label: ROLE_LABELS.TEAM_LEADER },
  { value: 'IT_MANAGER', label: ROLE_LABELS.IT_MANAGER },
  { value: 'ADMIN', label: ROLE_LABELS.ADMIN },
] as const;

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'ON_LEAVE', label: 'On Leave' },
] as const;

const DEPARTMENT_ORDER = ['Finance', 'IT', 'Marketing'];

type DepartmentOption = { id: string; name: string };

function emptyForm(): EmployeeFormState {
  return {
    fullName: '',
    email: '',
    password: 'Lucknow@123',
    employeeCode: '',
    designation: '',
    departmentId: '',
    location: 'NOIDA',
    role: 'EMPLOYEE',
    reportingManagerId: '',
    status: 'ACTIVE',
  };
}

export function EmployeeFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();
  const { hasPermission, user } = useAuth();
  const canWrite = hasPermission('employees.write');
  const isSuperAdmin = Boolean(user?.roles?.includes('SUPER_ADMIN'));
  const isDeptScopedAdmin =
    Boolean(user?.roles?.includes('ADMIN')) && !isSuperAdmin;
  const lockedDepartmentId =
    user?.departmentId || user?.employee?.departmentId || '';

  const [form, setForm] = useState<EmployeeFormState>(emptyForm);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [allEmployees, setAllEmployees] = useState<EmployeeMaster[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);

  const departmentOptions = useMemo(() => {
    const rows = [...departments];
    rows.sort((a, b) => {
      const ai = DEPARTMENT_ORDER.indexOf(a.name);
      const bi = DEPARTMENT_ORDER.indexOf(b.name);
      if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
    return rows;
  }, [departments]);

  const managers = useMemo(
    () =>
      allEmployees.filter(
        (e) => e.id !== id && (e.user.roles || []).some((r) => r.role.key !== 'EMPLOYEE'),
      ),
    [allEmployees, id],
  );

  const roleOptions = useMemo(
    () => CREATE_ROLES.filter((r) => (r.value === 'ADMIN' ? isSuperAdmin : true)),
    [isSuperAdmin],
  );

  useEffect(() => {
    if (!canWrite) return;
    api<EmployeeMaster[]>('/employees')
      .then(setAllEmployees)
      .catch((e) => push(e instanceof Error ? e.message : 'Failed to load employees'));
    api<DepartmentOption[]>('/employees/departments')
      .then(setDepartments)
      .catch((e) => push(e instanceof Error ? e.message : 'Failed to load departments'));
  }, [canWrite, push]);

  useEffect(() => {
    if (!isDeptScopedAdmin || !lockedDepartmentId) return;
    setForm((prev) =>
      prev.departmentId === lockedDepartmentId
        ? prev
        : { ...prev, departmentId: lockedDepartmentId },
    );
  }, [isDeptScopedAdmin, lockedDepartmentId]);

  useEffect(() => {
    if (mode !== 'edit' || !id || !canWrite) return;
    let cancelled = false;
    setLoading(true);
    api<EmployeeMaster>(`/employees/${id}`)
      .then((emp) => {
        if (cancelled) return;
        const currentDepartment = emp.department;
        if (currentDepartment?.id && currentDepartment.name) {
          setDepartments((prev) =>
            prev.some((d) => d.id === currentDepartment.id)
              ? prev
              : [...prev, { id: currentDepartment.id, name: currentDepartment.name }],
          );
        }
        setForm({
          fullName: emp.user.fullName || '',
          email: emp.user.email || '',
          password: '',
          employeeCode: emp.employeeCode || '',
          designation: emp.designation || '',
          departmentId: emp.departmentId || emp.department?.id || '',
          location: emp.location || 'NOIDA',
          role: emp.user.roles?.[0]?.role.key || 'EMPLOYEE',
          reportingManagerId: emp.reportingManagerId || '',
          status: emp.status || 'ACTIVE',
        });
      })
      .catch((e) => push(e instanceof Error ? e.message : 'Failed to load employee'))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, id, canWrite, push]);

  useEffect(() => {
    if (mode !== 'edit' || !id) return;
    const fromList = allEmployees.find((e) => e.id === id);
    const roleKey = fromList?.user.roles?.[0]?.role.key;
    if (!roleKey) return;
    setForm((prev) => (prev.role === 'EMPLOYEE' || !prev.role ? { ...prev, role: roleKey } : prev));
  }, [allEmployees, id, mode]);

  if (!canWrite) return <Navigate to="/employees" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (mode === 'create') {
        await api('/employees', {
          method: 'POST',
          body: JSON.stringify({
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            password: form.password,
            employeeCode: form.employeeCode.trim(),
            designation: form.designation.trim() || undefined,
            departmentId: form.departmentId || undefined,
            location: form.location,
            role: form.role,
            reportingManagerId: form.reportingManagerId || undefined,
            status: form.status,
          }),
        });
        push('Employee created');
      } else if (id) {
        await api(`/employees/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: form.fullName.trim(),
            designation: form.designation.trim() || undefined,
            ...(form.departmentId ? { departmentId: form.departmentId } : {}),
            location: form.location,
            ...(form.reportingManagerId
              ? { reportingManagerId: form.reportingManagerId }
              : {}),
            status: form.status,
            isActive: form.status !== 'INACTIVE',
          }),
        });
        push('Employee updated');
      }
      navigate('/employees');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function setField<K extends keyof EmployeeFormState>(key: K, value: EmployeeFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="page-stack max-w-4xl">
      <PageHeader
        title={mode === 'create' ? 'Add Employee' : 'Edit Employee'}
        description={
          mode === 'create'
            ? 'Create a workforce profile using supported employee fields only.'
            : 'Update authorized fields. Task, ticket, timer, and login history stay intact.'
        }
        actions={
          <Link className="btn btn-ghost" to="/employees">
            Back to list
          </Link>
        }
      />

      {loading ? (
        <PageLoading label="Loading employee…" />
      ) : (
        <SectionCard
          title={mode === 'create' ? 'Employee profile' : 'Update profile'}
          description="Fields marked required must be filled before save."
        >
        <form onSubmit={onSubmit} className="grid md:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-sm">Employee Name</span>
            <input
              className="input"
              value={form.fullName}
              onChange={(e) => setField('fullName', e.target.value)}
              required
              minLength={2}
            />
          </label>

          <label className="space-y-1">
            <span className="text-sm">Employee Code</span>
            <input
              className="input"
              value={form.employeeCode}
              onChange={(e) => setField('employeeCode', e.target.value)}
              required
              disabled={mode === 'edit'}
            />
          </label>

          <label className="space-y-1">
            <span className="text-sm">Email Address</span>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              required
              disabled={mode === 'edit'}
            />
          </label>

          {mode === 'create' ? (
            <label className="space-y-1">
              <span className="text-sm">Temporary Password</span>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={(e) => setField('password', e.target.value)}
                required
                minLength={8}
              />
            </label>
          ) : (
            <div className="space-y-1">
              <span className="text-sm">Login Credentials</span>
              <div className="input bg-[var(--bg-muted)] text-[var(--text-muted)] flex items-center">
                Unchanged — use Change Password workflow if needed
              </div>
            </div>
          )}

          <label className="space-y-1">
            <span className="text-sm">Designation</span>
            <input
              className="input"
              value={form.designation}
              onChange={(e) => setField('designation', e.target.value)}
            />
          </label>

          <label className="space-y-1">
            <span className="text-sm">Department</span>
            <select
              className="input"
              value={form.departmentId}
              onChange={(e) => setField('departmentId', e.target.value)}
              disabled={isDeptScopedAdmin}
              required={isDeptScopedAdmin}
            >
              {!isDeptScopedAdmin ? <option value="">No department</option> : null}
              {departmentOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-sm">Location</span>
            <select
              className="input"
              value={form.location}
              onChange={(e) => setField('location', e.target.value)}
              required
            >
              <option value="NOIDA">Noida</option>
              <option value="LUCKNOW">Lucknow</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-sm">User Role</span>
            <select
              className="input"
              value={form.role}
              onChange={(e) => setField('role', e.target.value)}
              disabled={mode === 'edit'}
              required={mode === 'create'}
            >
              {roleOptions.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            {mode === 'edit' ? (
              <span className="text-[11px] text-[var(--text-muted)]">
                Role changes are not supported by the update API.
              </span>
            ) : null}
          </label>

          <label className="space-y-1">
            <span className="text-sm">Reporting Manager</span>
            <select
              className="input"
              value={form.reportingManagerId}
              onChange={(e) => setField('reportingManagerId', e.target.value)}
            >
              <option value="">None</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.user.fullName} ({m.employeeCode})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-sm">Employee Status</span>
            <select
              className="input"
              value={form.status}
              onChange={(e) => setField('status', e.target.value)}
              required
            >
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <div className="md:col-span-2 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
            Mobile number is not a supported database field and is omitted. Targets use each
            employee&apos;s work schedule weekdays × 8h — holidays are not in the API.
          </div>

          <div className="md:col-span-2 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : mode === 'create' ? 'Create Employee' : 'Save Changes'}
            </button>
            <Link className="btn btn-ghost" to="/employees">
              Cancel
            </Link>
          </div>
        </form>
        </SectionCard>
      )}
    </div>
  );
}
