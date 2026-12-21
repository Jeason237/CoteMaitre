import { useState } from 'react';
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { ADMIN_EMAIL } from '../lib/lockedPredictions';
import { isTelegramMiniApp } from '../lib/telegram';
import type { PlanTier } from '../types/sports';

interface PricingViewProps {
  onPlanActivated: (plan: PlanTier) => void;
  onBack: () => void;
}

interface TierSpec {
  id: 'free' | 'pro';
  audience: string;
  name: string;
  price: string;
  cadence: string;
  summary: string;
  limits: Array<{ label: string; value: string }>;
  highlights: string[];
  featured?: boolean;
}

const TIERS: TierSpec[] = [
  {
    id: 'free',
    audience: 'Pour découvrir chaque journée',
    name: 'Accès Gratuit',
    price: '0 FCFA',
    cadence: 'sans engagement',
    summary:
      'Recevez chaque jour une prédiction complète en accès libre, accompagnée de son explication claire et des points clés du match.',
    limits: [
      { label: 'Prédiction gratuite', value: '1 par jour' },
      { label: 'Analyse incluse', value: 'Prédiction & raisons clés' },
      { label: 'Autres affiches du jour', value: 'Réservées Pro' },
    ],
    highlights: [
      'Une affiche européenne offerte automatiquement chaque jour',
      'Lecture claire de la forme des deux équipes sur les 5 derniers matchs',
      'Aucun engagement ni carte requise pour commencer',
    ],
  },
  {
    id: 'pro',
    audience: 'L’unique abonnement complet',
    name: 'Abonnement Pro',
    price: '500 FCFA',
    cadence: 'le 1er mois, puis 2 000 FCFA / mois',
    summary:
      'Vivez chaque soirée football à 100% : débloquez toutes les prédictions du jour sur les 6 plus grands championnats européens.',
    limits: [
      { label: 'Prédictions du jour', value: 'Toutes les affiches débloquées' },
      { label: 'Compétitions couvertes', value: 'Top 5 Européen + Ligue des Champions' },
      { label: 'Analyse incluse', value: 'Raisons & critères complets' },
    ],
    highlights: [
      'Accès illimité à la Ligue 1, Premier League, Ligue des Champions, Liga, Serie A et Bundesliga',
      'Visibilité immédiate sur toutes les sélections à très haute confiance',
      'Offre de bienvenue à 500 FCFA le 1er mois, puis 2 000 FCFA / mois sans option cachée',
    ],
    featured: true,
  },
];

function formatSubscriptionEnd(value: unknown): string | null {
  if (!value) return null;
  let ms: number | null = null;
  if (value instanceof Timestamp) {
    ms = value.toMillis();
  } else if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: unknown }).toMillis;
    if (typeof fn === 'function') ms = Number(fn.call(value));
  } else if (typeof value === 'string' || typeof value === 'number') {
    const t = new Date(value).getTime();
    if (!Number.isNaN(t)) ms = t;
  }
  if (!ms) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(ms));
}

