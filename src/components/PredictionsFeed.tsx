import { useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  CONFIDENCE_LABELS,
  LEAGUE_LABELS,
  type AutomatedPrediction,
  type LeagueKey,
} from '../types/sports';
import { PredictionCard } from './PredictionCard';
import { hapticFeedback } from '../lib/telegram';

interface PredictionsFeedProps {
  predictions: AutomatedPrediction[];
  loadingSlate: boolean;
  slateError: string | null;
  hasProAccess: boolean;
  planLabel: string;
  dailyFreeStatus?: 'available' | 'used' | 'none_today';
  telegramFirstName?: string | null;
  onNavigateUpgrade: () => void;
}

const LEAGUE_FILTERS: Array<{ id: LeagueKey | 'all'; label: string }> = [
  { id: 'all', label: 'Toutes les ligues' },
  { id: 'ligue1', label: 'Ligue 1' },
  { id: 'premier_league', label: 'Premier League' },
  { id: 'ucl', label: 'Ligue des Champions' },
  { id: 'laliga', label: 'La Liga' },
  { id: 'serie_a', label: 'Serie A' },
  { id: 'bundesliga', label: 'Bundesliga' },
];

const BASIS_PILLARS = [
  {
    index: '01',
    title: 'Forme récente (5 derniers matchs)',
    desc: 'Les résultats des 5 dernières rencontres de chaque équipe : victoires, nuls et défaites.',
  },
  {
    index: '02',
    title: 'Attaque et défense',
    desc: 'La moyenne de buts marqués et encaissés par chaque club depuis le début de la saison.',
  },
  {
    index: '03',
    title: 'Terrain et face-à-face',
    desc: 'L’avantage de jouer devant son public et le bilan des derniers matchs entre les deux équipes.',
  },
  {
    index: '04',
    title: 'Classement actuel',
    desc: 'La position et les points de chaque équipe dans son championnat avant le coup d’envoi.',
  },
];

