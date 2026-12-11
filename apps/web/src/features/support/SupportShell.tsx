import { Link } from 'react-router-dom';
import { SupportPublicNav } from './SupportPublicNav';
import { useSupportI18n } from './supportI18n';

export function SupportShell({
  title,
  subtitle,
  backTo,
  activeNav,
  children,
}: {
  title: string;
  subtitle: string;
  backTo: string;
  activeNav?: 'home' | 'create' | 'track' | 'help';
  children: React.ReactNode;
}) {
  const { t } = useSupportI18n();

  return (
    <div className="sd-page sd-page-sub">
      <div className="sd-bg" aria-hidden>
        <div className="sd-wave sd-wave-1" />
        <div className="sd-wave sd-wave-2" />
        <div className="sd-glow sd-glow-tl" />
      </div>

      <SupportPublicNav active={activeNav} />

      <main className="sd-sub-main">
        <div className="sd-sub-card">
          <Link to={backTo} className="sd-back-link">
            {t('backHome')}
          </Link>
          <h1 className="sd-sub-title">{title}</h1>
          <p className="sd-sub-subtitle">{subtitle}</p>
          <div className="sd-sub-body">{children}</div>
        </div>
      </main>
    </div>
  );
}
