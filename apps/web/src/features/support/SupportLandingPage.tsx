import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo';

export function SupportLandingPage() {
  return (
    <div className="support-page">
      <aside className="support-brand">
        <div>
          <BrandLogo onDark className="support-brand-logo" />
          <div className="text-xs text-white/60 mt-2">Gramik PMS · Support desk</div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-teal-200 mb-2">Guest access</div>
          <h1 className="text-3xl font-semibold tracking-tight leading-tight">
            Raise or track a ticket with your email
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white/70">
            A one-time code confirms the inbox. No PMS account is required.
          </p>
        </div>
        <div className="support-steps">
          <div>
            <b>1</b>
            <span>Enter the email that should receive updates.</span>
          </div>
          <div>
            <b>2</b>
            <span>Confirm the one-time code sent to that inbox.</span>
          </div>
          <div>
            <b>3</b>
            <span>Create a request, or open tickets already tied to the email.</span>
          </div>
        </div>
      </aside>

      <main className="support-main">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-[0.14em] text-[var(--accent)] font-semibold">
              Support
            </div>
            <h2 className="text-xl font-semibold mt-1">Choose an action</h2>
          </div>
          <Link to="/login" className="btn btn-primary">
            Login
          </Link>
        </div>

        <div className="support-actions">
          <Link to="/support/create" className="card support-action">
            <div className="support-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="font-semibold">Create ticket</div>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Describe the issue, verify the email, and receive a ticket number.
              </p>
            </div>
            <span className="btn btn-primary">Start a request</span>
          </Link>

          <Link to="/support/open" className="card support-action">
            <div className="support-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 7.5h16M4 12h16M4 16.5h10"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div>
              <div className="font-semibold">Open ticket</div>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Confirm the email used earlier and review status or replies.
              </p>
            </div>
            <span className="btn btn-ghost">Track existing</span>
          </Link>
        </div>

        <p className="mt-6 text-sm text-[var(--text-muted)]">
          OTP is emailed only. Guests do not need a password or PMS login.
        </p>
      </main>
    </div>
  );
}
