import React, { createContext, useContext, useState } from 'react';
import {
  PlusCircle, Briefcase, Users, Map,
  BarChart3, User, Globe, Menu, X, ShieldCheck, Home
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { PosterTab, Language } from '../../types';
import { isJobOwnedByPoster } from '../../utils/jobMatching';

interface PosterLayoutProps {
  children: React.ReactNode;
  forceOverlay?: boolean;
}

const PosterMenuContext = createContext({ openMenu: () => {} });
export const usePosterMenu = () => useContext(PosterMenuContext);

export const PosterLayout: React.FC<PosterLayoutProps> = ({ children, forceOverlay = false }) => {
  const { t } = useTranslation();
  const {
    posterTab, setPosterTab, posterProfile, phone,
    language, setLanguage, jobs
  } = useAppStore();

  const [menuOpen, setMenuOpen] = useState(false);

  const myJobs = jobs.filter((j) => isJobOwnedByPoster(j, posterProfile, phone));
  const pendingCount = myJobs.filter(j => j.paymentStatus === 'pending' || j.paymentStatus === 'pending_verification').length;

  // Map-first: the 'overview' tab now shows the map home
  // Other tabs overlay on top as full-screen panels
  const isMapHome = !forceOverlay && (posterTab === 'overview' || posterTab === 'map');

  const languages: { code: Language; label: string }[] = [
    { code: 'gu', label: 'ગુજરાતી' },
    { code: 'hi', label: 'हिन्दी' },
    { code: 'en', label: 'English' }
  ];

  const overlayNavItems: { id: PosterTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'create_job', label: t('poster_nav.create_job'), icon: PlusCircle },
    { id: 'jobs', label: t('poster_nav.jobs'), icon: Briefcase },
    { id: 'workers', label: t('poster_nav.workers'), icon: Users },
    { id: 'analytics', label: t('poster_nav.analytics'), icon: BarChart3 },
    { id: 'profile', label: t('poster_nav.profile'), icon: User },
  ];

  // When on the map home, children render the PosterMapHome (full screen) 
  // No chrome needed — the map home has its own floating UI
  const menuValue = { openMenu: () => setMenuOpen(true) };

  if (isMapHome) {
    return (
      <PosterMenuContext.Provider value={menuValue}>
      <div className="min-h-screen bg-background text-primary font-body">
        {children}
        
        {/* Slide-out Menu (for accessing non-map tabs) */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 flex">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              onClick={() => setMenuOpen(false)}
            />
            {/* Menu Panel */}
            <div className="relative w-72 max-w-[80vw] h-full bg-white shadow-2xl flex flex-col animate-slide-in-left">
              {/* Header */}
              <div className="p-5 border-b border-gray-100">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-11 h-11 rounded-2xl overflow-hidden shadow-sm shrink-0">
                      <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-heading text-xl text-primary leading-none">Digital Labour Naka</span>
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-accent text-primary">
                          Poster
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-secondary truncate max-w-[150px]">
                        {posterProfile.companyName}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setMenuOpen(false)}
                    className="p-2 rounded-xl hover:bg-gray-100"
                  >
                    <X className="w-5 h-5 text-secondary" />
                  </button>
                </div>

                {/* Role Badge */}
                <div className="bg-yellow-50 border border-accent/60 rounded-2xl p-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase text-amber-900 block">
                      {t('poster_overview.badge_role')}
                    </span>
                    <span className="text-xs font-bold text-primary capitalize">
                      {posterProfile.posterType === 'staffing_agency'
                        ? t('poster_role_select.staffing_agency')
                        : posterProfile.posterType === 'individual'
                        ? t('poster_role_select.individual')
                        : t('poster_role_select.business')}
                    </span>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                </div>
              </div>

              {/* Nav Items */}
              <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
                {/* Map Home */}
                <button
                  onClick={() => { setPosterTab('overview'); setMenuOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl font-bold text-sm transition-all ${
                    isMapHome ? 'bg-primary text-white shadow-soft' : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Map className={`w-5 h-5 ${isMapHome ? 'text-accent' : 'text-secondary'}`} />
                  <span>{t('poster_nav.map')}</span>
                </button>

                {overlayNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = posterTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => { setPosterTab(item.id); setMenuOpen(false); }}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl font-bold text-sm transition-all ${
                        isActive ? 'bg-primary text-white shadow-soft' : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className={`w-5 h-5 ${isActive ? 'text-accent' : 'text-secondary'}`} />
                        <span>{item.label}</span>
                      </div>
                      {item.id === 'jobs' && pendingCount > 0 && (
                        <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                          isActive ? 'bg-accent text-primary' : 'bg-lemonRed text-white'
                        }`}>
                          {pendingCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Bottom: Language */}
              <div className="p-4 border-t border-gray-100 space-y-3">
                <div className="flex items-center justify-between px-1 text-xs font-semibold text-secondary">
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Language:</span>
                  </span>
                  <div className="flex gap-1">
                    {languages.map((l) => (
                      <button
                        key={l.code}
                        onClick={() => setLanguage(l.code)}
                        className={`px-2 py-0.5 rounded-md font-bold text-xs ${
                          language === l.code ? 'bg-primary text-white' : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {l.code.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Bottom Navigation Tabs: Home, My Works, Profile */}
        <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200/80 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] pb-[env(safe-area-inset-bottom)] max-w-3xl mx-auto">
          <div className="grid grid-cols-3 h-16 items-center px-2">
            {[
              { id: 'overview' as PosterTab, label: 'Home', icon: Home },
              { id: 'jobs' as PosterTab, label: 'My Works', icon: Briefcase, badge: pendingCount },
              { id: 'profile' as PosterTab, label: 'Profile', icon: User }
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === 'overview' ? isMapHome : posterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setPosterTab(tab.id)}
                  className={`relative flex flex-col items-center justify-center h-full py-1 transition-all ${
                    isActive ? 'text-primary' : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  {isActive && (
                    <div className="absolute top-1.5 w-12 h-8 bg-accent/40 rounded-full -z-10" />
                  )}
                  <div className="relative">
                    <Icon className={`w-5 h-5 ${isActive ? 'scale-110 stroke-[2.4]' : 'stroke-[1.8]'}`} />
                    {Boolean(tab.badge && tab.badge > 0) && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] bg-lemonRed text-white text-[10px] font-black rounded-full flex items-center justify-center px-1 border border-white">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] mt-0.5 font-bold ${isActive ? 'font-black text-primary' : ''}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
      </PosterMenuContext.Provider>
    );
  }

  // Overlay mode: when viewing create_job, jobs, workers, analytics, or profile
  // These render as full-screen overlays with a back-to-map button
  return (
    <PosterMenuContext.Provider value={menuValue}>
    <div className="min-h-screen bg-background text-primary font-body">
      {/* Top bar with back-to-map */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPosterTab('overview')}
            className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors"
          >
            <Map className="w-5 h-5 text-primary" />
          </button>
          <div className="flex items-center gap-2">
            <img src="./logo.jpg" alt="Digital Labour Naka" className="w-8 h-8 rounded-xl object-cover shadow-2xs" />
            <span className="font-heading text-lg text-primary">Digital Labour Naka</span>
            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-accent text-primary">
              Poster
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMenuOpen(true)}
            className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200"
          >
            <Menu className="w-5 h-5 text-primary" />
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="w-full max-w-3xl mx-auto px-4 py-5 pb-24">
        {children}
      </main>

      {/* Bottom Navigation Tabs: Home, My Works, Profile */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200/80 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] pb-[env(safe-area-inset-bottom)] max-w-3xl mx-auto">
        <div className="grid grid-cols-3 h-16 items-center px-2">
          {[
            { id: 'overview' as PosterTab, label: 'Home', icon: Home },
            { id: 'jobs' as PosterTab, label: 'My Works', icon: Briefcase, badge: pendingCount },
            { id: 'profile' as PosterTab, label: 'Profile', icon: User }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = posterTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setPosterTab(tab.id)}
                className={`relative flex flex-col items-center justify-center h-full py-1 transition-all ${
                  isActive ? 'text-primary' : 'text-gray-400 hover:text-gray-600'
                }`}
              >
                {isActive && (
                  <div className="absolute top-1.5 w-12 h-8 bg-accent/40 rounded-full -z-10" />
                )}
                <div className="relative">
                  <Icon className={`w-5 h-5 ${isActive ? 'scale-110 stroke-[2.4]' : 'stroke-[1.8]'}`} />
                  {Boolean(tab.badge && tab.badge > 0) && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] bg-lemonRed text-white text-[10px] font-black rounded-full flex items-center justify-center px-1 border border-white">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-0.5 font-bold ${isActive ? 'font-black text-primary' : ''}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slide-out menu (reused) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[80vw] h-full bg-white shadow-2xl flex flex-col">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img src="./logo.jpg" alt="Digital Labour Naka" className="w-8 h-8 rounded-xl object-cover shadow-2xs" />
                <span className="font-heading text-lg text-primary">Digital Labour Naka</span>
              </div>
              <button onClick={() => setMenuOpen(false)} className="p-2 rounded-xl hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
              <button
                onClick={() => { setPosterTab('overview'); setMenuOpen(false); }}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl font-bold text-sm text-gray-700 hover:bg-gray-100"
              >
                <Map className="w-5 h-5 text-secondary" />
                <span>{t('poster_nav.map')}</span>
              </button>
              {overlayNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = posterTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => { setPosterTab(item.id); setMenuOpen(false); }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl font-bold text-sm transition-all ${
                      isActive ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${isActive ? 'text-accent' : 'text-secondary'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </div>
    </PosterMenuContext.Provider>
  );
};
