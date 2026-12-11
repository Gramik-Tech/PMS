import { Link } from 'react-router-dom';

export function SupportShell({
  title,
  subtitle,
  backTo,
  children,
}: {
  title: string;
  subtitle: string;
  backTo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen relative">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(800px_420px_at_15%_-10%,rgba(47,111,87,0.14),transparent_55%),linear-gradient(180deg,#eef5f1_0%,#f4f6f3_100%)]" />
      <div className="relative z-10 mx-auto max-w-lg px-5 py-10">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link to={backTo} className="text-sm font-semibold text-[#2f6f57]">
            ← Back
          </Link>
          <img src={`${import.meta.env.BASE_URL}gramik-logo.png`} alt="Gramik" className="h-8 w-auto" />
        </div>
        <div className="card p-6 sm:p-7 space-y-5">
          <div>
            <h1 className="brand-serif text-3xl text-[#134a39]">{title}</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
