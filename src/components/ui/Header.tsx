import React, { useState } from 'react';
import { Globe, Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { Language } from '../../types';

interface HeaderProps {
  onOpenSettings?: () => void;
  showInstallBanner?: boolean;
  onInstallClick?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSettings,
  showInstallBanner,
  onInstallClick
}) => {
  const { t } = useTranslation();
  const { language, setLanguage, isAvailableToday, notifications, setActiveTab } = useAppStore();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const unreadCount = notifications.filter(n => !n.read).length;

  const languages: { code: Language; label: string; script: string }[] = [
    { code: 'gu', label: 'Gujarati', script: 'ગુજરાતી' },
    { code: 'hi', label: 'Hindi', script: 'हिन्दी' },
    { code: 'en', label: 'English', script: 'EN' }
  ];

  const handleSelectLang = (code: Language) => {
    setLanguage(code);
    setLangMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-2xs max-w-lg mx-auto">
      <div className="flex items-center justify-between px-4 py-3">
        {/* Digital Labour Naka Brand */}
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl overflow-hidden shadow-soft shrink-0">
            <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-heading text-2xl tracking-wide text-primary leading-none">
                Digital Labour Naka
              </span>
              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-sm bg-accent text-primary">
                Worker
              </span>
            </div>
            <p className="text-[11px] font-semibold text-secondary leading-tight flex items-center gap-1">
              <span
                className={`w-2 h-2 rounded-full ${
                  isAvailableToday ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'
                }`}
              />
              {isAvailableToday ? t('home.status_available') : t('home.status_unavailable')}
            </p>
          </div>
        </div>

        {/* Right Actions: Notifications & Language Selector */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 border border-gray-200 text-primary active:scale-95 transition-all"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] bg-lemonRed text-white text-[9px] font-black rounded-full flex items-center justify-center px-1">
                {unreadCount}
              </span>
            )}
          </button>
          {/* Quick Language Switcher Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen(!langMenuOpen)}
              aria-label="Change language"
              aria-expanded={langMenuOpen}
              className="flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-full bg-gray-100 hover:bg-gray-200 border border-gray-200 text-xs font-bold text-primary active:scale-95 transition-all"
            >
              <Globe className="w-3.5 h-3.5 text-secondary" />
              <span className="uppercase">{language}</span>
              <span className="text-gray-400 text-[10px]">▼</span>
            </button>

            {langMenuOpen && (
              <div className="absolute right-0 mt-2 w-36 bg-card rounded-2xl shadow-soft-lg border border-gray-100 py-1.5 z-50">
                {languages.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => handleSelectLang(lang.code)}
                    className={`w-full text-left px-3 py-2 text-sm font-semibold flex items-center justify-between hover:bg-gray-50 ${
                      language === lang.code ? 'bg-accent/25 text-primary font-bold' : 'text-gray-700'
                    }`}
                  >
                    <span>{lang.script}</span>
                    {language === lang.code && <span className="text-emerald-600 font-bold">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
