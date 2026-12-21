import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Gift,
  LogIn,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hapticFeedback, shareTelegramInvite } from '../lib/telegram';

interface TelegramReferralViewProps {
  telegramBotUrl?: string;
  onBack: () => void;
  onNotice: (msg: string) => void;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}

function extractTelegramUsername(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https?:\/\/(?:t\.me|telegram\.me)\/([a-zA-Z0-9_]{3,64})/i);
  if (!match?.[1]) return null;
  const handle = match[1].replace(/^@/, '');
  if (!handle || handle.toLowerCase() === 'share') return null;
  return handle;
}

function getInitials(name: string, username?: string): string {
  const src = (username || name || 'M').replace(/^@/, '').trim();
  return src.slice(0, 2).toUpperCase();
}

export function TelegramReferralView({
  telegramBotUrl,
  onBack,
  onNotice,
}: TelegramReferralViewProps) {
  const {
    authMethod,
    profile,
    referralStatus,
    loadingReferral,
    loadingAction,
    signInWithTelegram,
    refreshReferralStatus,
    activateReferralReward,
  } = useAuth();

  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (authMethod === 'telegram') {
      void refreshReferralStatus();
    }
  }, [authMethod, refreshReferralStatus]);

  const telegramId = profile?.telegramId;
  const referralCode =
    referralStatus?.referralCode || (telegramId ? `ref_${telegramId}` : '');
  const botUsername =
    referralStatus?.botUsername || extractTelegramUsername(telegramBotUrl);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';

  const directMiniAppUrl =
    referralCode && botUsername
      ? `https://t.me/${botUsername}?startapp=${encodeURIComponent(referralCode)}`
      : referralCode && origin
      ? `${origin}/r/${referralCode}`
      : '';

  const hiddenShareText =
    'Rejoins CoteMaître sur Telegram : 1 pronostic foot IA gratuit chaque jour et analyses complètes sur les grands championnats !';

  const cycleCount = referralStatus?.cycleCount ?? profile?.referralCyclePaidCount ?? 0;
  const cycleTarget = referralStatus?.cycleTarget ?? 5;
  const remainingForReward = Math.max(0, cycleTarget - cycleCount);
  const availableRewards =
    referralStatus?.availableProRewards ?? profile?.availableProRewards ?? 0;
  const claimedRewards =
    referralStatus?.claimedProRewards ?? profile?.claimedProRewards ?? 0;
  const totalInvited = referralStatus?.totalInvited ?? 0;
  const totalPaid =
    referralStatus?.totalPaidReferrals ?? profile?.totalPaidReferrals ?? 0;
  const referrals = referralStatus?.referrals ?? [];

  const handleShareTelegram = () => {
    if (!directMiniAppUrl) return;
    hapticFeedback('medium');
    shareTelegramInvite(directMiniAppUrl, hiddenShareText);
  };

  const handleCopyInviteLink = async () => {
    if (!directMiniAppUrl) return;
    hapticFeedback('light');
    try {
      await navigator.clipboard.writeText(directMiniAppUrl);
      setCopiedLink(true);
      onNotice('Lien d’invitation Mini App copié.');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onNotice('Copie impossible sur cet appareil.');
    }
  };

  const handleActivateMonth = async () => {
    hapticFeedback('medium');
    const ok = await activateReferralReward();
    if (ok) {
      onNotice('1 mois de Pass Pro gratuit activé sur votre compte !');
    }
  };

  return (
    <section className="max-w-xl mx-auto space-y-5 pb-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            hapticFeedback('selection');
            onBack();
          }}
          className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl border border-slate-800 bg-[#0A101D]/90 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Retour
        </button>

        {authMethod === 'telegram' && (
          <button
            type="button"
            disabled={loadingReferral}
            onClick={() => {
              hapticFeedback('light');
              void refreshReferralStatus();
            }}
            aria-label="Actualiser le parrainage"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-800 bg-[#0A101D]/90 text-xs font-medium text-slate-300 hover:text-emerald-300 hover:border-emerald-500/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingReferral ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        )}
      </div>

      {authMethod !== 'telegram' ? (
        <div className="rounded-2xl border border-slate-800 bg-gradient-to-b from-[#0E182B] to-[#080E1A] p-6 space-y-4 shadow-xl shadow-black/45">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <LogIn className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                Parrainage Telegram
              </h1>
              <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                Connectez votre compte Telegram pour générer votre lien d’invitation et cumuler vos mois de Pass Pro offerts.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingAction}
            onClick={() => void signInWithTelegram()}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-colors cursor-pointer disabled:opacity-60"
          >
            {loadingAction ? 'Connexion…' : 'Activer mon espace Parrainage'}
          </button>
        </div>
      ) : (
        <>
          {/* Hero Referral Card */}
          <div className="relative overflow-hidden rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-[#0F1B2E] via-[#0B1323] to-[#070C17] p-6 shadow-2xl shadow-black/50 space-y-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-20 w-56 h-56 rounded-full bg-emerald-400/12 blur-3xl"
            />

            <div className="relative flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-emerald-400">
                  Programme Parrainage
                </p>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                  5 abonnés = 1 mois Pro
                </h1>
                <p className="text-xs text-slate-300 leading-relaxed max-w-sm">
                  Invitez 5 amis qui prennent un abonnement payant pour gagner 1 mois Pro à activer vous-même. Le compteur repart ensuite à 0.
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-emerald-400/12 border border-emerald-400/30 text-emerald-400 flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </div>
            </div>

            {/* Progress Counter */}
            <div className="relative space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono tabular-nums text-4xl font-bold text-white leading-none">
                    {cycleCount}
                  </span>
                  <span className="font-mono tabular-nums text-lg text-slate-400 leading-none">
                    / {cycleTarget}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-xs font-semibold text-emerald-300">
                  {remainingForReward === 1
                    ? 'Plus que 1 abonné'
                    : `Encore ${remainingForReward} abonnés`}
                </span>
              </div>

              <div
                className="grid grid-cols-5 gap-2"
                role="progressbar"
                aria-valuenow={cycleCount}
                aria-valuemin={0}
                aria-valuemax={cycleTarget}
                aria-label={`${cycleCount} sur ${cycleTarget} abonnés payants`}
              >
                {Array.from({ length: cycleTarget }).map((_, idx) => {
                  const filled = idx < cycleCount;
                  return (
                    <div
                      key={idx}
                      className={`h-3 rounded-full transition-all ${
                        filled
                          ? 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
                          : 'bg-slate-800/90 border border-slate-700/50'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Clean 3-column Tabular Metrics */}
            <div className="relative grid grid-cols-3 divide-x divide-slate-800/90 border-y border-slate-800/80 py-3.5 text-center">
              <div className="px-2">
                <p className="font-mono tabular-nums text-lg font-bold text-white">
                  {totalInvited}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Amis inscrits</p>
              </div>
              <div className="px-2">
                <p className="font-mono tabular-nums text-lg font-bold text-emerald-400">
                  {totalPaid}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Abonnés validés</p>
              </div>
              <div className="px-2">
                <p className="font-mono tabular-nums text-lg font-bold text-amber-300">
                  {claimedRewards}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Mois activés</p>
              </div>
            </div>

            {/* Single Focused Invite Action */}
            <div className="relative flex items-center gap-2.5">
              <button
                type="button"
                disabled={!directMiniAppUrl}
                onClick={handleShareTelegram}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 hover:to-teal-200 transition-all inline-flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4 shrink-0" />
                Inviter sur Telegram
              </button>

              <button
                type="button"
                disabled={!directMiniAppUrl}
                onClick={() => void handleCopyInviteLink()}
                title="Copier le lien d’invitation"
                aria-label="Copier le lien d’invitation"
                className="min-h-[48px] min-w-[48px] px-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                {copiedLink ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Self-Activatable Pro Reward Card (shines when unlocked) */}
          <div
            className={`rounded-2xl border p-5 transition-colors ${
              availableRewards > 0
                ? 'border-amber-400/50 bg-gradient-to-r from-amber-500/12 via-[#111524] to-[#0A101D] shadow-lg shadow-amber-950/20'
                : 'border-slate-800/85 bg-[#0A101D]/90'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    availableRewards > 0
                      ? 'bg-amber-400/20 border-amber-400/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-500'
                  }`}
                >
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {availableRewards > 0
                      ? `${availableRewards} mois de Pass Pro disponible`
                      : 'Récompense mensuelle verrouillée'}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    {availableRewards > 0
                      ? profile?.plan === 'pro'
                        ? 'L’activation ajoute directement +30 jours à votre Pass Pro actuel.'
                        : 'Activez votre mois de Pass Pro offert au moment qui vous arrange.'
                      : 'Dès 5 filleuls abonnés payants, votre bouton d’activation apparaîtra ici.'}
                  </p>
                </div>
              </div>

              {availableRewards > 0 && (
                <button
                  type="button"
                  disabled={loadingAction}
                  onClick={() => void handleActivateMonth()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-md shadow-amber-950/40"
                >
                  {loadingAction ? 'Activation…' : 'Activer 1 mois Pro'}
                </button>
              )}
            </div>
          </div>

          {/* Invited Friends List */}
          <div className="rounded-2xl border border-slate-800/85 bg-[#0A101D]/90 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <h2 className="font-display text-base font-bold text-white">
                  Mes invités
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-400">
                {referrals.length}
              </span>
            </div>

            {referrals.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed border-t border-slate-800/80 pt-4">
                Aucun ami inscrit pour le moment. Appuyez sur « Inviter sur Telegram » ci-dessus pour envoyer votre invitation.
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/75 border-t border-slate-800/80">
                {referrals.map((ref) => (
                  <li
                    key={ref.uid}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border ${
                          ref.paid
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-900 border-slate-700/70 text-slate-400'
                        }`}
                      >
                        {getInitials(ref.displayName, ref.telegramUsername)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {ref.telegramUsername ? `@${ref.telegramUsername}` : ref.displayName}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Rejoint le {formatShortDate(ref.joinedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {ref.paid ? (
                        <span className="text-xs font-semibold text-emerald-400">
                          Abonné · Validé
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Inscrit</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
