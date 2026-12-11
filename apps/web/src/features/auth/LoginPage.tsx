import { FormEvent, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

export function LoginPage() {
  const { user, login, loading } = useAuth();
  const { push } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }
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
    <div className="login-page sd-login-page">
      <form onSubmit={onSubmit} className="card login-card space-y-4">
        <div>
          <BrandLogo className="shell-logo shell-logo-lg" />
          <div className="text-xs text-[var(--text-muted)] mt-2">
            Gramik PMS · Tech Team
          </div>
        </div>
        <div>
          <h1 className="brand-serif text-2xl">Tech Team Login</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Sign in with your PMS credentials. Guest ticket access stays on the public support desk.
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
        <Link to="/" className="block text-center text-sm font-medium text-[var(--accent)]">
          Back to support desk
        </Link>
      </form>
    </div>
  );
}
