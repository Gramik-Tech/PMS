import { Link } from 'react-router-dom';
import { SupportPublicNav } from './SupportPublicNav';
import { useSupportI18n } from './supportI18n';

export function SupportLandingPage() {
  const { t } = useSupportI18n();
  const base = import.meta.env.BASE_URL;

  return (
    <div className="sd-page">
      <div className="sd-bg" aria-hidden>
        <div className="sd-wave sd-wave-1" />
        <div className="sd-wave sd-wave-2" />
        <div className="sd-wave sd-wave-3" />
        <div className="sd-glow sd-glow-tl" />
        <div className="sd-glow sd-glow-br" />
      </div>

      <SupportPublicNav active="home" />

      <main className="sd-main">
        <section className="sd-hero">
          <div className="sd-hero-copy">
            <p className="sd-eyebrow">{t('heroEyebrow')}</p>
            <h1 className="sd-hero-title">
              {t('heroTitleBefore')}{' '}
              <span className="sd-hero-highlight">{t('heroTitleHighlight')}</span>
            </h1>
            <p className="sd-hero-desc">{t('heroDescription')}</p>
          </div>

          <div className="sd-hero-visual">
            <div className="sd-hero-glow" aria-hidden />
            <img
              src={`${base}pms-support-hero.jpg`}
              alt="PMS Support Desk — laptop, headset, and ticket"
              className="sd-hero-img"
              width={720}
              height={540}
              decoding="async"
            />
          </div>

          <div className="sd-action-cards">
            <Link to="/create" className="sd-action-card sd-action-create">
              <div className="sd-action-icon" aria-hidden>
                <TicketIcon />
              </div>
              <div className="sd-action-body">
                <h2>{t('createTitle')}</h2>
                <p>{t('createDesc')}</p>
              </div>
              <span className="sd-btn-solid">{t('createCta')}</span>
            </Link>

            <Link to="/open" className="sd-action-card sd-action-track">
              <div className="sd-action-icon sd-action-icon-track" aria-hidden>
                <SearchIcon />
              </div>
              <div className="sd-action-body">
                <h2>{t('trackTitle')}</h2>
                <p>{t('trackDesc')}</p>
              </div>
              <span className="sd-btn-outline">{t('trackCta')}</span>
            </Link>
          </div>
        </section>

        <section className="sd-features" aria-label="Features">
          <Feature title={t('featQuickTitle')} desc={t('featQuickDesc')} icon={<BoltIcon />} />
          <Feature title={t('featTrackTitle')} desc={t('featTrackDesc')} icon={<LayersIcon />} />
          <Feature title={t('featTeamTitle')} desc={t('featTeamDesc')} icon={<TeamIcon />} />
          <Feature title={t('featSecureTitle')} desc={t('featSecureDesc')} icon={<ShieldIcon />} />
        </section>

        <section className="sd-help">
          <div className="sd-help-icon" aria-hidden>
            <HeadsetIcon />
          </div>
          <div className="sd-help-copy">
            <h2>{t('helpTitle')}</h2>
            <p>{t('helpDesc')}</p>
          </div>
          <Link to="/help" className="sd-help-cta">
            {t('helpCta')}
          </Link>
        </section>
      </main>
    </div>
  );
}

function Feature({
  title,
  desc,
  icon,
}: {
  title: string;
  desc: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="sd-feature">
      <div className="sd-feature-icon">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{desc}</p>
      </div>
    </div>
  );
}

function TicketIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 9.5V6.8A1.8 1.8 0 0 1 5.8 5h12.4A1.8 1.8 0 0 1 20 6.8v2.7a2 2 0 0 0 0 3.8v2.7a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16v-2.7a2 2 0 0 0 0-3.8Z"
        stroke="#00865E"
        strokeWidth="1.7"
      />
      <path d="M9 9h6M9 15h4" stroke="#00865E" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="#003c40" strokeWidth="1.8" />
      <path d="m16.2 16.2 4 4" stroke="#003c40" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M13 2 4 14h7l-1 8 10-14h-7l0-6Z"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" stroke="#00865E" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m3 12 9 5 9-5M3 16l9 5 9-5" stroke="#00865E" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function TeamIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="8" r="3" stroke="#00865E" strokeWidth="1.7" />
      <circle cx="17" cy="9" r="2.4" stroke="#00865E" strokeWidth="1.7" />
      <path
        d="M3.5 19c.6-3 2.8-4.5 5.5-4.5S14 16 14.5 19M14.5 14.8c1.6-.3 3.2.3 4.2 1.8"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3 5 6v5.5c0 4.4 2.9 7.5 7 8.5 4.1-1 7-4.1 7-8.5V6l-7-3Z"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="m9.2 12 2 2 4-4"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeadsetIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 13a8 8 0 0 1 16 0" stroke="#00865E" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="3" y="12" width="4" height="7" rx="1.5" stroke="#00865E" strokeWidth="1.8" />
      <rect x="17" y="12" width="4" height="7" rx="1.5" stroke="#00865E" strokeWidth="1.8" />
      <path d="M21 16v2a3 3 0 0 1-3 3h-4" stroke="#00865E" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
