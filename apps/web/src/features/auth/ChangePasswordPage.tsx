import { FormEvent, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';

export function ChangePasswordPage() {
  const { user, loading, refreshUser, homePath, logout } = useAuth();
  const { push } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <div className="login-page sd-login-page auth-loading">
        <div className="auth-loading-brand">
          <div className="page-loading-spinner" aria-hidden />
          <span>Loading…</span>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user && !user.mustChangePassword) {
    return <Navigate to={homePath} replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      push('New password and confirm password do not match');
      return;
    }
    if (newPassword.length < 8) {
      push('New password must be at least 8 characters');
      return;
    }
    if (newPassword === currentPassword) {
      push('New password must be different from current password');
      return;
    }

    setSubmitting(true);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await refreshUser();
      push('Password updated. Continue to PMS.');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page sd-login-page">
      <form onSubmit={onSubmit} className="card login-card space-y-4">
        <div className="text-center sm:text-left">
          <BrandLogo className="shell-logo shell-logo-lg mx-auto sm:mx-0" />
          <div className="text-xs text-[var(--text-muted)] mt-2">First login security check</div>
        </div>
        <div>
          <h1 className="brand-serif text-2xl">Change password</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1.5">
            You must set a new password before using PMS. Current temporary password was shared by
            admin.
          </p>
        </div>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Current password</span>
          <input
            className="input"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="current-password"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">New password</span>
          <input
            className="input"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Confirm new password</span>
          <input
            className="input"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </label>
        <button className="btn btn-primary w-full" disabled={submitting}>
          {submitting ? 'Updating…' : 'Save new password'}
        </button>
        <button
          type="button"
          className="btn btn-ghost w-full"
          onClick={() => void logout()}
          disabled={submitting}
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
