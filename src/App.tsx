import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, ExternalLink, Gift, LogIn, LogOut, ShieldCheck, Trophy } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AnimatedPitchBackdrop } from './components/AnimatedPitchBackdrop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header, type NavTab } from './components/Header';
import type { LegalTab } from './components/LegalModal';
import { PredictionsFeed } from './components/PredictionsFeed';
import {
  getTelegramTargetTab,
  getTelegramUser,
  hapticFeedback,
  initTelegramMiniApp,
  isTelegramMiniApp,
  openCurrentAppInBrowser,
  openExternalSafeUrl,
  syncTelegramBackButton,
  type TelegramLaunchUser,
} from './lib/telegram';
import {
  PLAN_META,
  type AiModelStatusItem,
  type AutomatedPrediction,
  type CalibrationStats,
  type HistoryPredictionRecordClient,
  type PlanTier,
  type SiteSettings,
} from './types/sports';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const PricingView = lazy(() =>
  import('./components/PricingView').then((m) => ({ default: m.PricingView })),
);
const LegalModal = lazy(() =>
  import('./components/LegalModal').then((m) => ({ default: m.LegalModal })),
);
const TelegramReferralView = lazy(() =>
  import('./components/TelegramReferralView').then((m) => ({ default: m.TelegramReferralView })),
);
import {
  ADMIN_EMAIL,
  clearLegacyLockedPredictionsOnce,
} from './lib/lockedPredictions';
import { fetchAdminUsersOverview, type AdminUsersOverview } from './lib/adminUsers';
import {
  computeCalibrationStatsFromRecords,
  fetchCalibrationHistory,
  mergeCalibrationRecords,
  syncCalibrationHistory,
} from './lib/calibrationHistory';
import {
  DEFAULT_SITE_SETTINGS,
  fetchPublicSiteSettings,
  savePublicSiteSettings,
} from './lib/siteSettings';

function normalizeVisiblePredictions(
  items: AutomatedPrediction[],
  nowMs: number,
): AutomatedPrediction[] {
  const upcoming = items.filter((item) => {
    if (!item.kickoffAt) return true;
    const t = new Date(item.kickoffAt).getTime();
    return Number.isNaN(t) || t > nowMs;
  });

  if (upcoming.length === 0) return [];

  // Never promote a replacement free pick on the same day: preserve server's locked daily free tier
  return [...upcoming].sort((a, b) => {
    if (a.tier === 'free' && b.tier !== 'free') return -1;
    if (a.tier !== 'free' && b.tier === 'free') return 1;
    return b.winProbability - a.winProbability;
  });
}