export function PredictionsFeed({
  predictions,
  loadingSlate,
  slateError,
  hasProAccess,
  planLabel,
  dailyFreeStatus = 'available',
  telegramFirstName = null,
  onNavigateUpgrade,
}: PredictionsFeedProps) {
  const [leagueFilter, setLeagueFilter] = useState<LeagueKey | 'all'>('all');
  const [playerImgFailed, setPlayerImgFailed] = useState(false);

  const filteredPredictions = useMemo(() => {
    if (leagueFilter === 'all') return predictions;
    return predictions.filter((item) => item.leagueKey === leagueFilter);
  }, [predictions, leagueFilter]);

  const topReliablePicks = useMemo(() => {
    return [...predictions].sort((a, b) => b.winProbability - a.winProbability).slice(0, 4);
  }, [predictions]);

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Page Title & Competition/Tier Filters */}
      <section className="flex flex-col gap-5 border-b border-slate-800/80 pb-5">
        <div>
          {telegramFirstName && (
            <p className="mb-1.5 text-xs font-medium text-emerald-400">
              Bonjour {telegramFirstName} · Mini App Telegram
            </p>
          )}
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight leading-tight">
            Avant-Match & Prédictions Football
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
            Les projecteurs s’allument sur les plus belles pelouses d’Europe : retrouvez les meilleures descriptions d’avant-match et des prédictions claires sur la forme des équipes, l’attaque, la défense et l’enjeu réel avant chaque coup d’envoi.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {LEAGUE_FILTERS.map((lg) => (
            <button
              key={lg.id}
              type="button"
              onClick={() => {
                hapticFeedback('selection');
                setLeagueFilter(lg.id);
              }}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                leagueFilter === lg.id
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-300 text-slate-950 font-semibold shadow-md shadow-emerald-500/20'
                  : 'bg-[#090F1B]/90 border border-slate-800/90 text-slate-300 hover:border-slate-600 hover:text-white'
              }`}
            >
              {lg.label}
            </button>
          ))}
        </div>
      </section>

      {slateError && (
        <div
          role="alert"
          className="p-4 bg-red-950/90 border border-red-800 rounded-xl text-sm text-red-200"
        >
          {slateError}
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5 sm:space-y-6">
          {loadingSlate ? (
            <div className="grid grid-cols-1 gap-6">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="bg-[#090F1B]/90 border border-slate-800 rounded-xl p-6 space-y-4 animate-pulse"
                >
                  <div className="h-3 w-48 bg-slate-800 rounded" />
                  <div className="h-14 w-full bg-slate-900 rounded-lg" />
                  <div className="h-16 w-full bg-slate-900 rounded-lg" />
                </div>
              ))}
            </div>
          ) : filteredPredictions.length === 0 ? (
            <div className="bg-[#090F1B]/90 border border-slate-800 rounded-xl p-8 sm:p-10 text-center">
              <h2 className="font-display text-lg font-bold text-white">
                Aucun match disponible pour {leagueFilter === 'all' ? 'ce filtre' : LEAGUE_LABELS[leagueFilter]}
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Aucune prédiction ne correspond à ce filtre pour le moment.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setLeagueFilter('all')}
                  className="px-4 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Tout afficher
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:gap-6">
              {!hasProAccess && dailyFreeStatus !== 'available' && (
                <div className="bg-[#0B1220]/90 border border-amber-400/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-black/25">
                  <div>
                    <p className="text-xs font-semibold text-amber-400">Gratuite du jour</p>
                    <h2 className="mt-1 font-display text-base sm:text-lg font-bold text-white">
                      Prochain gratuit disponible demain
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {dailyFreeStatus === 'used'
                        ? 'Le pronostic gratuit d’aujourd’hui a déjà commencé. Un seul gratuit est offert par jour.'
                        : 'Aucun match éligible ne se joue aujourd’hui. Un nouveau pronostic gratuit sera proposé demain.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateUpgrade}
                    className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                  >
                    S’abonner
                  </button>
                </div>
              )}
              {filteredPredictions.map((prediction) => (
                <PredictionCard
                  key={prediction.id}
                  prediction={prediction}
                  hasProAccess={hasProAccess}
                  onRequestUpgrade={onNavigateUpgrade}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right Analytical Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          {/* 1. Real Player Visual Spotlight + Pro Subscription Card */}
          <section className="group relative overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-br from-[#121A2E]/95 via-[#0A101D]/92 to-[#1B150A]/94 shadow-[0_12px_36px_-10px_rgba(245,158,11,0.22)] transition-colors duration-200 hover:border-amber-300/75">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 z-10"
            />
            <div className="relative h-48 overflow-hidden">
              {!playerImgFailed ? (
                <img
                  src="/src/assets/images/football_player_night_action_1797694601499.jpg"
                  alt="Joueur de football professionnel en pleine course sous les projecteurs du stade"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setPlayerImgFailed(true)}
                  className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-slate-900 to-amber-950/40" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B111E] via-[#0B111E]/40 to-transparent" />
              <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-amber-400">
                    {hasProAccess ? `Statut : ${planLabel}` : 'Abonnement unique'}
                  </p>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-white leading-snug">
                    {hasProAccess ? 'Accès Pro actif' : 'Pass Pro Matchday'}
                  </h2>
                </div>
                {!hasProAccess && (
                  <div className="text-right shrink-0">
                    <p className="font-mono text-base font-bold text-amber-300 tabular-nums">
                      500 FCFA<span className="text-[11px] font-normal text-slate-300">/1er mois</span>
                    </p>
                    <p className="text-[10px] text-slate-300">puis 2 000 FCFA / mois</p>
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 pt-3 border-t border-amber-500/15">
              <p className="text-xs text-slate-200 leading-relaxed">
                {hasProAccess
                  ? 'Toutes les prédictions des 6 grands championnats et leurs explications complètes sont actives sur votre compte.'
                  : 'Profitez d’une prédiction offerte chaque jour, ou débloquez toutes les affiches européennes dès maintenant : 500 FCFA le 1er mois, puis 2 000 FCFA / mois.'}
              </p>
              <button
                type="button"
                onClick={onNavigateUpgrade}
                className={`mt-4 w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  hasProAccess
                    ? 'bg-slate-800 text-white hover:bg-slate-700'
                    : 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 hover:from-amber-300 hover:to-yellow-200 shadow-lg shadow-amber-500/20'
                }`}
              >
                {hasProAccess ? 'Gérer mon abonnement' : 'S’abonner'}
              </button>
            </div>
          </section>

          {/* 2. How Predictions Are Built ("Sur quoi on se base") */}
          <section className="bg-[#090F1B]/92 border border-slate-800/90 rounded-xl p-5 shadow-lg shadow-black/30">
            <h2 className="font-display text-base font-bold text-white">
              Sur quoi nos prédictions se basent
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Chaque match est analysé automatiquement selon quatre critères simples :
            </p>

            <div className="mt-4 space-y-3.5">
              {BASIS_PILLARS.map((pillar) => (
                <div
                  key={pillar.title}
                  className="border-t border-slate-800/80 pt-3.5 first:border-t-0 first:pt-0 flex items-start gap-3"
                >
                  <span className="font-mono text-xs font-semibold text-emerald-400 pt-0.5 shrink-0 tabular-nums">
                    {pillar.index}
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-white">{pillar.title}</p>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">{pillar.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Top Confidence Picks Today (No Percentages) */}
          <section className="bg-[#090F1B]/92 border border-slate-800/90 rounded-xl p-5 shadow-lg shadow-black/30">
            <h2 className="font-display text-base font-bold text-white">
              Affiches les plus solides du jour
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Une affiche est offerte chaque jour en accès gratuit
            </p>

            <div className="mt-4 divide-y divide-slate-800/80">
              {topReliablePicks.map((item) => {
                const locked = item.tier === 'pro' && !hasProAccess;
                return (
                  <div key={item.id} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.homeCode} vs {item.awayCode} · {item.league}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400 truncate">
                        {locked ? (
                          <span className="inline-flex items-center gap-1 text-amber-400">
                            <Lock className="w-3 h-3 shrink-0" /> Réservée Pro
                          </span>
                        ) : (
                          item.pick
                        )}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        item.tier === 'free'
                          ? 'text-emerald-400'
                          : item.confidence === 'maximale'
                          ? 'text-amber-400'
                          : 'text-slate-300'
                      }`}
                    >
                      {item.tier === 'free' ? 'Gratuite' : CONFIDENCE_LABELS[item.confidence]}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
