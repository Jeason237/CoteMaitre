import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  Globe,
  RefreshCw,
  Save,
  Scale,
  Search,
  Send,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AI_MODEL_LABELS,
  CONFIDENCE_LABELS,
  type AiModelId,
  type AiModelStatusItem,
  type AutomatedPrediction,
  type CalibrationStats,
  type SiteSettings,
} from '../types/sports';
import { isH2HFactor } from '../lib/lockedPredictions';
import {
  PRO_FIRST_MONTH_PRICE_FCFA,
  PRO_MONTHLY_PRICE_FCFA,
  type AdminUsersOverview,
} from '../lib/adminUsers';
import {
  DEFAULT_SITE_SETTINGS,
  normalizeOptionalEmail,
  normalizeOptionalHttpsUrl,
} from '../lib/siteSettings';

interface AdminDashboardProps {
  predictions: AutomatedPrediction[];
  usersOverview: AdminUsersOverview | null;
  aiChainStatus?: AiModelStatusItem[];
  calibrationStats?: CalibrationStats | null;
  siteSettings?: SiteSettings;
  savingSiteSettings?: boolean;
  onSaveSiteSettings?: (next: SiteSettings) => Promise<void>;
  loadingUsers: boolean;
  dailyFreeStatus?: 'available' | 'used' | 'none_today';
  onRefreshSlate: () => Promise<void>;
  onBack: () => void;
}

type AdminSection = 'utilisateurs' | 'matchs' | 'scores' | 'reseaux';
type AccessFilter = 'all' | 'free' | 'pro';
type UserPlanFilter = 'all' | 'pro' | 'free';
type IntervalFilter = 'all' | 'maximale' | 'elevee' | 'standard';

interface DecisionIntervalMeta {
  id: 'maximale' | 'elevee' | 'standard';
  rangeLabel: string;
  title: string;
  rule: string;
  minExpected: number;
  maxExpected: number;
}

const DECISION_INTERVALS: DecisionIntervalMeta[] = [
  {
    id: 'maximale',
    rangeLabel: '68 – 84',
    title: 'Très haute confiance',
    rule: 'Score final ≥ 68 · Prioritaire pour les affiches phares',
    minExpected: 60,
    maxExpected: 73,
  },
  {
    id: 'elevee',
    rangeLabel: '58 – 67',
    title: 'Forte confiance',
    rule: 'Score final de 58 à 67 · Sélection solide',
    minExpected: 55,
    maxExpected: 68,
  },
  {
    id: 'standard',
    rangeLabel: '50 – 57',
    title: 'Confiance correcte',
    rule: 'Score final de 50 à 57 · Match plus équilibré',
    minExpected: 48,
    maxExpected: 60,
  },
];

function getCalibrationDiagnostic(
  interval: DecisionIntervalMeta,
  evaluated: number,
  winRatePct: number | null,
): { label: string; colorClass: string } {
  if (evaluated < 5 || winRatePct === null) {
    return { label: 'Échantillon en cours', colorClass: 'text-slate-400' };
  }
  if (winRatePct > interval.maxExpected) {
    return { label: 'Au-dessus de la cible', colorClass: 'text-emerald-400' };
  }
  if (winRatePct >= interval.minExpected) {
    return { label: 'Cohérent', colorClass: 'text-sky-400' };
  }
  return { label: 'Sous la cible', colorClass: 'text-amber-400' };
}

function formatCooldownRemaining(cooldownUntil: number | null): string | null {
  if (!cooldownUntil) return null;
  const diffMs = cooldownUntil - Date.now();
  if (diffMs <= 0) return null;
  const mins = Math.max(1, Math.ceil(diffMs / 60_000));
  return `Reprise dans ${mins} min`;
}

function getScoreInterval(score: number): DecisionIntervalMeta {
  if (score >= 68) return DECISION_INTERVALS[0];
  if (score >= 58) return DECISION_INTERVALS[1];
  return DECISION_INTERVALS[2];
}