function MainWorkspace() {
  const {
    isSignedIn,
    user,
    profile,
    authReady,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithTelegram,
    signOutUser,
    loadingAction,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('pronostics');
  const [predictions, setPredictions] = useState<AutomatedPrediction[]>([]);
  const [loadingSlate, setLoadingSlate] = useState(true);
  const [slateError, setSlateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showSignInPromptModal, setShowSignInPromptModal] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const prevVisibleCountRef = useRef<number | null>(null);
  const enrichPollTimerRef = useRef<number | null>(null);
  const enrichPollCountRef = useRef(0);
  const legacyCleanupDoneRef = useRef(false);
  const [dailyFreeStatus, setDailyFreeStatus] = useState<'available' | 'used' | 'none_today'>('available');
  const [aiChainStatus, setAiChainStatus] = useState<AiModelStatusItem[]>([]);
  const [calibrationStats, setCalibrationStats] = useState<CalibrationStats | null>(null);
  const [serverHistoryRecords, setServerHistoryRecords] = useState<HistoryPredictionRecordClient[]>([]);
  const [firestoreHistoryMap, setFirestoreHistoryMap] = useState<
    Map<string, HistoryPredictionRecordClient>
  >(new Map());
  const firestoreHistoryMapRef = useRef<Map<string, HistoryPredictionRecordClient>>(new Map());
  const historyLoadedForUidRef = useRef<string | null>(null);
  const historySyncSignatureRef = useRef<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [savingSiteSettings, setSavingSiteSettings] = useState(false);
  const [usersOverview, setUsersOverview] = useState<AdminUsersOverview | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [inTelegramApp, setInTelegramApp] = useState(() => isTelegramMiniApp());
  const [tgUser, setTgUser] = useState<TelegramLaunchUser | null>(() => getTelegramUser());

  const isAdmin =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const hasProAccess = isAdmin || profile?.plan === 'pro' || profile?.plan === 'elite';
  const planLabel = isAdmin
    ? 'Pro inclus (Admin)'
    : profile
    ? PLAN_META[profile.plan].name
    : 'Gratuit';

  // Keep tab access aligned with auth and admin state
  useEffect(() => {
    if (!authReady) return;
    if (isSignedIn && showSignInPromptModal) {
      setShowSignInPromptModal(false);
    }
    if (!isSignedIn && activeTab === 'abonnement') {
      setActiveTab('pronostics');
    }
    if (!inTelegramApp && activeTab === 'parrainage') {
      setActiveTab('pronostics');
    }
    if (!isAdmin) {
      setUsersOverview(null);
      if (activeTab === 'admin') {
        setActiveTab('pronostics');
      }
    }
  }, [authReady, isSignedIn, inTelegramApp, activeTab, isAdmin, showSignInPromptModal]);

  const loadAdminUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    try {
      const overview = await fetchAdminUsersOverview();
      setUsersOverview(overview);
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (activeTab === 'admin' && isAdmin && !usersOverview && !loadingUsers) {
      void loadAdminUsers();
    }
  }, [activeTab, isAdmin, usersOverview, loadingUsers, loadAdminUsers]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const fetchSlate = useCallback(async (isInitial: boolean) => {
    if (isInitial) setLoadingSlate(true);
    try {
      const res = await fetch('/api/predictions/slate');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chargement impossible');
      const rawItems = (data.predictions || []) as AutomatedPrediction[];
      setPredictions(rawItems);
      if (
        data.dailyFreeStatus === 'available' ||
        data.dailyFreeStatus === 'used' ||
        data.dailyFreeStatus === 'none_today'
      ) {
        setDailyFreeStatus(data.dailyFreeStatus);
      }
      if (Array.isArray(data.aiChainStatus)) {
        setAiChainStatus(data.aiChainStatus as AiModelStatusItem[]);
      }
      if (data.calibrationStats && typeof data.calibrationStats === 'object') {
        setCalibrationStats(data.calibrationStats as CalibrationStats);
      }
      if (Array.isArray(data.historyRecords)) {
        setServerHistoryRecords(data.historyRecords as HistoryPredictionRecordClient[]);
      }
      setNowMs(Date.now());
      setSlateError(null);

      // Silently pick up freshly rewritten match analyses or H2H lines once background pass completes
      if (enrichPollTimerRef.current !== null) {
        window.clearTimeout(enrichPollTimerRef.current);
        enrichPollTimerRef.current = null;
      }
      if ((data.enriching || data.h2hEnriching) && enrichPollCountRef.current < 5) {
        enrichPollCountRef.current += 1;
        enrichPollTimerRef.current = window.setTimeout(() => {
          void fetchSlate(false);
        }, 12_000);
      } else if (!data.enriching && !data.h2hEnriching) {
        enrichPollCountRef.current = 0;
      }
    } catch (err) {
      if (isInitial) {
        setSlateError(err instanceof Error ? err.message : 'Erreur réseau');
      }
    } finally {
      if (isInitial) setLoadingSlate(false);
    }
  }, []);

  useEffect(() => {
    const cleanupTg = initTelegramMiniApp();
    const detected = isTelegramMiniApp();
    setInTelegramApp(detected);
    setTgUser(getTelegramUser());
    if (detected) {
      const targetTab = getTelegramTargetTab();
      if (targetTab === 'parrainage') {
        setActiveTab('parrainage');
      } else if (targetTab === 'abonnement') {
        setActiveTab('abonnement');
      }
    }

    void fetchSlate(true);
    void fetchPublicSiteSettings().then((loaded) => {
      setSiteSettings(loaded);
    });
    return () => {
      cleanupTg();
      if (enrichPollTimerRef.current !== null) {
        window.clearTimeout(enrichPollTimerRef.current);
      }
    };
  }, [fetchSlate]);

  // Clean up any leftover legacy lockedPredictions documents once for Admin
  useEffect(() => {
    if (!authReady || !isAdmin || legacyCleanupDoneRef.current) return;
    legacyCleanupDoneRef.current = true;
    void clearLegacyLockedPredictionsOnce();
  }, [authReady, isAdmin]);

  // Load durable calibration history from Firestore for Admin
  useEffect(() => {
    if (!authReady) return;
    if (!isAdmin || !user?.uid) {
      historyLoadedForUidRef.current = null;
      historySyncSignatureRef.current = null;
      firestoreHistoryMapRef.current = new Map();
      setFirestoreHistoryMap(new Map());
      setHistoryLoaded(false);
      return;
    }
    if (historyLoadedForUidRef.current === user.uid) return;
    historyLoadedForUidRef.current = user.uid;

    let cancelled = false;
    void (async () => {
      try {
        const loaded = await fetchCalibrationHistory();
        if (cancelled) return;
        firestoreHistoryMapRef.current = loaded;
        setFirestoreHistoryMap(new Map(loaded));
        setHistoryLoaded(true);
      } catch {
        // Keep local server calibrationStats active if Firestore history cannot be read
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, isAdmin, user?.uid]);

  // Silently record upcoming and settled results into Firestore calibrationHistory
  useEffect(() => {
    if (!authReady || !isAdmin || !historyLoaded || serverHistoryRecords.length === 0) return;
    const signature = serverHistoryRecords
      .map((r) => `${r.id}:${r.status}:${r.winProbability}:${r.aiModel ?? ''}:${r.homeScore ?? ''}-${r.awayScore ?? ''}`)
      .join('|');
    if (historySyncSignatureRef.current === signature) return;
    historySyncSignatureRef.current = signature;

    void (async () => {
      try {
        const { nextMap } = await syncCalibrationHistory(
          serverHistoryRecords,
          firestoreHistoryMapRef.current,
        );
        firestoreHistoryMapRef.current = nextMap;
        setFirestoreHistoryMap(new Map(nextMap));
      } catch {
        historySyncSignatureRef.current = null;
      }
    })();
  }, [authReady, isAdmin, historyLoaded, serverHistoryRecords]);

  const effectiveCalibrationStats = useMemo(() => {
    if (firestoreHistoryMap.size > 0 || serverHistoryRecords.length > 0) {
      const merged = mergeCalibrationRecords(firestoreHistoryMap, serverHistoryRecords);
      return computeCalibrationStatsFromRecords(merged);
    }
    return calibrationStats;
  }, [firestoreHistoryMap, serverHistoryRecords, calibrationStats]);

  const handleSaveSiteSettings = useCallback(
    async (next: SiteSettings) => {
      if (!isAdmin) return;
      setSavingSiteSettings(true);
      try {
        const saved = await savePublicSiteSettings(next);
        setSiteSettings(saved);
        showNotice('Liens réseaux et contact enregistrés.');
      } finally {
        setSavingSiteSettings(false);
      }
    },
    [isAdmin, showNotice],
  );

  // Real-time clock runs normally with live predictions from the server

  // Real-time clock: immediately hide any prediction the exact moment its kickoff arrives
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const interval = window.setInterval(tick, 30_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Precise timeout for the very next upcoming kickoff timestamp
    const currentNow = Date.now();
    let nextKickoffMs = Infinity;
    for (const item of predictions) {
      if (!item.kickoffAt) continue;
      const t = new Date(item.kickoffAt).getTime();
      if (!Number.isNaN(t) && t > currentNow && t < nextKickoffMs) {
        nextKickoffMs = t;
      }
    }

    let exactTimer: number | undefined;
    if (Number.isFinite(nextKickoffMs)) {
      const delay = Math.min(2_147_483_647, Math.max(250, nextKickoffMs - currentNow + 250));
      exactTimer = window.setTimeout(() => {
        tick();
        void fetchSlate(false);
      }, delay);
    }

    return () => {
      window.clearInterval(interval);
      if (exactTimer !== undefined) window.clearTimeout(exactTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [predictions, nowMs, fetchSlate]);

  const activePredictions = useMemo(
    () => normalizeVisiblePredictions(predictions, nowMs),
    [predictions, nowMs],
  );

  // If today's free pick just reached kickoff on the client clock, immediately show "used"
  const effectiveDailyFreeStatus: 'available' | 'used' | 'none_today' = useMemo(() => {
    if (activePredictions.some((item) => item.tier === 'free')) return 'available';
    if (dailyFreeStatus === 'none_today') return 'none_today';
    return 'used';
  }, [activePredictions, dailyFreeStatus]);

  // When a match drops off after kickoff, gently sync backend once in background
  useEffect(() => {
    if (loadingSlate) return;
    if (
      prevVisibleCountRef.current !== null &&
      activePredictions.length < prevVisibleCountRef.current
    ) {
      void fetchSlate(false);
    }
    prevVisibleCountRef.current = activePredictions.length;
  }, [activePredictions.length, loadingSlate, fetchSlate]);

  // Close modals on Escape key
  useEffect(() => {
    if (!showSignOutModal && !showSignInPromptModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingAction) {
        setShowSignOutModal(false);
        setShowSignInPromptModal(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showSignOutModal, showSignInPromptModal, loadingAction]);

  // Native Telegram BackButton sync for modals and secondary views
  useEffect(() => {
    if (!inTelegramApp) return;
    const canGoBack =
      Boolean(legalTab) ||
      showSignInPromptModal ||
      showSignOutModal ||
      activeTab !== 'pronostics';
    return syncTelegramBackButton(canGoBack, () => {
      if (legalTab) {
        setLegalTab(null);
      } else if (showSignInPromptModal && !loadingAction) {
        setShowSignInPromptModal(false);
      } else if (showSignOutModal && !loadingAction) {
        setShowSignOutModal(false);
      } else if (activeTab !== 'pronostics') {
        setActiveTab('pronostics');
      }
    });
  }, [
    inTelegramApp,
    legalTab,
    showSignInPromptModal,
    showSignOutModal,
    activeTab,
    loadingAction,
  ]);

  const handleConfirmSignOut = async () => {
    try {
      await signOutUser();
      setShowSignOutModal(false);
      showNotice('Vous êtes maintenant déconnecté.');
    } catch {
      setShowSignOutModal(false);
    }
  };

  const handleRequestUpgrade = useCallback(() => {
    if (!authReady) return;
    if (!isSignedIn) {
      setShowSignInPromptModal(true);
      return;
    }
    setActiveTab('abonnement');
  }, [authReady, isSignedIn]);

  const handlePromptSignIn = async () => {
    if (inTelegramApp) {
      const tgProfile = await signInWithTelegram();
      if (tgProfile) {
        setShowSignInPromptModal(false);
        setActiveTab('abonnement');
      }
      return;
    }
    const signedInUser = await signInWithGoogle();
    if (signedInUser) {
      setShowSignInPromptModal(false);
      setActiveTab('abonnement');
    }
  };

  const handlePlanActivated = (plan: PlanTier) => {
    showNotice(`${PLAN_META[plan].name} activé sur votre compte.`);
    setActiveTab('pronostics');
  };

  return (
    <div className="relative min-h-screen flex flex-col text-slate-100">
      <AnimatedPitchBackdrop />

      <div className="relative z-10 min-h-screen flex flex-col">
        <Header
          activeTab={activeTab}
          onNavigate={(tab) => {
            hapticFeedback('selection');
            setActiveTab(tab);
          }}
          onRequestSignOut={() => setShowSignOutModal(true)}
          isAdmin={isAdmin}
          inTelegramApp={inTelegramApp}
        />

        <main
          className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 ${
            inTelegramApp ? 'py-5 pb-8' : 'py-8'
          }`}
        >
          {authError && (
            <div
              role="alert"
              className="mb-6 p-4 bg-red-950/92 border border-red-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-red-200"
            >
              <span>{authError}</span>
              <div className="flex items-center gap-3 shrink-0">
                {inTelegramApp && (
                  <button
                    type="button"
                    onClick={openCurrentAppInBrowser}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 text-xs font-semibold hover:bg-emerald-300 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ouvrir dans le navigateur
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearAuthError}
                  className="text-xs font-semibold underline cursor-pointer shrink-0"
                >
                  Fermer
                </button>
              </div>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-6 p-4 bg-emerald-950/92 border border-emerald-700/70 rounded-xl text-sm text-emerald-200 font-medium"
            >
              {notice}
            </div>
          )}

          {activeTab === 'pronostics' && (
            <PredictionsFeed
              predictions={activePredictions}
              loadingSlate={loadingSlate}
              slateError={slateError}
              hasProAccess={hasProAccess}
              planLabel={planLabel}
              dailyFreeStatus={effectiveDailyFreeStatus}
              telegramFirstName={inTelegramApp ? tgUser?.firstName || null : null}
              onNavigateUpgrade={handleRequestUpgrade}
            />
          )}

          {activeTab === 'abonnement' && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-400">
                  Chargement des offres...
                </div>
              }
            >
              <PricingView
                onPlanActivated={handlePlanActivated}
                onBack={() => setActiveTab('pronostics')}
              />
            </Suspense>
          )}

          {activeTab === 'admin' && isAdmin && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-400">
                  Chargement de l’espace administrateur...
                </div>
              }
            >
              <AdminDashboard
                predictions={activePredictions}
                usersOverview={usersOverview}
                aiChainStatus={aiChainStatus}
                calibrationStats={effectiveCalibrationStats}
                siteSettings={siteSettings}
                savingSiteSettings={savingSiteSettings}
                onSaveSiteSettings={handleSaveSiteSettings}
                loadingUsers={loadingUsers}
                dailyFreeStatus={effectiveDailyFreeStatus}
                onRefreshSlate={async () => {
                  await Promise.all([
                    fetchSlate(false),
                    loadAdminUsers(),
                    (async () => {
                      try {
                        const histRes = await fetchCalibrationHistory();
                        firestoreHistoryMapRef.current = histRes;
                        setFirestoreHistoryMap(new Map(histRes));
                      } catch {
                        // keep current stats if refresh fails
                      }
                    })(),
                  ]);
                  showNotice('Données actualisées.');
                }}
                onBack={() => setActiveTab('pronostics')}
              />
            </Suspense>
          )}
          {activeTab === 'parrainage' && inTelegramApp && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-slate-400">
                  Chargement de l’espace parrainage...
                </div>
              }
            >
              <TelegramReferralView
                telegramBotUrl={siteSettings.telegramUrl}
                onBack={() => setActiveTab('pronostics')}
                onNotice={showNotice}
              />
            </Suspense>
          )}
        </main>

        <footer
          className={`border-t border-slate-800/80 bg-[#050810]/94 ${
            inTelegramApp ? 'pb-[calc(4.75rem+var(--tg-safe-bottom))]' : ''
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4 text-xs text-slate-400">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4 text-center sm:text-left">
                <p>© {new Date().getFullYear()} CoteMaître · Tous droits réservés.</p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLegalTab('mentions')}
                    className="hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    Mentions légales
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalTab('cgu')}
                    className="hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    CGU & abonnement
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalTab('confidentialite')}
                    className="hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    Confidentialité
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5" aria-label="Réseaux sociaux">
                {[
                  {
                    name: 'Facebook',
                    url: siteSettings.facebookUrl,
                    alwaysShow: true,
                    path: 'M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z',
                  },
                  {
                    name: 'Instagram',
                    url: siteSettings.instagramUrl,
                    alwaysShow: true,
                    path: 'M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2zm-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
                  },
                  {
                    name: 'X',
                    url: siteSettings.xUrl,
                    alwaysShow: true,
                    path: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
                  },
                  {
                    name: 'YouTube',
                    url: siteSettings.youtubeUrl,
                    alwaysShow: true,
                    path: 'M21.58 7.19a2.75 2.75 0 0 0-1.94-1.94C17.93 4.8 12 4.8 12 4.8s-5.93 0-7.64.45A2.75 2.75 0 0 0 2.42 7.19C2 8.9 2 12 2 12s0 3.1.42 4.81a2.75 2.75 0 0 0 1.94 1.94c1.71.45 7.64.45 7.64.45s5.93 0 7.64-.45a2.75 2.75 0 0 0 1.94-1.94C22 15.1 22 12 22 12s0-3.1-.42-4.81zM10 15.2V8.8l5.5 3.2-5.5 3.2z',
                  },
                  {
                    name: 'Telegram',
                    url: siteSettings.telegramUrl,
                    alwaysShow: false,
                    path: 'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z',
                  },
                  {
                    name: 'WhatsApp',
                    url: siteSettings.whatsappUrl,
                    alwaysShow: false,
                    path: 'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm0 18.15h-.01a8.21 8.21 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.22 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.8-.79.97-.14.16-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.16 0-.43.06-.66.31-.23.25-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.74 2.65 4.21 3.72.59.25 1.05.4 1.4.52.59.19 1.13.16 1.55.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.07-.1-.23-.17-.48-.29z',
                  },
                ]
                  .filter((social) => social.alwaysShow || Boolean(social.url))
                  .map((social) =>
                    social.url ? (
                      <a
                        key={social.name}
                        href={social.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.name}
                        title={social.name}
                        onClick={(e) => {
                          if (inTelegramApp) {
                            e.preventDefault();
                            openExternalSafeUrl(social.url);
                          }
                        }}
                        className="w-9 h-9 rounded-lg border border-emerald-500/35 bg-[#090F1B]/90 text-emerald-400 hover:bg-emerald-500/15 hover:border-emerald-400 inline-flex items-center justify-center transition-colors"
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                          <path d={social.path} />
                        </svg>
                      </a>
                    ) : (
                      <button
                        key={social.name}
                        type="button"
                        aria-label={social.name}
                        title={social.name}
                        onClick={() =>
                          showNotice(`Page officielle ${social.name} de CoteMaître bientôt disponible.`)
                        }
                        className="w-9 h-9 rounded-lg border border-slate-800/90 bg-[#090F1B]/80 text-slate-400 hover:text-emerald-400 hover:border-emerald-500/40 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4" aria-hidden="true">
                          <path d={social.path} />
                        </svg>
                      </button>
                    ),
                  )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500 text-center sm:text-left border-t border-slate-800/60 pt-3">
              18+ · Analyses sportives fournies à titre informatif uniquement, sans garantie de gain. CoteMaître n’est pas un site de paris.
            </p>
          </div>
        </footer>
      </div>

      {/* Thumb-friendly Bottom Bar exclusively when launched inside Telegram Mini App */}
      {inTelegramApp && (
        <nav
          aria-label="Navigation Mini App"
          className="fixed bottom-0 inset-x-0 z-40 bg-[#080D17]/95 backdrop-blur-md border-t border-slate-800/90 pb-[var(--tg-safe-bottom)]"
        >
          <div
            className={`max-w-lg mx-auto grid ${
              isAdmin ? 'grid-cols-4' : 'grid-cols-3'
            } h-14 items-center`}
          >
            <button
              type="button"
              onClick={() => {
                hapticFeedback('selection');
                setActiveTab('pronostics');
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeTab === 'pronostics'
                  ? 'text-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Matchs</span>
            </button>

            <button
              type="button"
              onClick={() => {
                hapticFeedback('selection');
                handleRequestUpgrade();
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeTab === 'abonnement'
                  ? 'text-amber-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crown className="w-4 h-4" />
              <span>{hasProAccess ? 'Mon Pass' : 'Pass Pro'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  hapticFeedback('selection');
                  setActiveTab('admin');
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'text-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                hapticFeedback('selection');
                setActiveTab('parrainage');
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                activeTab === 'parrainage'
                  ? 'text-emerald-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Gift className="w-4 h-4" />
              <span>
                {(profile?.availableProRewards ?? 0) > 0
                  ? `Parrainage (${profile?.availableProRewards})`
                  : 'Parrainage'}
              </span>
            </button>
          </div>
        </nav>
      )}

      {legalTab && (
        <Suspense fallback={null}>
          <LegalModal
            activeTab={legalTab}
            contactEmail={siteSettings.contactEmail}
            onChangeTab={setLegalTab}
            onClose={() => setLegalTab(null)}
          />
        </Suspense>
      )}

      {/* Sign-in prompt modal when disconnected visitor clicks S'abonner on a card */}
      {showSignInPromptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signin-prompt-modal-title"
          onClick={() => {
            if (!loadingAction) setShowSignInPromptModal(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0B111E]/95 backdrop-blur-md p-6 shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                <LogIn className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="signin-prompt-modal-title"
                  className="font-display text-lg font-bold text-white"
                >
                  {inTelegramApp
                    ? 'Connectez-vous avec Telegram'
                    : 'Connectez-vous pour vous abonner'}
                </h2>
                <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                  {inTelegramApp
                    ? 'Pour activer votre abonnement Pro et accéder à toutes les prédictions, connectez-vous directement avec votre compte Telegram.'
                    : 'Pour activer votre abonnement Pro et accéder à toutes les prédictions, connectez-vous d’abord avec votre compte Google.'}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => setShowSignInPromptModal(false)}
                className="px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              {inTelegramApp && (
                <button
                  type="button"
                  onClick={openCurrentAppInBrowser}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  Google (navigateur)
                </button>
              )}
              <button
                type="button"
                disabled={loadingAction}
                onClick={handlePromptSignIn}
                className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-colors cursor-pointer disabled:opacity-60 shadow-md shadow-emerald-900/30"
              >
                {loadingAction
                  ? 'Connexion…'
                  : inTelegramApp
                  ? 'Se connecter avec Telegram'
                  : 'Se connecter avec Google'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sign-out confirmation modal */}
      {showSignOutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-modal-title"
          onClick={() => {
            if (!loadingAction) setShowSignOutModal(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0B111E]/95 backdrop-blur-md p-6 shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="signout-modal-title"
                  className="font-display text-lg font-bold text-white"
                >
                  Se déconnecter ?
                </h2>
                <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                  Voulez-vous vraiment vous déconnecter de votre compte CoteMaître
                  {profile?.telegramUsername
                    ? ` (@${profile.telegramUsername})`
                    : profile?.email || user?.email
                    ? ` (${profile?.email || user?.email})`
                    : profile?.displayName
                    ? ` (${profile.displayName})`
                    : ''}{' '}
                  ?
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => setShowSignOutModal(false)}
                className="px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={loadingAction}
                onClick={handleConfirmSignOut}
                className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shadow-md shadow-red-900/30"
              >
                {loadingAction ? 'Déconnexion...' : 'Se déconnecter'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MainWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
