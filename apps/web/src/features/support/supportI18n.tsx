import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type SupportLocale = 'en' | 'hi';

type Dict = Record<string, string>;

const en: Dict = {
  brandSubtitle: 'Gramik PMS – Support Desk',
  navHome: 'Home',
  navCreate: 'Create Ticket',
  navTrack: 'My Ticket',
  navHelp: 'Help / FAQ',
  langLabel: 'हिंदी/En',
  techLogin: 'Tech Team Login',
  heroEyebrow: 'GRAMIK PMS – SUPPORT DESK',
  heroTitleBefore: 'Raise & Track Your',
  heroTitleHighlight: 'Support Ticket',
  heroDescription:
    'Report an issue, request support, or track the status of your existing ticket — anytime, anywhere.',
  createTitle: 'Create Ticket',
  createDesc: 'Raise a new request, issue, or support ticket.',
  createCta: 'Create a Ticket →',
  trackTitle: 'My Ticket',
  trackDesc: 'View, track and get updates on tickets you raised.',
  trackCta: 'Open My Tickets →',
  featQuickTitle: 'Quick Support',
  featQuickDesc: 'Raise and get faster resolution.',
  featTrackTitle: 'Track in Real-Time',
  featTrackDesc: 'Check status and updates anytime.',
  featTeamTitle: 'Dedicated Tech Team',
  featTeamDesc: 'Get help from the right team.',
  featSecureTitle: 'Secure & Verified',
  featSecureDesc: 'Secure email-based verification.',
  helpTitle: 'Need Help?',
  helpDesc: 'Find answers to common questions or learn how to use the support desk.',
  helpCta: 'View Help / FAQ →',
  helpPageTitle: 'Help / FAQ',
  helpPageSubtitle: 'Common questions about the Gramik PMS Support Desk.',
  faq1q: 'Do I need a PMS account to raise a ticket?',
  faq1a: 'No. Enter your email, verify the one-time code (OTP), then submit your ticket.',
  faq2q: 'How do I track an existing ticket?',
  faq2a:
    'Use Track Ticket, verify the same email used when the ticket was created, then open any ticket listed for that inbox.',
  faq3q: 'Who can see my tickets?',
  faq3a:
    'Only you (after email OTP verification) and the Gramik tech team. Guests cannot see tickets for other email addresses.',
  faq4q: 'What happens after I submit?',
  faq4a:
    'You receive a unique ticket number by email confirmation. The tech team reviews and replies on the ticket thread.',
  faq5q: 'How do tech team members sign in?',
  faq5a: 'Use Tech Team Login with your PMS credentials. That portal is separate from guest ticket access.',
  backHome: '← Back to home',
};

const hi: Dict = {
  brandSubtitle: 'Gramik PMS – सपोर्ट डेस्क',
  navHome: 'होम',
  navCreate: 'टिकट बनाएँ',
  navTrack: 'मेरा टिकट',
  navHelp: 'मदद / FAQ',
  langLabel: 'हिंदी/En',
  techLogin: 'टेक टीम लॉगिन',
  heroEyebrow: 'GRAMIK PMS – SUPPORT DESK',
  heroTitleBefore: 'अपना सपोर्ट टिकट',
  heroTitleHighlight: 'बनाएँ और ट्रैक करें',
  heroDescription:
    'समस्या रिपोर्ट करें, सहायता माँगें, या अपने मौजूदा टिकट की स्थिति कभी भी, कहीं भी जाँचें।',
  createTitle: 'टिकट बनाएँ',
  createDesc: 'नया अनुरोध, समस्या या सपोर्ट टिकट दर्ज करें।',
  createCta: 'टिकट बनाएँ →',
  trackTitle: 'मेरा टिकट',
  trackDesc: 'अपने उठाए गए टिकट देखें, ट्रैक करें और अपडेट पाएँ।',
  trackCta: 'मेरे टिकट खोलें →',
  featQuickTitle: 'त्वरित सहायता',
  featQuickDesc: 'टिकट बनाएँ और तेज़ी से समाधान पाएँ।',
  featTrackTitle: 'रियल-टाइम ट्रैकिंग',
  featTrackDesc: 'स्थिति और अपडेट कभी भी जाँचें।',
  featTeamTitle: 'समर्पित टेक टीम',
  featTeamDesc: 'सही टीम से मदद पाएँ।',
  featSecureTitle: 'सुरक्षित और सत्यापित',
  featSecureDesc: 'ईमेल आधारित सुरक्षित सत्यापन।',
  helpTitle: 'मदद चाहिए?',
  helpDesc: 'सामान्य प्रश्नों के उत्तर देखें या सपोर्ट डेस्क का उपयोग सीखें।',
  helpCta: 'मदद / FAQ देखें →',
  helpPageTitle: 'मदद / FAQ',
  helpPageSubtitle: 'Gramik PMS सपोर्ट डेस्क से जुड़े सामान्य प्रश्न।',
  faq1q: 'क्या टिकट बनाने के लिए PMS अकाउंट चाहिए?',
  faq1a: 'नहीं। अपना ईमेल दर्ज करें, OTP सत्यापित करें, फिर टिकट जमा करें।',
  faq2q: 'मौजूदा टिकट कैसे ट्रैक करें?',
  faq2a:
    'Track Ticket चुनें, वही ईमेल सत्यापित करें जिससे टिकट बना था, फिर सूची से टिकट खोलें।',
  faq3q: 'मेरे टिकट कौन देख सकता है?',
  faq3a:
    'केवल आप (ईमेल OTP के बाद) और Gramik टेक टीम। अन्य ईमेल के टिकट दिखाई नहीं देते।',
  faq4q: 'सबमिट के बाद क्या होता है?',
  faq4a:
    'आपको ईमेल पर यूनिक टिकट नंबर मिलता है। टेक टीम समीक्षा कर टिकट थ्रेड पर जवाब देती है।',
  faq5q: 'टेक टीम कैसे लॉगिन करे?',
  faq5a: 'Tech Team Login से PMS क्रेडेंशियल उपयोग करें। यह गेस्ट टिकट एक्सेस से अलग है।',
  backHome: '← होम पर वापस',
};

const dictionaries: Record<SupportLocale, Dict> = { en, hi };

type SupportI18nValue = {
  locale: SupportLocale;
  setLocale: (locale: SupportLocale) => void;
  toggleLocale: () => void;
  t: (key: keyof typeof en) => string;
};

const SupportI18nContext = createContext<SupportI18nValue | null>(null);

const STORAGE_KEY = 'pms-support-locale';

export function SupportI18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<SupportLocale>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'hi' || stored === 'en') return stored;
    } catch {
      /* ignore */
    }
    return 'en';
  });

  const setLocale = useCallback((next: SupportLocale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'en' ? 'hi' : 'en');
  }, [locale, setLocale]);

  const t = useCallback(
    (key: keyof typeof en) => dictionaries[locale][key] || dictionaries.en[key] || key,
    [locale],
  );

  const value = useMemo(
    () => ({ locale, setLocale, toggleLocale, t }),
    [locale, setLocale, toggleLocale, t],
  );

  return <SupportI18nContext.Provider value={value}>{children}</SupportI18nContext.Provider>;
}

export function useSupportI18n() {
  const ctx = useContext(SupportI18nContext);
  if (!ctx) {
    return {
      locale: 'en' as SupportLocale,
      setLocale: () => undefined,
      toggleLocale: () => undefined,
      t: (key: keyof typeof en) => en[key] || key,
    };
  }
  return ctx;
}
