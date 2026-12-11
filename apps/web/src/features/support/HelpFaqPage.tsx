import { Link } from 'react-router-dom';
import { SupportPublicNav } from './SupportPublicNav';
import { useSupportI18n } from './supportI18n';

export function HelpFaqPage() {
  const { t } = useSupportI18n();

  const faqs = [
    { q: t('faq1q'), a: t('faq1a') },
    { q: t('faq2q'), a: t('faq2a') },
    { q: t('faq3q'), a: t('faq3a') },
    { q: t('faq4q'), a: t('faq4a') },
    { q: t('faq5q'), a: t('faq5a') },
  ];

  return (
    <div className="sd-page sd-page-sub">
      <div className="sd-bg" aria-hidden>
        <div className="sd-wave sd-wave-1" />
        <div className="sd-wave sd-wave-2" />
        <div className="sd-glow sd-glow-tl" />
      </div>

      <SupportPublicNav active="help" />

      <main className="sd-sub-main">
        <div className="sd-sub-card">
          <Link to="/" className="sd-back-link">
            {t('backHome')}
          </Link>
          <h1 className="sd-sub-title">{t('helpPageTitle')}</h1>
          <p className="sd-sub-subtitle">{t('helpPageSubtitle')}</p>

          <div className="sd-faq-list">
            {faqs.map((item) => (
              <details key={item.q} className="sd-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
