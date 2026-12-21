import { memo } from 'react';
import { Lock } from 'lucide-react';
import {
  CONFIDENCE_LABELS,
  type AutomatedPrediction,
  type FormResult,
} from '../types/sports';
import { ClubShield } from './ClubShield';

interface PredictionCardProps {
  prediction: AutomatedPrediction;
  hasProAccess: boolean;
  onRequestUpgrade: () => void;
}

function FormStrip({ form }: { form: FormResult[] }) {
  return (
    <div className="flex items-center gap-1 shrink-0" aria-label="Forme sur les 5 derniers matchs">
      {form.map((res, idx) => (
        <span
          key={idx}
          className={`w-5 h-5 rounded text-[10px] font-mono font-semibold inline-flex items-center justify-center ${
            res === 'V'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
              : res === 'N'
              ? 'bg-slate-700/60 text-slate-300 border border-slate-600/60'
              : 'bg-red-500/20 text-red-300 border border-red-500/35'
          }`}
        >
          {res}
        </span>
      ))}
    </div>
  );
}

export const PredictionCard = memo(function PredictionCard({
  prediction,
  hasProAccess,
  onRequestUpgrade,
}: PredictionCardProps) {
  const isLocked = prediction.tier === 'pro' && !hasProAccess;
  const isFreeHighlight = prediction.tier === 'free';

  return (
    <article
      className={`group relative overflow-hidden bg-[#090F1B]/92 rounded-xl p-4 sm:p-6 flex flex-col justify-between shadow-lg shadow-black/35 transition-colors duration-200 ${
        isFreeHighlight
          ? 'border border-emerald-500/45 hover:border-emerald-400/70'
          : 'border border-slate-800/90 hover:border-slate-700'
      }`}
    >
      {/* Subtle Dual-Club Accent Hairline */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px] opacity-85"
        style={{
          background: isFreeHighlight
            ? 'linear-gradient(90deg, #10B981 0%, #34D399 50%, #F59E0B 100%)'
            : `linear-gradient(90deg, ${prediction.homeColor} 0%, rgba(148,163,184,0.22) 50%, ${prediction.awayColor} 100%)`,
        }}
      />

      <div>
        {/* League + Optional Stadium + Kickoff + Plan Tier */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-400">
          <p className="min-w-0">
            <span className="text-slate-100 font-semibold">{prediction.league}</span>
            {prediction.stadium && (
              <>
                <span aria-hidden="true" className="mx-1.5 text-slate-600">
                  ·
                </span>
                <span>{prediction.stadium}</span>
              </>
            )}
            <span aria-hidden="true" className="mx-1.5 text-slate-600">
              ·
            </span>
            <span className="whitespace-nowrap text-slate-300">{prediction.kickoffLabel}</span>
          </p>
          <span
            className={`font-mono text-xs font-semibold shrink-0 ${
              isFreeHighlight ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {isFreeHighlight ? 'Gratuite du jour' : 'Abonnement Pro'}
          </span>
        </div>

        {/* Full-Bleed Broadcast Confrontation Band */}
        <div className="mt-4 -mx-4 sm:-mx-6 px-4 sm:px-6 py-4 bg-[#060A13]/65 border-y border-slate-800/80">
          {/* Mobile layout (< sm) */}
          <div className="flex flex-col gap-3 sm:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ClubShield
                  code={prediction.homeCode}
                  color={prediction.homeColor}
                  crestUrl={prediction.homeCrest}
                  teamName={prediction.homeTeam}
                  size="sm"
                />
                <h3 className="font-display text-sm font-bold text-white leading-snug break-words">
                  {prediction.homeTeam}
                </h3>
              </div>
              <FormStrip form={prediction.homeForm} />
            </div>

            <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
              <span className="flex-1 h-px bg-slate-800/90" />
              <span className="tracking-wider">CONTRE</span>
              <span className="flex-1 h-px bg-slate-800/90" />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ClubShield
                  code={prediction.awayCode}
                  color={prediction.awayColor}
                  crestUrl={prediction.awayCrest}
                  teamName={prediction.awayTeam}
                  size="sm"
                />
                <h3 className="font-display text-sm font-bold text-white leading-snug break-words">
                  {prediction.awayTeam}
                </h3>
              </div>
              <FormStrip form={prediction.awayForm} />
            </div>
          </div>

          {/* Desktop / Tablet layout (>= sm) */}
          <div className="hidden sm:grid grid-cols-11 items-center gap-3">
            <div className="col-span-5 flex items-center gap-3.5 min-w-0">
              <ClubShield
                code={prediction.homeCode}
                color={prediction.homeColor}
                crestUrl={prediction.homeCrest}
                teamName={prediction.homeTeam}
              />
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white leading-snug truncate">
                  {prediction.homeTeam}
                </h3>
                <div className="mt-1.5">
                  <FormStrip form={prediction.homeForm} />
                </div>
              </div>
            </div>

            <div className="col-span-1 text-center">
              <span className="font-mono text-xs font-semibold tracking-widest text-slate-500">
                VS
              </span>
            </div>

            <div className="col-span-5 flex items-center justify-end gap-3.5 min-w-0 text-right">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white leading-snug truncate">
                  {prediction.awayTeam}
                </h3>
                <div className="mt-1.5 flex justify-end">
                  <FormStrip form={prediction.awayForm} />
                </div>
              </div>
              <ClubShield
                code={prediction.awayCode}
                color={prediction.awayColor}
                crestUrl={prediction.awayCrest}
                teamName={prediction.awayTeam}
              />
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Forme récente : 5 derniers matchs</span>
          </div>
        </div>

        {isLocked ? (
          <div className="mt-4 pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Prédiction</span>
                </p>
                <span className="text-xs font-semibold text-amber-400 shrink-0">
                  {CONFIDENCE_LABELS[prediction.confidence]}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-white">
                Réservée aux abonnés Pro
              </p>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Passez à l’abonnement Pro (500 FCFA le 1er mois, puis 2 000 FCFA / mois) pour lire la prédiction et ses raisons détaillées.
              </p>
            </div>
            <button
              type="button"
              onClick={onRequestUpgrade}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto shadow-md shadow-amber-500/15"
            >
              S’abonner
            </button>
          </div>
        ) : (
          <>
            {/* Clear Prediction + Confidence Level aligned on the same row */}
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-xs font-semibold text-emerald-400">Prédiction</p>
                <span className="text-xs font-semibold text-amber-400 shrink-0">
                  {CONFIDENCE_LABELS[prediction.confidence]}
                </span>
              </div>
              <p className="mt-1 font-display text-lg sm:text-xl font-bold text-white leading-snug">
                {prediction.pick}
              </p>
            </div>

            {/* Plain-language rationale & Basis ("Sur quoi on se base") */}
            <div className="mt-4 pt-4 border-t border-slate-800/80 space-y-3.5">
              <p className="text-sm text-slate-200 leading-relaxed">{prediction.rationale}</p>

              <div>
                <p className="text-xs font-semibold text-emerald-400">
                  Sur quoi cette prédiction se base :
                </p>
                <ul className="mt-2 space-y-2 text-xs sm:text-sm text-slate-300">
                  {prediction.keyFactors.map((factor, index) => (
                    <li key={index} className="flex items-start gap-2.5 leading-relaxed">
                      <span className="font-mono text-emerald-400 font-semibold select-none shrink-0">
                        —
                      </span>
                      <span>{factor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </article>
  );
});
