import { Link } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo';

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
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-lg px-5 py-8">
        <div className="mb-5 flex items-center justify-between gap-3">
          <Link to={backTo} className="text-sm font-semibold text-[var(--accent)]">
            ← Back
          </Link>
          <BrandLogo />
        </div>
        <div className="card p-5 sm:p-6 space-y-5">
          <div>
            <h1 className="brand-serif text-2xl text-[var(--text)]">{title}</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
