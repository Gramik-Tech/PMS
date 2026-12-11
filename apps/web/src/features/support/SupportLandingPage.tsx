import { Link } from 'react-router-dom';

export function SupportLandingPage() {
  return (
    <div className="min-h-screen relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_480px_at_12%_-8%,rgba(47,111,87,0.18),transparent_55%),radial-gradient(700px_420px_at_92%_8%,rgba(19,74,57,0.12),transparent_50%),linear-gradient(180deg,#eef5f1_0%,#f4f6f3_48%,#eef2ef_100%)]" />
      <div className="pointer-events-none absolute -left-24 top-40 h-72 w-72 rounded-full bg-[#2f6f57]/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-[#134a39]/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-5xl px-5 py-10 sm:py-14">
        <header className="flex items-center justify-between gap-4 mb-12 sm:mb-16">
          <div className="flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}gramik-logo.png`} alt="Gramik" className="h-10 w-auto" />
            <div>
              <div className="text-sm font-semibold tracking-wide text-[#134a39]">Gramik PMS</div>
              <div className="text-xs text-[var(--text-muted)]">Support desk</div>
            </div>
          </div>
          <Link to="/login" className="btn btn-ghost text-sm">
            Login
          </Link>
        </header>

        <section className="max-w-2xl mb-10 sm:mb-12">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#2f6f57] mb-3">
            No account needed
          </p>
          <h1 className="brand-serif text-4xl sm:text-5xl text-[#134a39] leading-[1.08]">
            Raise or track a support ticket with your email
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-xl">
            We verify you with a one-time code sent to your inbox. Create a new request, or open
            existing tickets tied to the same email.
          </p>
        </section>

        <div className="grid gap-4 sm:gap-5 md:grid-cols-2">
          <Link
            to="/create"
            className="group card p-6 sm:p-7 transition duration-200 hover:-translate-y-0.5 hover:border-[#2f6f57]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6f57]/40"
          >
            <div className="h-11 w-11 rounded-xl bg-[#e7f3ee] text-[#2f6f57] grid place-items-center mb-5 transition group-hover:scale-105">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M12 5v14M5 12h14"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-[#134a39]">Create ticket</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
              Describe your issue, verify your email with OTP, and get a ticket number instantly.
            </p>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2f6f57]">
              Start a request
              <span aria-hidden className="transition group-hover:translate-x-0.5">
                →
              </span>
            </span>
          </Link>

          <Link
            to="/open"
            className="group card p-6 sm:p-7 transition duration-200 hover:-translate-y-0.5 hover:border-[#2f6f57]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6f57]/40"
          >
            <div className="h-11 w-11 rounded-xl bg-[#e7f3ee] text-[#2f6f57] grid place-items-center mb-5 transition group-hover:scale-105">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 7.5h16M4 12h16M4 16.5h10"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-[#134a39]">Open ticket</h2>
            <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
              Enter the email you used earlier, confirm the OTP, and review status or replies.
            </p>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#2f6f57]">
              Track existing
              <span aria-hidden className="transition group-hover:translate-x-0.5">
                →
              </span>
            </span>
          </Link>
        </div>

        <p className="mt-10 text-xs sm:text-sm text-[var(--text-muted)]">
          OTP is emailed only — no password, no PMS login required for guests.
        </p>
      </div>
    </div>
  );
}