export function PricingView({ onPlanActivated, onBack }: PricingViewProps) {
  const {
    isSignedIn,
    user,
    profile,
    signInWithGoogle,
    signInWithTelegram,
    updateUserPlan,
    loadingAction,
  } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [proBannerFailed, setProBannerFailed] = useState(false);
  const isAdmin =
    Boolean(user?.emailVerified) && user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const rawPlan = profile?.plan ?? 'free';
  const currentTier: 'free' | 'pro' =
    isAdmin || rawPlan === 'pro' || rawPlan === 'elite' ? 'pro' : 'free';
  const introAlreadyUsed = !isAdmin && Boolean(profile?.hasUsedIntroOffer) && currentTier === 'free';
  const subscriptionEndLabel =
    !isAdmin && currentTier === 'pro' ? formatSubscriptionEnd(profile?.subscriptionEndsAt) : null;

  const handleSelectPlan = async (planId: 'free' | 'pro') => {
    if (!isSignedIn) {
      if (planId === 'free') {
        onBack();
        return;
      }
      if (isTelegramMiniApp()) {
        await signInWithTelegram();
      } else {
        await signInWithGoogle();
      }
      return;
    }
    if (isAdmin || planId === currentTier) return;
    try {
      await updateUserPlan(planId);
      onPlanActivated(planId);
    } catch {
      // Error message is already surfaced cleanly through authError banner
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Retour aux prédictions</span>
        </button>
      </div>

      {isAdmin && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-200 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Compte administrateur : votre accès Pro est actif automatiquement et de manière permanente, sans abonnement payant ni comptabilisation dans les statistiques d’abonnés.
          </span>
        </div>
      )}

      {/* Real Player Action Banner */}
      <section className="group relative overflow-hidden rounded-xl border border-slate-800/90 bg-[#0B111E]/94 min-h-[220px] flex items-end shadow-xl shadow-black/35">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/football_striker_celebration_pro_1797694603455.jpg"
            alt="Joueur de football professionnel sur la pelouse éclairée d'un grand stade européen"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-60 transition-transform duration-700 ease-out group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B111E] to-amber-950/30" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#060911]/95 via-[#060911]/72 to-[#060911]/30" />

        <div className="relative z-10 p-5 sm:p-8 max-w-2xl">
          <p className="text-xs font-semibold text-amber-400">
            {introAlreadyUsed
              ? '1 prédiction gratuite par jour · Offre Pro : 2 000 FCFA / mois'
              : '1 prédiction gratuite par jour · Offre Pro : 500 FCFA le 1er mois, puis 2 000 FCFA / mois'}
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white leading-snug">
            Passez à l’abonnement Pro et ne manquez plus aucune grande affiche
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed">
            {introAlreadyUsed
              ? 'Votre compte a déjà bénéficié de l’offre de bienvenue à 500 FCFA. Réactivez votre accès complet à 2 000 FCFA par mois.'
              : 'Commencez librement avec votre prédiction offerte chaque jour, puis débloquez l’intégralité des championnats européens à 500 FCFA le premier mois, puis 2 000 FCFA par mois.'}
          </p>
        </div>
      </section>

      {/* Subscription Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 items-stretch max-w-5xl mx-auto">
        {TIERS.map((tier) => {
          const isCurrent = Boolean(isSignedIn && currentTier === tier.id);
          const isPro = Boolean(tier.featured);

          return (
            <section
              key={tier.id}
              className={`group relative overflow-hidden rounded-2xl flex flex-col justify-between transition-colors duration-200 ${
                isPro
                  ? 'bg-gradient-to-br from-[#141E34]/95 via-[#0B1220]/94 to-[#1D1609]/92 border-2 border-amber-400/80 shadow-[0_18px_50px_-15px_rgba(245,158,11,0.3)]'
                  : 'bg-gradient-to-b from-[#0E1626]/92 to-[#080D18]/94 border border-slate-700/80 shadow-xl shadow-black/35 hover:border-emerald-500/45'
              }`}
            >
              {/* Top Metallic Match-Pass Accent Strip */}
              <div
                aria-hidden="true"
                className="h-1.5 w-full"
                style={{
                  background: isPro
                    ? 'linear-gradient(90deg, #F59E0B 0%, #FDE047 50%, #10B981 100%)'
                    : 'linear-gradient(90deg, #10B981 0%, #34D399 45%, rgba(148,163,184,0.25) 100%)',
                }}
              />

              {/* Subtle Visual Header Strip Inside Pro Card */}
              {isPro && (
                <div className="relative h-28 overflow-hidden border-b border-amber-400/20">
                  {!proBannerFailed ? (
                    <img
                      src="/src/assets/images/football_vip_tunnel_1797692861618.jpg"
                      alt="Tunnel d'accès à la pelouse avant un grand match européen"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setProBannerFailed(true)}
                      className="w-full h-full object-cover object-center opacity-55 transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-r from-amber-950/50 via-[#0E1626] to-emerald-950/40" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101728] via-[#101728]/55 to-transparent" />
                  <div className="absolute inset-x-6 bottom-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Pass Complet Matchday</span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-300">
                      Unique abonnement
                    </span>
                  </div>
                </div>
              )}

              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <p
                      className={`text-xs font-semibold ${
                        isPro ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {tier.audience}
                    </p>
                  </div>

                  <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
                    {tier.name}
                  </h2>

                  {/* Price Lockup */}
                  <div className="mt-4 pb-5 border-b border-slate-800/80 flex items-baseline gap-2.5 flex-wrap">
                    <span
                      className={`font-mono text-3xl sm:text-4xl font-bold tabular-nums ${
                        isPro ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {isPro && introAlreadyUsed ? '2 000 FCFA' : tier.price}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-400">
                      {isPro && introAlreadyUsed ? '/ mois (offre 1er mois déjà utilisée)' : tier.cadence}
                    </span>
                  </div>

                  {isPro && subscriptionEndLabel && (
                    <p className="mt-3 text-xs font-medium text-emerald-300">
                      Abonnement actif jusqu’au {subscriptionEndLabel}
                    </p>
                  )}

                  <p className="mt-4 text-sm text-slate-200 leading-relaxed">{tier.summary}</p>

                  {/* Ticket-Style Specifications */}
                  <dl className="mt-6 border-y border-slate-800/80 divide-y divide-slate-800/70 text-xs">
                    {tier.limits.map((lim) => (
                      <div
                        key={lim.label}
                        className="py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
                      >
                        <dt className="text-slate-400">{lim.label}</dt>
                        <dd
                          className={`font-mono font-semibold tabular-nums sm:text-right ${
                            isPro ? 'text-amber-200' : 'text-slate-100'
                          }`}
                        >
                          {lim.value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <ul className="mt-5 space-y-3 text-xs sm:text-sm text-slate-200">
                    {tier.highlights.map((item) => {
                      const text =
                        isPro && introAlreadyUsed && item.includes('500 FCFA')
                          ? 'Renouvellement mensuel à 2 000 FCFA / mois, sans engagement ni option cachée'
                          : item;
                      return (
                        <li key={item} className="flex items-start gap-2.5 leading-relaxed">
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              isPro ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          />
                          <span>{text}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="mt-8 pt-5 border-t border-slate-800/80">
                  <button
                    type="button"
                    disabled={isCurrent || isAdmin || loadingAction}
                    onClick={() => handleSelectPlan(tier.id)}
                    className={`w-full py-3 px-5 text-sm font-semibold rounded-xl transition-all cursor-pointer disabled:cursor-default ${
                      isCurrent
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : isAdmin
                        ? 'bg-slate-800/60 text-slate-400 border border-slate-800'
                        : isPro
                        ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 hover:from-amber-300 hover:to-yellow-200 shadow-lg shadow-amber-500/25'
                        : 'bg-slate-800/90 text-white hover:bg-slate-700 border border-slate-700'
                    }`}
                  >
                    {isAdmin
                      ? isPro
                        ? 'Accès Pro inclus (Administrateur)'
                        : 'Non requis (compte administrateur)'
                      : isCurrent
                      ? 'Formule active sur votre compte'
                      : tier.id === 'free'
                      ? isSignedIn
                        ? 'Revenir à l’Accès Gratuit'
                        : 'Continuer gratuitement'
                      : 'S’abonner'}
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <p className="text-xs text-slate-300 max-w-5xl mx-auto leading-relaxed">
        Mode démonstration : l’activation de l’abonnement Pro (500 FCFA le 1er mois une seule fois par compte, puis 2 000 FCFA / mois) met à jour votre compte instantanément pour 30 jours sans prélèvement réel, afin de tester l’ensemble des prédictions débloquées.
      </p>
    </div>
  );
}
