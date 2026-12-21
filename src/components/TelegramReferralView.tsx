import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Gift,
  ImageDown,
  LogIn,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import referralShareImage from '../assets/images/referral_share_card_1797856750755.jpg';
import { useAuth } from '../context/AuthContext';
import { hapticFeedback, shareTelegramInvite } from '../lib/telegram';

interface TelegramReferralViewProps {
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

export function TelegramReferralView({ onBack, onNotice }: TelegramReferralViewProps) {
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
  const [sharingImage, setSharingImage] = useState(false);

  useEffect(() => {
    if (authMethod === 'telegram') {
      void refreshReferralStatus();
    }
  }, [authMethod, refreshReferralStatus]);

  const telegramId = profile?.telegramId;
  const referralCode =
    referralStatus?.referralCode || (telegramId ? `ref_${telegramId}` : '');
  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = referralCode && origin ? `${origin}/r/${referralCode}` : '';
  const shareText =
    'Rejoins CoteMaître sur Telegram : 1 pronostic foot IA gratuit chaque jour, probabilités vérifiées sur les grands championnats et analyses complètes !';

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

  const handleCopyInvite = async () => {
    if (!shareUrl) return;
    hapticFeedback('light');
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setCopiedLink(true);
      onNotice('Message et lien de parrainage copiés.');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onNotice('Copie impossible sur cet appareil.');
    }
  };

  const handleShareTelegram = () => {
    if (!shareUrl) return;
    hapticFeedback('medium');
    shareTelegramInvite(shareUrl, shareText);
  };

  const handleShareImageAndText = async () => {
    if (!shareUrl || sharingImage) return;
    hapticFeedback('light');
    setSharingImage(true);
    try {
      const response = await fetch(referralShareImage);
      const blob = await response.blob();
      const file = new File([blob], 'cotemaitre-invitation.jpg', {
        type: blob.type || 'image/jpeg',
      });
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        await nav.share({
          title: 'CoteMaître · Pronostics Football IA',
          text: `${shareText}\n${shareUrl}`,
          files: [file],
        });
        return;
      }

      // Fallback when WebView does not allow file share sheet: download image + copy text/link
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'cotemaitre-invitation.jpg';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);

