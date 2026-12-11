import { FormEvent, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

export function LoginPage() {
  const { user, login, loading } = useAuth();
  const { push } = useToast();
  const [email, setEmail] = useState('admin@pms.local');
  const [password, setPassword] = useState('ChangeMeAdmin123!');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      push('Welcome to Gramik PMS');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <section className="relative hidden lg:block overflow-hidden bg-[#134a39] text-white p-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(47,111,87,0.45),transparent_40%),radial-gradient(circle_at_80%_70%,rgba(255,255,255,0.08),transparent_35%)]" />
        <div className="relative z-10 h-full flex flex-col justify-between">
          <div>
            <img src="/gramik-logo.png" alt="Gramik" className="h-12 w-auto brightness-0 invert mb-6" />
            <div className="brand-serif text-5xl">Gramik PMS</div>
            <p className="mt-4 max-w-md text-white/75 text-lg leading-relaxed">
              Gramik PMS web portal for admins and employees — projects, tasks, monitoring,
              and activity.
            </p>
          </div>
          <ul className="space-y-2 text-sm text-white/65">
            <li>Visible monitoring indicator required</li>
            <li>No keylogging, clipboard, webcam, or microphone capture</li>
            <li>Screenshots only during scheduled work hours</li>
          </ul>
        </div>
      </section>

      <section className="grid place-items-center p-6">
        <form onSubmit={onSubmit} className="card w-full max-w-md p-7 space-y-4">
          <div>
            <h1 className="brand-serif text-3xl">Sign in</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Use your PMS account credentials.
            </p>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Email</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Password</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button className="btn btn-primary w-full" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
          <div className="text-center text-sm text-[var(--text-muted)] pt-1">
            Need help without an account?{' '}
            <Link to="/support" className="font-semibold text-[var(--accent)]">
              Create or open a ticket
            </Link>
          </div>
          <div className="text-xs text-[var(--text-muted)] space-y-1 pt-1">
            <div>Admin: admin@pms.local / ChangeMeAdmin123!</div>
            <div>Employee: emp@pms.local / ChangeMeEmp123!</div>
          </div>
        </form>
      </section>
    </div>
  );
}
