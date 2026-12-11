import { Link } from 'react-router-dom';
import { SupportPublicNav } from './SupportPublicNav';

type Props = {
  activeNav: 'create' | 'track';
  eyebrow?: string;
  title: string;
  description: string;
  children: React.ReactNode;
};

export function GuestFlowLayout({
  activeNav,
  eyebrow = 'Gramik PMS – Support Desk',
  title,
  description,
  children,
}: Props) {
  const base = import.meta.env.BASE_URL;

  return (
    <div className="gf-page">
      <div className="gf-hero">
        <div className="gf-hero-bg" aria-hidden>
          <div className="gf-wave gf-wave-1" />
          <div className="gf-wave gf-wave-2" />
          <div className="gf-glow" />
        </div>

        <SupportPublicNav active={activeNav} />

        <div className="gf-hero-inner">
          <div className="gf-hero-copy">
            <p className="gf-eyebrow">{eyebrow}</p>
            <h1 className="gf-title">{title}</h1>
            <p className="gf-desc">{description}</p>
          </div>
          <div className="gf-hero-visual">
            <div className="gf-hero-glow" aria-hidden />
            <img
              src={`${base}pms-support-hero.jpg`}
              alt=""
              className="gf-hero-img"
              width={560}
              height={420}
              decoding="async"
            />
          </div>
        </div>
      </div>

      <main className="gf-main">
        <div className="gf-card-wrap">{children}</div>

        <section className="gf-features" aria-label="Benefits">
          <Feature icon={<BoltIcon />} title="Quick Support" desc="Get help faster." />
          <Feature icon={<ShieldIcon />} title="Secure & Verified" desc="Your data is safe." />
          <Feature icon={<ClockIcon />} title="Track in Real-Time" desc="Know the status." />
          <Feature icon={<HeadsetIcon />} title="Dedicated Team" desc="We're here to help." />
        </section>

        <section className="gf-help">
          <div className="gf-help-icon" aria-hidden>
            <HelpIcon />
          </div>
          <p className="gf-help-text">
            <strong>Need Help?</strong> Find answers to common questions or learn how to use the
            support desk.
          </p>
          <Link to="/help" className="gf-help-cta">
            View Help / FAQ
            <ExternalIcon />
          </Link>
        </section>
      </main>
    </div>
  );
}

function Feature({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="gf-feature">
      <div className="gf-feature-icon">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{desc}</p>
      </div>
    </div>
  );
}

function BoltIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M13 2 4 14h7l-1 8 10-14h-7l0-6Z" stroke="#00865E" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3 5 6v5.5c0 4.4 2.9 7.5 7 8.5 4.1-1 7-4.1 7-8.5V6l-7-3Z"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="#00865E" strokeWidth="1.7" />
      <path d="M12 8v4.5l3 1.5" stroke="#00865E" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function HeadsetIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 13a8 8 0 0 1 16 0" stroke="#00865E" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="3" y="12" width="4" height="7" rx="1.4" stroke="#00865E" strokeWidth="1.7" />
      <rect x="17" y="12" width="4" height="7" rx="1.4" stroke="#00865E" strokeWidth="1.7" />
    </svg>
  );
}

function HelpIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="#00865E" strokeWidth="1.7" />
      <path
        d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.7.4-1.3 1-1.3 1.9V14"
        stroke="#00865E"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="12" cy="17" r="1" fill="#00865E" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M14 5h5v5M19 5 10 14M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
