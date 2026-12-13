import React, { useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { useAppStore } from './store/useAppStore';
import { Job } from './types';

// UI Components
import { Header } from './components/ui/Header';
import { BottomNavigation } from './components/ui/BottomNavigation';
import { Toast } from './components/ui/Toast';
import { JobDetailsModal } from './components/jobs/JobDetailsModal';
import { WorkerCheckInModal } from './components/worker/WorkerCheckInModal';

// Worker Screens
import { AuthScreen } from './screens/AuthScreen';
import { LanguageSelectScreen } from './screens/LanguageSelectScreen';
import { RoleSelectionScreen } from './screens/RoleSelectionScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { WorkerMapHome } from './screens/WorkerMapHome';
import { JobsScreen } from './screens/JobsScreen';
import { MyWorkScreen } from './screens/MyWorkScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';

// Job Poster Components & Screens
import { PosterLayout } from './components/poster/PosterLayout';
import { PosterMapHome } from './screens/poster/PosterMapHome';
import { PosterCreateJobScreen } from './screens/poster/PosterCreateJobScreen';
import { PosterJobsScreen } from './screens/poster/PosterJobsScreen';
import { PosterJobDetailScreen } from './screens/poster/PosterJobDetailScreen';
import { PosterWorkersScreen } from './screens/poster/PosterWorkersScreen';
import { PosterAnalyticsScreen } from './screens/poster/PosterAnalyticsScreen';
import { PosterProfileScreen } from './screens/poster/PosterProfileScreen';
import { PosterRoleSelectModal } from './screens/poster/PosterRoleSelectModal';
import { PosterOnboardingScreen } from './screens/poster/PosterOnboardingScreen';
import { AdminDashboardScreen } from './screens/admin/AdminDashboardScreen';
import { DownloadLandingPage } from './screens/DownloadLandingPage';
import { AppUpdateModal } from './components/ui/AppUpdateModal';
import { RatingPopupModal } from './components/ui/RatingPopupModal';
import {
  fetchLatestVersion,
  isNewerVersion,
  isSelfUpdateEnabled,
  RemoteVersionInfo,
  CURRENT_APP_VERSION,
  CURRENT_BUILD_NUMBER
} from './services/appUpdateService';

export const App: React.FC = () => {
  const { 
    currentPortal,
    isAuthenticated, 
    hasSelectedLanguage, 
    isOnboarded, 
    isPosterOnboarded,
    activeTab, 
    setActiveTab,
    posterTab,
    setPosterTab,
    selectedJobForDetails, 
    closeJobDetails,
    checkInModalJob,
    setCheckInModalJob,
    hasSelectedPosterRole,
    hasSelectedRole,
    syncFromCloud,
    syncPublicFromCloud,
    syncPendingDraftBootLifecycle,
    markAppBackgrounded,
    markAppResumed
  } = useAppStore();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [selectedPosterJob, setSelectedPosterJob] = useState<Job | null>(null);
  const [posterRoleModalOpen, setPosterRoleModalOpen] = useState(false);
  const isGitHubPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
  const [showDownloadPage, setShowDownloadPage] = useState(
    typeof window !== 'undefined' && (
      (isGitHubPages && window.location.hash !== '#app') ||
      window.location.hash === '#download' ||
      window.location.pathname === '/download'
    )
  );
  const [updateInfo, setUpdateInfo] = useState<RemoteVersionInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  React.useEffect(() => {
    const handleHash = () => {
      setShowDownloadPage(
        (isGitHubPages && window.location.hash !== '#app') ||
        window.location.hash === '#download' ||
        window.location.pathname === '/download'
      );
    };
    window.addEventListener('hashchange', handleHash);

    // Automatic version check against remote version.json (sideload/web only; disabled on Google Play flavor)
    const checkForUpdates = () => {
      if (!isSelfUpdateEnabled()) return;
      fetchLatestVersion().then((info) => {
        if (info && isNewerVersion(info.version, CURRENT_APP_VERSION, info.buildNumber, CURRENT_BUILD_NUMBER)) {
          setUpdateInfo(info);
          setShowUpdateModal(true);
        }
      });
    };
    checkForUpdates();
    const updateTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkForUpdates();
      }
    }, 60000);

    // Low-latency live updates (every 5s while visible) + full admin sync
    if (currentPortal === 'admin') {
      syncFromCloud();
    } else {
      syncPublicFromCloud();
    }

    const liveInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (currentPortal === 'admin') syncFromCloud();
        else syncPublicFromCloud();
      }
    }, 5000);

    return () => {
      window.removeEventListener('hashchange', handleHash);
      clearInterval(liveInterval);
      clearInterval(updateTimer);
    };
  }, [isGitHubPages, currentPortal, syncFromCloud, syncPublicFromCloud]);

  // App lifecycle detection for mandatory exit-and-reopen payment verification (Web + Android APK)
  React.useEffect(() => {
    syncPendingDraftBootLifecycle();

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        markAppBackgrounded();
      } else if (document.visibilityState === 'visible') {
        markAppResumed();
      }
    };
    const handlePageHide = () => {
      markAppBackgrounded();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    let capListenerHandle: { remove: () => Promise<void> } | null = null;
    try {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          markAppBackgrounded();
        } else {
          markAppResumed();
        }
      })
        .then((handle) => {
          capListenerHandle = handle;
        })
        .catch(() => {});
    } catch {}

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      capListenerHandle?.remove().catch(() => {});
    };
  }, [syncPendingDraftBootLifecycle, markAppBackgrounded, markAppResumed]);

  // Android hardware back button & browser popstate navigation handler
  React.useEffect(() => {
    (window as any).__lemonHandleBack = () => {
      if ((window as any).__lemonCloseSubModal) {
        (window as any).__lemonCloseSubModal();
        return true;
      }
      if (showUpdateModal) {
        setShowUpdateModal(false);
        return true;
      }
      if (showDownloadPage && !isGitHubPages) {
        window.location.hash = '';
        setShowDownloadPage(false);
        return true;
      }
      if (selectedJobForDetails) {
        closeJobDetails();
        return true;
      }
      if (checkInModalJob) {
        setCheckInModalJob(null);
        return true;
      }
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        return true;
      }
      if (selectedPosterJob) {
        setSelectedPosterJob(null);
        return true;
      }
      if (posterRoleModalOpen) {
        setPosterRoleModalOpen(false);
        return true;
      }
      if (currentPortal === 'worker' && activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      if (currentPortal === 'job_poster' && posterTab !== 'overview') {
        setPosterTab('overview');
        return true;
      }
      return false;
    };

    const onPopState = () => {
      const handled = (window as any).__lemonHandleBack?.();
      if (handled) {
        window.history.pushState({ lemon: true }, '');
      }
    };

    window.history.pushState({ lemon: true }, '');
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      delete (window as any).__lemonHandleBack;
    };
  }, [
    showUpdateModal, showDownloadPage, isGitHubPages, selectedJobForDetails,
    checkInModalJob, isSettingsOpen, selectedPosterJob, posterRoleModalOpen,
    currentPortal, activeTab, posterTab, closeJobDetails, setCheckInModalJob,
    setActiveTab, setPosterTab
  ]);

  // Public Download & QR Landing Page
  if (showDownloadPage) {
    return (
      <DownloadLandingPage
        onBackToApp={() => {
          if (typeof window !== 'undefined') {
            window.location.hash = '#app';
          }
          setShowDownloadPage(false);
        }}
      />
    );
  }

  // 1. Pre-Login Language Selection Flow
  if (!hasSelectedLanguage) {
    return (
      <div className="min-h-screen bg-background text-primary">
        <LanguageSelectScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  // 2. Authentication Flow (Direct Phone Number -> Role -> Live Selfie)
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background text-primary">
        <AuthScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  
  // 2.5 Role Selection Flow
  if (!hasSelectedRole) {
    return (
      <div className="min-h-screen bg-background text-primary">
        <RoleSelectionScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }
  // 3. Worker Onboarding Flow (if in worker portal and not yet onboarded)
  if (!isOnboarded && currentPortal === 'worker') {
    return (
      <div className="min-h-screen bg-background text-primary">
        <OnboardingScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  // 3.5 ADMIN PORTAL
  if (currentPortal === 'admin') {
    return (
      <div className="min-h-screen bg-gray-100 text-primary">
        <AdminDashboardScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  // 3.8 Contractor (Job Poster) Onboarding Flow
  if (currentPortal === 'job_poster' && !isPosterOnboarded) {
    return (
      <div className="min-h-screen bg-background text-primary">
        <PosterOnboardingScreen />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  // 4. JOB POSTER APPLICATION PORTAL
  if (currentPortal === 'job_poster') {
    return (
      <PosterLayout forceOverlay={!!selectedPosterJob}>
        {selectedPosterJob ? (
          <PosterJobDetailScreen
            job={selectedPosterJob}
            onBack={() => setSelectedPosterJob(null)}
          />
        ) : (
          <>
            {(posterTab === 'overview' || posterTab === 'map') && <PosterMapHome />}
            {posterTab === 'create_job' && <PosterCreateJobScreen />}
            {posterTab === 'jobs' && (
              <PosterJobsScreen onViewJobDetail={(job) => setSelectedPosterJob(job)} />
            )}
            {posterTab === 'workers' && <PosterWorkersScreen />}
            {posterTab === 'analytics' && <PosterAnalyticsScreen />}
            {posterTab === 'profile' && (
              <PosterProfileScreen onOpenRoleModal={() => setPosterRoleModalOpen(true)} />
            )}
          </>
        )}

        {/* Poster Role Selection Modal */}
        <PosterRoleSelectModal
          isOpen={posterRoleModalOpen || !hasSelectedPosterRole}
          onClose={() => setPosterRoleModalOpen(false)}
        />

        {/* Global Toast */}
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </PosterLayout>
    );
  }

  const isMapLanding = !isSettingsOpen && (activeTab === 'home' || activeTab === 'map');

  // 5. WORKER APPLICATION PORTAL
  if (isMapLanding) {
    return (
      <div className="h-[100dvh] bg-background text-primary overflow-hidden font-body">
        <WorkerMapHome />
        <BottomNavigation />
        <JobDetailsModal
          job={selectedJobForDetails}
          onClose={closeJobDetails}
        />
        <WorkerCheckInModal
          job={checkInModalJob}
          onClose={() => setCheckInModalJob(null)}
        />
        <Toast />
        <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-primary flex flex-col font-body">
      {/* App Header */}
      <Header onOpenSettings={() => setIsSettingsOpen(true)} />

      {/* Main Content Area (Responsive container 360px-430px mobile-first) */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4">
        {isSettingsOpen ? (
          <SettingsScreen onBack={() => setIsSettingsOpen(false)} />
        ) : (
          <>
            {activeTab === 'jobs' && <JobsScreen />}
            {activeTab === 'my_work' && <MyWorkScreen />}
            {activeTab === 'notifications' && <NotificationsScreen />}
            {activeTab === 'profile' && (
              <ProfileScreen onOpenSettings={() => setIsSettingsOpen(true)} />
            )}
          </>
        )}
      </main>

      {/* Bottom Navigation for Worker */}
      {!isSettingsOpen && <BottomNavigation />}

      {/* Global Job Details Modal for Worker */}
      <JobDetailsModal
        job={selectedJobForDetails}
        onClose={closeJobDetails}
      />

      {/* Worker Attendance Selfie + GPS Check-in Modal */}
      <WorkerCheckInModal
        job={checkInModalJob}
        onClose={() => setCheckInModalJob(null)}
      />

      {/* Global Toast */}
      <Toast />
      <RatingPopupModal />
      <AppUpdateModal
        isOpen={showUpdateModal}
        updateInfo={updateInfo}
        onClose={() => setShowUpdateModal(false)}
      />
    </div>
  );
};

export default App;