function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`;
}

function formatDateFr(ms: number | null): string {
  if (!ms) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function AdminDashboard({
  predictions,
  usersOverview,
  aiChainStatus = [],
  calibrationStats = null,
  siteSettings = DEFAULT_SITE_SETTINGS,
  savingSiteSettings = false,
  onSaveSiteSettings,
  loadingUsers,
  dailyFreeStatus = 'available',
  onRefreshSlate,
  onBack,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('utilisateurs');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AccessFilter>('all');
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserPlanFilter>('all');
  const [scoreSearch, setScoreSearch] = useState('');
  const [intervalFilter, setIntervalFilter] = useState<IntervalFilter>('all');
  const [socialDraft, setSocialDraft] = useState<SiteSettings>(siteSettings);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [socialSavedOk, setSocialSavedOk] = useState(false);
  const [copiedMiniAppUrl, setCopiedMiniAppUrl] = useState(false);
  const miniAppUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://cotemaitre.onrender.com';

  useEffect(() => {
    setSocialDraft(siteSettings);
  }, [siteSettings]);

  const stats = useMemo(() => {
    const total = predictions.length;
    const h2hCount = predictions.filter((p) => p.keyFactors.some((f) => isH2HFactor(f))).length;
    const freePick = predictions.find((p) => p.tier === 'free') ?? null;

    const leagueCounts = new Map<string, number>();
    const typeCounts = new Map<string, number>();
    const confidenceCounts = { maximale: 0, elevee: 0, standard: 0 };

    for (const p of predictions) {
      leagueCounts.set(p.league, (leagueCounts.get(p.league) ?? 0) + 1);
      typeCounts.set(p.predictionType, (typeCounts.get(p.predictionType) ?? 0) + 1);
      confidenceCounts[p.confidence] += 1;
    }

    const byLeague = Array.from(leagueCounts.entries()).sort((a, b) => b[1] - a[1]);
    const byType = Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]);

    return {
      total,
      h2hCount,
      freePick,
      byLeague,
      byType,
      confidenceCounts,
    };
  }, [predictions]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return predictions.filter((p) => {
      if (filter === 'free' && p.tier !== 'free') return false;
      if (filter === 'pro' && p.tier !== 'pro') return false;
      if (!q) return true;
      return (
        p.homeTeam.toLowerCase().includes(q) ||
        p.awayTeam.toLowerCase().includes(q) ||
        p.league.toLowerCase().includes(q) ||
        p.pick.toLowerCase().includes(q)
      );
    });
  }, [predictions, search, filter]);

  const filteredUsers = useMemo(() => {
    const list = usersOverview?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    return list.filter((u) => {
      const isPro = u.plan === 'pro' || u.plan === 'elite';
      if (userFilter === 'pro' && !isPro) return false;
      if (userFilter === 'free' && isPro) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [usersOverview, userSearch, userFilter]);

  const filteredScoreRows = useMemo(() => {
    const q = scoreSearch.trim().toLowerCase();
    return predictions.filter((p) => {
      const interval = getScoreInterval(p.winProbability);
      if (intervalFilter !== 'all' && interval.id !== intervalFilter) return false;
      if (!q) return true;
      return (
        p.homeTeam.toLowerCase().includes(q) ||
        p.awayTeam.toLowerCase().includes(q) ||
        p.league.toLowerCase().includes(q) ||
        p.pick.toLowerCase().includes(q)
      );
    });
  }, [predictions, scoreSearch, intervalFilter]);

  const geminiActiveCount = useMemo(
    () => predictions.filter((p) => p.geminiScore !== null && p.geminiScore !== undefined).length,
    [predictions],
  );

  const modelChainSummary = useMemo(() => {
    const defaultChain: Array<{ id: AiModelId; label: string; priority: number }> = [
      { id: 'gemini-helium', label: 'Gemini Helium', priority: 1 },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', priority: 2 },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', priority: 3 },
    ];
    const countsByModel = new Map<AiModelId, number>();
    for (const pred of predictions) {
      if (pred.aiModel) {
        countsByModel.set(pred.aiModel, (countsByModel.get(pred.aiModel) ?? 0) + 1);
      } else if (pred.geminiScore !== null && pred.geminiScore !== undefined) {
        countsByModel.set('gemini-helium', (countsByModel.get('gemini-helium') ?? 0) + 1);
      }
    }
    const statusById = new Map(aiChainStatus.map((item) => [item.id, item]));
    return defaultChain.map((item) => {
      const serverMeta = statusById.get(item.id);
      return {
        ...item,
        available: serverMeta ? serverMeta.available : true,
        cooldownUntil: serverMeta?.cooldownUntil ?? null,
        matchCount: countsByModel.get(item.id) ?? serverMeta?.matchCount ?? 0,
      };
    });
  }, [predictions, aiChainStatus]);

  const handleSocialFieldChange = (field: keyof SiteSettings, value: string) => {
    setSocialDraft((prev) => ({ ...prev, [field]: value }));
    setSocialError(null);
    setSocialSavedOk(false);
  };

  const handleSocialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSiteSettings) return;
    setSocialError(null);
    setSocialSavedOk(false);

    const urlFields: Array<{ key: keyof SiteSettings; label: string }> = [
      { key: 'facebookUrl', label: 'Facebook' },
      { key: 'instagramUrl', label: 'Instagram' },
      { key: 'xUrl', label: 'X' },
      { key: 'youtubeUrl', label: 'YouTube' },
      { key: 'telegramUrl', label: 'Telegram' },
      { key: 'whatsappUrl', label: 'WhatsApp' },
    ];
    const next: SiteSettings = { ...socialDraft };
    for (const f of urlFields) {
      const checked = normalizeOptionalHttpsUrl(socialDraft[f.key]);
      if (!checked.valid) {
        setSocialError(`Le lien ${f.label} doit commencer par https:// (ou rester vide).`);
        return;
      }
      next[f.key] = checked.value;
    }
    const emailCheck = normalizeOptionalEmail(socialDraft.contactEmail);
    if (!emailCheck.valid) {
      setSocialError('L’adresse e-mail de contact semble invalide.');
      return;
    }
    next.contactEmail = emailCheck.value;

    try {
      await onSaveSiteSettings(next);
      setSocialSavedOk(true);
    } catch {
      setSocialError('Impossible d’enregistrer les liens pour le moment. Réessayez.');
    }
  };

  const maxLeague = stats.byLeague[0]?.[1] ?? 1;
  const maxType = stats.byType[0]?.[1] ?? 1;
  const totalUsers = usersOverview?.totalUsers ?? 0;
  const proUsers = usersOverview?.proUsers ?? 0;
  const freeUsers = usersOverview?.freeUsers ?? 0;
  const proSharePct = totalUsers > 0 ? Math.round((proUsers / totalUsers) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            Espace administrateur
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Pilotage & indicateurs
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Suivi des utilisateurs, abonnements Pro ({formatFcfa(PRO_FIRST_MONTH_PRICE_FCFA)} le 1er mois, puis {formatFcfa(PRO_MONTHLY_PRICE_FCFA)} / mois), revenus estimés et matchs suivis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefreshSlate}
            disabled={loadingUsers}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-3.5 py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Retour
          </button>
        </div>
      </div>

      {/* Section Switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800/90">
        <button
          type="button"
          onClick={() => setSection('utilisateurs')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            section === 'utilisateurs'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Utilisateurs & revenus
        </button>
        <button
          type="button"
          onClick={() => setSection('matchs')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            section === 'matchs'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Matchs & prédictions
        </button>
        <button
          type="button"
          onClick={() => setSection('scores')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            section === 'scores'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          Scores & décisions
        </button>
        <button
          type="button"
          onClick={() => setSection('reseaux')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            section === 'reseaux'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          Réseaux & site
        </button>
      </div>

      {section === 'utilisateurs' ? (
        <div className="space-y-6">
          {usersOverview?.error && (
            <div className="px-4 py-3 bg-red-950/50 border border-red-800/70 rounded-xl text-xs text-red-200">
              {usersOverview.error}
            </div>
          )}

          {/* User & Revenue KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Utilisateurs inscrits</span>
                <Users className="w-4 h-4 text-sky-400" />
              </div>
              <div className="font-display text-3xl font-bold text-white tabular-nums">
                {loadingUsers && !usersOverview ? '…' : totalUsers}
              </div>
              <p className="text-xs text-slate-400 mt-1.5 inline-flex items-center gap-1">
                <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {usersOverview?.newLast7Days ?? 0} nouveau(x) sur 7 jours
                </span>
              </p>
            </div>

            <div className="bg-[#0B1220]/90 border border-amber-500/35 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Abonnés Pro actifs</span>
                <Crown className="w-4 h-4 text-amber-400" />
              </div>
              <div className="font-display text-3xl font-bold text-amber-400 tabular-nums">
                {loadingUsers && !usersOverview ? '…' : proUsers}
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                Taux de conversion : <strong className="text-slate-200 tabular-nums">{usersOverview?.conversionRatePct ?? 0} %</strong>
                {(usersOverview?.expiredProUsers ?? 0) > 0
                  ? ` · ${usersOverview?.expiredProUsers} expiré(s)`
                  : ''}
              </p>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Comptes gratuits</span>
                <Users className="w-4 h-4 text-slate-400" />
              </div>
              <div className="font-display text-3xl font-bold text-white tabular-nums">
                {loadingUsers && !usersOverview ? '…' : freeUsers}
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                Accès à 1 gratuit / jour
              </p>
            </div>

            <div className="bg-[#0B1220]/90 border border-emerald-500/35 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Revenu mensuel estimé</span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                {loadingUsers && !usersOverview
                  ? '…'
                  : formatFcfa(usersOverview?.estimatedMonthlyRevenueFcfa ?? 0)}
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                {usersOverview?.firstMonthProUsers ?? 0} au tarif 1er mois ({formatFcfa(PRO_FIRST_MONTH_PRICE_FCFA)})
              </p>
            </div>
          </div>

          {/* Plan Split & Cost Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white">Répartition des abonnements</h2>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-amber-400 font-medium">
                      Abonnement Pro ({formatFcfa(PRO_FIRST_MONTH_PRICE_FCFA)} 1er mois, puis {formatFcfa(PRO_MONTHLY_PRICE_FCFA)} / mois)
                    </span>
                    <span className="text-slate-300 tabular-nums font-semibold shrink-0">
                      {proUsers} ({proSharePct} %)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full"
                      style={{ width: `${proUsers > 0 ? Math.max(4, proSharePct) : 0}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Gratuit (0 FCFA / mois)</span>
                    <span className="text-slate-300 tabular-nums font-semibold">
                      {freeUsers} ({totalUsers > 0 ? 100 - proSharePct : 0} %)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-400 rounded-full"
                      style={{
                        width: `${freeUsers > 0 ? Math.max(4, 100 - proSharePct) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Projection de revenus</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-lg">
                  <p className="text-slate-400">Revenu ce mois-ci</p>
                  <p className="mt-1 font-display text-lg font-bold text-white tabular-nums">
                    {formatFcfa(usersOverview?.estimatedMonthlyRevenueFcfa ?? 0)}
                  </p>
                </div>
                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-lg">
                  <p className="text-slate-400">Mensuel récurrent</p>
                  <p className="mt-1 font-display text-lg font-bold text-amber-400 tabular-nums">
                    {formatFcfa(usersOverview?.recurringMonthlyRevenueFcfa ?? 0)}
                  </p>
                </div>
                <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-lg">
                  <p className="text-slate-400">Projection annuelle</p>
                  <p className="mt-1 font-display text-lg font-bold text-emerald-400 tabular-nums">
                    {formatFcfa((usersOverview?.recurringMonthlyRevenueFcfa ?? 0) * 12)}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Les abonnés dans leurs 30 premiers jours sont comptés à {formatFcfa(PRO_FIRST_MONTH_PRICE_FCFA)} ; les renouvellements et projections sont calculés au tarif normal de {formatFcfa(PRO_MONTHLY_PRICE_FCFA)} / mois.
              </p>
            </div>
          </div>

          {/* Users Table */}
          <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Comptes utilisateurs ({filteredUsers.length})
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Le compte administrateur est exclu du décompte des abonnés et des revenus.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Nom ou email..."
                    className="pl-8 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 w-full sm:w-52"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800/80">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'pro', label: 'Pro' },
                      { id: 'free', label: 'Gratuit' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUserFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                        userFilter === tab.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800/80">
                  <tr>
                    <th className="py-3 px-4 font-medium">Membre</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Offre</th>
                    <th className="py-3 px-4 font-medium">Tarif mensuel</th>
                    <th className="py-3 px-4 font-medium">Échéance</th>
                    <th className="py-3 px-4 font-medium">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredUsers.map((u) => {
                    const isPro = u.plan === 'pro' || u.plan === 'elite';
                    return (
                      <tr key={u.uid} className="hover:bg-slate-900/50 transition-colors">
                        <td className="py-3 px-4 font-medium text-white whitespace-nowrap">
                          {u.displayName}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {u.email || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              isPro ? 'text-amber-400' : 'text-slate-300'
                            }`}
                          >
                            {isPro
                              ? 'Abonnement Pro'
                              : u.isExpired
                              ? 'Expiré (Gratuit)'
                              : 'Gratuit'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-200 tabular-nums whitespace-nowrap">
                          {isPro
                            ? u.isFirstMonthPromo
                              ? `${formatFcfa(u.currentMonthlyRateFcfa)} (1er mois)`
                              : formatFcfa(u.currentMonthlyRateFcfa)
                            : u.hasUsedIntroOffer
                            ? '0 FCFA (500 déjà utilisé)'
                            : '0 FCFA'}
                        </td>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          {u.subscriptionEndsAtMs ? formatDateFr(u.subscriptionEndsAtMs) : '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                          {formatDateFr(u.createdAtMs)}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        {loadingUsers
                          ? 'Chargement des comptes utilisateurs...'
                          : 'Aucun compte ne correspond à ce filtre.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : section === 'matchs' ? (
        <div className="space-y-6">
          {/* Primary Match KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Matchs actifs (7 jours)</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="font-display text-3xl font-bold text-white tabular-nums">
                {stats.total}
              </div>
              <p className="text-xs text-slate-400 mt-1.5">Uniquement des matchs à venir</p>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Face-à-face (H2H)</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="font-display text-3xl font-bold text-white tabular-nums">
                {stats.h2hCount}
                <span className="text-base font-medium text-slate-500"> / {stats.total}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">Inclus automatiquement</p>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
                <span>Gratuite du jour</span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-base font-bold text-white leading-snug line-clamp-2">
                {stats.freePick
                  ? `${stats.freePick.homeTeam} vs ${stats.freePick.awayTeam}`
                  : 'Prochain demain'}
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                {stats.freePick
                  ? stats.freePick.kickoffLabel
                  : dailyFreeStatus === 'used'
                  ? 'Gratuit du jour déjà commencé'
                  : 'Aucun match éligible aujourd’hui'}
              </p>
            </div>
          </div>

          {/* Breakdown Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-white">Répartition par ligue</h2>
              <div className="space-y-2.5">
                {stats.byLeague.map(([league, count]) => (
                  <div key={league} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{league}</span>
                      <span className="text-slate-400 tabular-nums font-medium">{count}</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 rounded-full"
                        style={{ width: `${Math.max(8, Math.round((count / maxLeague) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-white">Types de pronostics</h2>
              <div className="space-y-2.5">
                {stats.byType.map(([typeLabel, count]) => (
                  <div key={typeLabel} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-300 truncate">{typeLabel}</span>
                      <span className="text-slate-400 tabular-nums font-medium shrink-0">{count}</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${Math.max(8, Math.round((count / maxType) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-white">Niveaux de confiance</h2>
              <div className="space-y-3">
                {(['maximale', 'elevee', 'standard'] as const).map((level) => {
                  const count = stats.confidenceCounts[level];
                  const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
                  const barColor =
                    level === 'maximale'
                      ? 'bg-amber-400'
                      : level === 'elevee'
                      ? 'bg-amber-400/80'
                      : 'bg-amber-400/60';
                  return (
                    <div key={level} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{CONFIDENCE_LABELS[level]}</span>
                        <span className="text-slate-400 tabular-nums font-medium">{count}</span>
                      </div>
                      <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${barColor} rounded-full`}
                          style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-400 pt-2 border-t border-slate-800/80">
                Sélection automatique actualisée avant chaque coup d’envoi.
              </p>
            </div>
          </div>

          {/* Matches Table */}
          <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">
                Liste des matchs suivis ({filteredRows.length})
              </h2>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher un match..."
                    className="pl-8 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 w-full sm:w-52"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800/80">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'free', label: 'Gratuit' },
                      { id: 'pro', label: 'Pro' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                        filter === tab.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800/80">
                  <tr>
                    <th className="py-3 px-4 font-medium">Match</th>
                    <th className="py-3 px-4 font-medium">Ligue</th>
                    <th className="py-3 px-4 font-medium">Horaire</th>
                    <th className="py-3 px-4 font-medium">Pronostic</th>
                    <th className="py-3 px-4 font-medium">Accès</th>
                    <th className="py-3 px-4 font-medium">H2H</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredRows.map((p) => {
                    const hasH2H = p.keyFactors.some((f) => isH2HFactor(f));
                    return (
                      <tr key={p.id} className="hover:bg-slate-900/50 transition-colors">
                        <td className="py-3 px-4 font-medium text-white whitespace-nowrap">
                          {p.homeTeam} vs {p.awayTeam}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{p.league}</td>
                        <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{p.kickoffLabel}</td>
                        <td className="py-3 px-4 text-slate-200 max-w-[240px] truncate">{p.pick}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              p.tier === 'free' ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {p.tier === 'free' ? 'Gratuit' : 'Pro'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={hasH2H ? 'text-emerald-400' : 'text-slate-500'}>
                            {hasH2H ? 'Oui' : '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Aucun match ne correspond à ce filtre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : section === 'scores' ? (
        <div className="space-y-6">
          {/* Decision Intervals Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DECISION_INTERVALS.map((interval) => {
              const count = stats.confidenceCounts[interval.id];
              const accentClass =
                interval.id === 'maximale'
                  ? 'border-amber-500/40 text-amber-400'
                  : interval.id === 'elevee'
                  ? 'border-emerald-500/40 text-emerald-400'
                  : 'border-slate-700/80 text-slate-200';
              return (
                <div
                  key={interval.id}
                  className={`bg-[#0B1220]/90 border rounded-xl p-5 ${accentClass.split(' ')[0]}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span>Intervalle de décision</span>
                    <span className={`font-mono font-bold ${accentClass.split(' ')[1]}`}>
                      {interval.rangeLabel}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-white">{interval.title}</h3>
                    <span className="font-mono text-2xl font-bold text-white tabular-nums">
                      {count}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{interval.rule}</p>
                </div>
              );
            })}
          </div>

          {/* Calculation & Poisson Pick Threshold Rules */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Modèle probabiliste & fusion IA</h2>
                <span className="text-xs font-mono text-sky-400">
                  IA active : {geminiActiveCount} / {stats.total}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Le moteur évalue les 14 marchés via une matrice de <strong className="text-white">Poisson–Dixon–Coles</strong> (domicile/extérieur, forme pondérée), retient le <strong className="text-white">Top 5 probabiliste</strong> et l’envoie sans chiffre à <strong className="text-white">Gemini</strong>. Le score final affiché est la moyenne exacte <span className="font-mono text-slate-200">(Moteur + IA) ÷ 2</span> sur le même pari retenu.
              </p>
            </div>

            <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-2.5">
              <h2 className="text-sm font-semibold text-white">Seuils de sélection (Top 5 fusionné)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-300">
                <p>
                  <strong className="text-white font-mono">≥ 55 % / 52 %</strong> → Victoire sèche (Dom. / Ext.)
                </p>
                <p>
                  <strong className="text-white font-mono">≥ 65 % / 63 %</strong> → Double chance & +1,5 buts
                </p>
                <p>
                  <strong className="text-white font-mono">≥ 62 % / 60 %</strong> → Équipe : +1,5 buts
                </p>
                <p>
                  <strong className="text-white font-mono">≥ 60 % / 59 %</strong> → +2,5 buts ou Les 2 marquent
                </p>
                <p>
                  <strong className="text-white font-mono">≥ 61 % / 74 %</strong> → Moins de 2,5 ou 3,5 buts
                </p>
                <p>
                  <strong className="text-white font-mono">≥ 74 % / Défaut</strong> → +1,5 buts ou Double chance
                </p>
              </div>
            </div>
          </div>

          {/* Real Post-Match Calibration KPIs */}
          <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Calibration réelle après coup de sifflet final
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Mesure automatique du taux de réussite réel par intervalle dès que les matchs suivis se terminent.
                </p>
              </div>
              <div className="text-right text-xs font-mono text-slate-300 space-y-0.5">
                {calibrationStats && calibrationStats.evaluatedCount > 0 ? (
                  <div className="text-emerald-400 font-semibold">
                    {calibrationStats.winRatePct} % de réussite ({calibrationStats.wonCount}/{calibrationStats.evaluatedCount})
                  </div>
                ) : (
                  <div className="text-slate-400">
                    {calibrationStats?.trackedPendingCount ?? stats.total} match(s) en attente de résultat final
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {DECISION_INTERVALS.map((interval) => {
                const bucket = calibrationStats?.byInterval[interval.id];
                const diag = getCalibrationDiagnostic(
                  interval,
                  bucket?.evaluated ?? 0,
                  bucket?.winRatePct ?? null,
                );
                return (
                  <div
                    key={`cal_${interval.id}`}
                    className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{interval.title}</span>
                      <span className="font-mono">{interval.rangeLabel}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-lg font-bold text-white tabular-nums">
                        {bucket?.winRatePct !== null && bucket?.winRatePct !== undefined
                          ? `${bucket.winRatePct} %`
                          : 'En attente'}
                      </span>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {bucket && bucket.evaluated > 0
                          ? `${bucket.won} / ${bucket.evaluated} gagnés`
                          : '0 match terminé'}
                      </span>
                    </div>
                    <div className={`text-[11px] font-medium ${diag.colorClass}`}>
                      {diag.label} · Cible {interval.minExpected}–{interval.maxExpected} %
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Per-market & per-model calibration breakdowns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800/70">
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-200">
                  Performance par famille de pari
                </h3>
                <div className="space-y-2">
                  {(
                    calibrationStats?.byMarket ?? [
                      { key: 'result_1x2', label: 'Victoire sèche (1X2)', evaluated: 0, won: 0, winRatePct: null },
                      { key: 'double_chance', label: 'Double chance', evaluated: 0, won: 0, winRatePct: null },
                      { key: 'goals', label: 'Buts & combinés', evaluated: 0, won: 0, winRatePct: null },
                    ]
                  ).map((m) => (
                    <div
                      key={m.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800/70 text-xs"
                    >
                      <span className="text-slate-300">{m.label}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {m.evaluated > 0
                          ? `${m.winRatePct} % (${m.won}/${m.evaluated})`
                          : 'En attente'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-200">
                  Performance par modèle IA
                </h3>
                <div className="space-y-2">
                  {(
                    calibrationStats?.byModel ?? [
                      { key: 'gemini-helium', label: 'Gemini Helium', evaluated: 0, won: 0, winRatePct: null },
                      { key: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', evaluated: 0, won: 0, winRatePct: null },
                      { key: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', evaluated: 0, won: 0, winRatePct: null },
                      { key: 'statistical', label: 'Moteur seul', evaluated: 0, won: 0, winRatePct: null },
                    ]
                  ).map((m) => (
                    <div
                      key={m.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800/70 text-xs"
                    >
                      <span className="text-slate-300">{m.label}</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {m.evaluated > 0
                          ? `${m.winRatePct} % (${m.won}/${m.evaluated})`
                          : 'En attente'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {calibrationStats && calibrationStats.recentResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/70">
                {calibrationStats.recentResults.slice(0, 6).map((res) => (
                  <div
                    key={res.id}
                    className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{res.match}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {res.pick} · Score {res.scoreLabel}
                      </p>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        res.status === 'won' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {res.status === 'won' ? 'Gagné' : 'Perdu'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Gemini Priority Fallback Chain */}
          <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Chaîne de priorité Gemini
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ordre de passage : Gemini Helium → Gemini 4 Hydrogen → Gemini 3.5 Flash-Lite → Moteur seul si tous en pause.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">
                Moteur seul : {Math.max(0, stats.total - geminiActiveCount)} match(s)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {modelChainSummary.map((m) => {
                const cooldownLabel = !m.available ? formatCooldownRemaining(m.cooldownUntil) : null;
                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-lg border ${
                      m.available
                        ? 'bg-slate-950/75 border-emerald-500/30'
                        : 'bg-slate-950/60 border-amber-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-400">Priorité #{m.priority}</span>
                      <span
                        className={`font-semibold ${
                          m.available ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {m.available ? 'Disponible' : 'En pause'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{m.label}</span>
                      <span className="font-mono text-base font-bold text-slate-200 tabular-nums">
                        {m.matchCount} match(s)
                      </span>
                    </div>
                    {cooldownLabel && (
                      <div className="mt-1 text-[11px] text-amber-300/90 font-mono">
                        {cooldownLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-Match 2 Scores + Decision + Interval Table */}
          <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Scores, décisions & intervalles par match ({filteredScoreRows.length})
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Comparatif détaillé entre le score statistique, le score du modèle Gemini attribué et la décision finale.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={scoreSearch}
                    onChange={(e) => setScoreSearch(e.target.value)}
                    placeholder="Rechercher un match..."
                    className="pl-8 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 w-full sm:w-52"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800/80">
                  {(
                    [
                      { id: 'all', label: 'Tous' },
                      { id: 'maximale', label: '68–84' },
                      { id: 'elevee', label: '58–67' },
                      { id: 'standard', label: '50–57' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setIntervalFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors cursor-pointer ${
                        intervalFilter === tab.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800/80">
                  <tr>
                    <th className="py-3 px-4 font-medium">Match</th>
                    <th className="py-3 px-4 font-medium">Score Moteur</th>
                    <th className="py-3 px-4 font-medium">Score Gemini</th>
                    <th className="py-3 px-4 font-medium">Score Final</th>
                    <th className="py-3 px-4 font-medium">Intervalle</th>
                    <th className="py-3 px-4 font-medium">Décision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredScoreRows.map((p) => {
                    const engineScore = p.engineScore ?? p.winProbability;
                    const hasGemini = p.geminiScore !== null && p.geminiScore !== undefined;
                    const finalScore = p.winProbability;
                    const interval = getScoreInterval(finalScore);
                    const intervalColor =
                      interval.id === 'maximale'
                        ? 'text-amber-400'
                        : interval.id === 'elevee'
                        ? 'text-emerald-400'
                        : 'text-slate-300';

                    return (
                      <tr key={p.id} className="hover:bg-slate-900/50 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-white">
                            {p.homeTeam} vs {p.awayTeam}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {p.league} · {p.kickoffLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-sky-300 tabular-nums whitespace-nowrap">
                          {engineScore} / 84
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                          {hasGemini ? (
                            <div>
                              <div className="font-semibold text-emerald-300">{p.geminiScore} / 84</div>
                              <div className="font-sans text-[11px] text-slate-400">
                                {p.aiModel ? AI_MODEL_LABELS[p.aiModel] : 'Gemini Helium'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">Absent</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-white tabular-nums">
                            {finalScore} / 84
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {hasGemini ? 'Moyenne des 2' : 'Moteur seul'}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className={`font-mono font-semibold tabular-nums ${intervalColor}`}>
                            {interval.rangeLabel}
                          </div>
                          <div className="text-[11px] text-slate-400">{interval.title}</div>
                        </td>
                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="font-medium text-slate-100 truncate">{p.pick}</div>
                          <div className="text-[11px] text-slate-400">
                            {p.predictionType} · {p.tier === 'free' ? 'Gratuit' : 'Pro'}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredScoreRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Aucun match ne correspond à ce filtre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSocialSubmit}
          className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 sm:p-6 space-y-5 max-w-3xl"
        >
          <div>
            <h2 className="text-base font-semibold text-white">
              Liens des réseaux sociaux & contact officiel
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Les liens renseignés ici deviennent immédiatement cliquables dans le pied de page pour tous les visiteurs. Laissez un champ vide pour masquer ou afficher un message d’attente.
            </p>
          </div>

          {socialError && (
            <div className="px-4 py-3 bg-red-950/50 border border-red-800/70 rounded-lg text-xs text-red-200">
              {socialError}
            </div>
          )}

          {socialSavedOk && (
            <div className="px-4 py-3 bg-emerald-950/50 border border-emerald-800/60 rounded-lg text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Liens enregistrés et publiés dans le pied de page.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                {
                  key: 'facebookUrl',
                  label: 'Facebook',
                  placeholder: 'https://facebook.com/cotemaitre',
                },
                {
                  key: 'instagramUrl',
                  label: 'Instagram',
                  placeholder: 'https://instagram.com/cotemaitre',
                },
                {
                  key: 'xUrl',
                  label: 'X (Twitter)',
                  placeholder: 'https://x.com/cotemaitre',
                },
                {
                  key: 'youtubeUrl',
                  label: 'YouTube',
                  placeholder: 'https://youtube.com/@cotemaitre',
                },
                {
                  key: 'telegramUrl',
                  label: 'Telegram',
                  placeholder: 'https://t.me/cotemaitre',
                },
                {
                  key: 'whatsappUrl',
                  label: 'Chaîne ou contact WhatsApp',
                  placeholder: 'https://whatsapp.com/channel/...',
                },
              ] as const
            ).map((field) => (
              <label key={field.key} className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">{field.label}</span>
                <input
                  type="url"
                  value={socialDraft[field.key]}
                  onChange={(e) => handleSocialFieldChange(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </label>
            ))}

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">
                E-mail de contact support (affiché dans Mentions légales & Confidentialité)
              </span>
              <input
                type="email"
                value={socialDraft.contactEmail}
                onChange={(e) => handleSocialFieldChange('contactEmail', e.target.value)}
                placeholder="contact@cotemaitre.com"
                className="w-full px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <p className="text-[11px] text-slate-500">
              Format sécurisé requis : chaque lien réseau doit commencer par <span className="font-mono text-slate-400">https://</span>.
            </p>
            <button
              type="submit"
              disabled={savingSiteSettings || !onSaveSiteSettings}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSiteSettings ? 'Enregistrement...' : 'Enregistrer les liens'}
            </button>
          </div>
        </form>
      )}

      {section === 'reseaux' && (
        <div className="bg-[#0B1220]/90 border border-slate-800/90 rounded-xl p-5 sm:p-6 space-y-4 max-w-3xl">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 flex items-center justify-center shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Mini App Telegram</h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Le site s’adapte automatiquement lorsqu’il est ouvert depuis Telegram (bouton Retour natif, zones sûres écran et barre tactile en bas).
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-lg bg-slate-950/80 border border-slate-800">
            <code className="flex-1 text-xs font-mono text-emerald-300 truncate">{miniAppUrl}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(miniAppUrl);
                setCopiedMiniAppUrl(true);
                window.setTimeout(() => setCopiedMiniAppUrl(false), 2500);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedMiniAppUrl ? 'Lien copié' : 'Copier l’URL Web App'}
            </button>
          </div>

          <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>Sur Telegram, ouvrez <strong>@BotFather</strong> et créez un bot avec <code className="font-mono text-slate-200">/newbot</code> (ou choisissez votre bot existant).</li>
            <li>Pour afficher le bouton <strong>Ouvrir</strong> sur le profil du bot et dans la liste de discussions : ouvrez <code className="font-mono text-slate-200">/mybots</code> → votre bot → <strong>Bot Settings</strong> → <strong>Configure Mini App</strong> → <strong>Enable Mini App</strong>, puis collez l’URL Web App ci-dessus (en plus de <strong>Menu Button</strong> pour le bouton dans le chat).</li>
            <li>Ajoutez aussi le domaine Render dans Firebase Console (Authentication → Domaines autorisés).</li>
          </ol>

          <div className="pt-2 border-t border-slate-800/80 space-y-3">
            <p className="text-xs font-semibold text-white">
              Visuels prêts pour @BotFather (CoteMaître avec ballon)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/75 border border-slate-800">
                <img
                  src="/telegram-botpic-512.png"
                  alt="Avatar Bot Telegram 512x512"
                  className="w-14 h-14 rounded-full object-cover border border-slate-700 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-medium text-slate-200 truncate">
                    Avatar Botpic · 512×512 px
                  </p>
                  <a
                    href="/telegram-botpic-512.png"
                    download="cotemaitre-botpic-512.png"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger PNG
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/75 border border-slate-800">
                <img
                  src="/telegram-banner-640x360.jpg"
                  alt="Bannière Mini App Telegram 640x360"
                  className="w-20 h-[45px] rounded-lg object-cover border border-slate-700 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-medium text-slate-200 truncate">
                    Bannière /newapp · 640×360 px
                  </p>
                  <a
                    href="/telegram-banner-640x360.jpg"
                    download="cotemaitre-banner-640x360.jpg"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Télécharger JPG
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
