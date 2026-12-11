import { Link, NavLink } from 'react-router-dom';
import { BrandLogo } from '../../components/BrandLogo';
import { useSupportI18n } from './supportI18n';

type Props = {
  active?: 'home' | 'create' | 'track' | 'help';
};

export function SupportPublicNav({ active = 'home' }: Props) {
  const { t, toggleLocale, locale } = useSupportI18n();

  return (
    <header className="sd-nav">
      <div className="sd-nav-inner">
        <Link to="/" className="sd-brand" aria-label="Gramik PMS Support Desk home">
          <BrandLogo onDark className="sd-brand-logo" />
          <span className="sd-brand-divider" aria-hidden />
          <span className="sd-brand-title">{t('brandSubtitle')}</span>
        </Link>

        <nav className="sd-nav-links" aria-label="Support desk">
          <NavItem to="/" label={t('navHome')} active={active === 'home'} icon="home" end />
          <NavItem to="/create" label={t('navCreate')} active={active === 'create'} icon="create" />
          <NavItem to="/open" label={t('navTrack')} active={active === 'track'} icon="track" />
          <NavItem to="/help" label={t('navHelp')} active={active === 'help'} icon="help" />

          <button
            type="button"
            className="sd-nav-item sd-lang"
            onClick={toggleLocale}
            aria-label="Toggle language"
          >
            <Icon name="globe" />
            <span>{locale === 'en' ? 'हिंदी/En' : 'En/हिंदी'}</span>
            <Icon name="chevron" />
          </button>
        </nav>

        <Link to="/login" className="sd-tech-login">
          {t('techLogin')}
        </Link>
      </div>
    </header>
  );
}

function NavItem({
  to,
  label,
  active,
  icon,
  end,
}: {
  to: string;
  label: string;
  active: boolean;
  icon: 'home' | 'create' | 'track' | 'help';
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={() => `sd-nav-item${active ? ' is-active' : ''}`}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </NavLink>
  );
}

function Icon({ name }: { name: 'home' | 'create' | 'track' | 'help' | 'globe' | 'chevron' }) {
  if (name === 'home') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === 'create') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M8 3h6l4 4v14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path d="M14 3v4h4M12 11v6M9 14h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === 'track') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === 'help') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.7.4-1.3 1-1.3 1.9V14"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <circle cx="12" cy="17" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (name === 'globe') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