      await navigator.clipboard?.writeText(`${shareText}\n${shareUrl}`).catch(() => {});
      onNotice('Image enregistrée et texte + lien copiés.');
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        onNotice('Partage direct indisponible ici : utilisez « Inviter sur Telegram ».');
      }
    } finally {
      setSharingImage(false);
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
    <section className="max-w-2xl mx-auto space-y-6 pb-4">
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
          Retour aux matchs
        </button>

        {authMethod === 'telegram' && (
          <button
            type="button"
            disabled={loadingReferral}
            onClick={() => {
              hapticFeedback('light');
              void refreshReferralStatus();
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-800 bg-[#0A101D]/90 text-xs font-medium text-slate-300 hover:text-emerald-300 hover:border-emerald-500/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingReferral ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Parrainage Telegram
        </h1>
        <p className="text-sm text-slate-300 leading-relaxed">
          Invitez vos amis sur CoteMaître. À chaque palier de{' '}
          <strong className="text-white font-semibold">5 abonnés payants</strong>, vous gagnez{' '}
          <strong className="text-emerald-400 font-semibold">1 mois de Pass Pro gratuit</strong>{' '}
          à activer vous-même, puis le décompte redémarre à zéro.
        </p>
      </div>

      {authMethod !== 'telegram' ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0A101D]/95 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <LogIn className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Connectez votre compte Telegram
              </h2>
              <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                Votre lien personnel et le suivi de vos 5 filleuls abonnés sont liés directement à votre compte Telegram vérifié.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingAction}
            onClick={() => void signInWithTelegram()}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-colors cursor-pointer disabled:opacity-60"
          >
            {loadingAction ? 'Connexion…' : 'Activer mon espace Parrainage'}
          </button>
        </div>
      ) : (
        <>
          {/* Progress & Self-Activatable Pro Pass Card */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0A101D]/95 p-5 sm:p-6 shadow-xl shadow-black/40 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-400">
                  Palier en cours (abonnés payants)
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono tabular-nums text-3xl font-bold text-white">
                    {cycleCount}
                  </span>
                  <span className="font-mono tabular-nums text-base text-slate-400">
                    / {cycleTarget}
                  </span>
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs text-slate-400 block">Prochain mois Pro</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-emerald-400">
                  {remainingForReward === 1
                    ? 'Plus que 1 abonné'
                    : `Plus que ${remainingForReward} abonnés`}
                </span>
              </div>
            </div>

            {/* 5-step progress segments */}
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
                    className={`h-2.5 rounded-full transition-colors ${
                      filled
                        ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
                        : 'bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 border-t border-slate-800/80 pt-3.5">
              <span>
                Amis inscrits :{' '}
                <strong className="font-mono tabular-nums text-slate-200">{totalInvited}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Abonnés payants validés :{' '}
                <strong className="font-mono tabular-nums text-emerald-400">{totalPaid}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Mois activés :{' '}
                <strong className="font-mono tabular-nums text-slate-200">{claimedRewards}</strong>
              </span>
            </div>

            {/* Claimable reward section */}
            <div
              className={`border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                availableRewards > 0 ? '' : 'opacity-90'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    availableRewards > 0
                      ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400'
                  }`}
                >
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {availableRewards > 0
                      ? `${availableRewards} mois de Pass Pro prêt à activer`
                      : 'Aucun mois Pro en attente'}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    {availableRewards > 0
                      ? profile?.plan === 'pro'
                        ? 'Votre Pass Pro est déjà actif : l’activation ajoute +30 jours à votre date de fin.'
                        : 'Cliquez ci-dessous quand vous voulez démarrer votre mois Pro gratuit.'
                      : 'Chaque 5e ami qui paye un abonnement débloque 1 mois Pro que vous activez vous-même.'}
                  </p>
                </div>
              </div>

              {availableRewards > 0 && (
                <button
                  type="button"
                  disabled={loadingAction}
                  onClick={() => void handleActivateMonth()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-lg shadow-amber-900/25"
                >
                  {loadingAction ? 'Activation…' : 'Activer 1 mois Pro'}
                </button>
              )}
            </div>
          </div>

          {/* Share Link Card with Image + Text */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0A101D]/95 overflow-hidden shadow-xl shadow-black/40">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950">
              <img
                src={referralShareImage}
                alt="Visuel d’invitation CoteMaître Football IA"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A101D] via-[#0A101D]/35 to-transparent" />
              <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-bold text-white leading-tight">
                    Cote<span className="text-emerald-400">Maître</span> · Mini App Telegram
                  </p>
                  <p className="text-xs text-slate-200 mt-0.5">
                    Aperçu envoyé avec votre lien (image + texte)
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-400">Message d’invitation</p>
                <p className="text-sm text-slate-200 leading-relaxed">{shareText}</p>
                {shareUrl && (
                  <p className="font-mono text-xs text-emerald-400 break-all pt-1">{shareUrl}</p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!shareUrl}
                  onClick={handleShareTelegram}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  Inviter sur Telegram
                </button>

                <button
                  type="button"
                  disabled={!shareUrl}
                  onClick={() => void handleCopyInvite()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-100 bg-slate-900 hover:bg-slate-800 border border-slate-700/90 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {copiedLink ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 shrink-0" />
                  )}
                  {copiedLink ? 'Copié' : 'Copier lien + texte'}
                </button>

                <button
                  type="button"
                  disabled={!shareUrl || sharingImage}
                  onClick={() => void handleShareImageAndText()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-100 bg-slate-900 hover:bg-slate-800 border border-slate-700/90 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <ImageDown className="w-4 h-4 shrink-0" />
                  {sharingImage ? 'Préparation…' : 'Partager l’image'}
                </button>
              </div>
            </div>
          </div>

          {/* Referrals List */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0A101D]/95 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <h2 className="font-display text-base font-bold text-white">
                  Vos amis parrainés
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-400">
                {referrals.length} inscrit{referrals.length > 1 ? 's' : ''}
              </span>
            </div>

            {referrals.length === 0 ? (
              <div className="py-6 text-center space-y-2 border-t border-slate-800/80">
                <Gift className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-sm text-slate-300">
                  Aucun filleul pour l’instant.
                </p>
                <p className="text-xs text-slate-400">
                  Partagez votre invitation ci-dessus : dès qu’un ami rejoint via ce lien puis active un abonnement payant, il compte automatiquement pour votre palier de 5.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/80 border-t border-slate-800/80">
                {referrals.map((ref) => (
                  <li
                    key={ref.uid}
                    className="py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-100 truncate">
                        {ref.telegramUsername ? `@${ref.telegramUsername}` : ref.displayName}
                      </p>
                      <p className="text-xs text-slate-400">
                        Rejoint le {formatShortDate(ref.joinedAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {ref.paid ? (
                        <span className="text-xs font-semibold text-emerald-400">
                          Abonné payant · Validé
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Inscrit · En attente
                        </span>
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
