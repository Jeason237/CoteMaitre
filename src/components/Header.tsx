import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PLAN_META } from '../types/sports';

export type NavTab = 'pronostics' | 'abonnement' | 'admin' | 'parrainage';

interface HeaderProps {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onRequestSignOut: () => void;
  isAdmin?: boolean;
  inTelegramApp?: boolean;
}

export function Header({
  activeTab,
  onNavigate,
  onRequestSignOut,
  isAdmin = false,
  inTelegramApp = false,
}: HeaderProps) {
  const { authReady, isSignedIn, user, profile, signInWithGoogle, signInWithTelegram, loadingAction } =
    useAuth();
  const isPaid = isAdmin || profile?.plan === 'pro' || profile?.plan === 'elite';

  return (
    <header className="sticky top-0 z-30 bg-[#080D17]/98 border-b border-slate-800/90 shadow-lg shadow-black/25 pt-[var(--tg-safe-top)]">
      <div
        className={`max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3 md:gap-8 ${
          inTelegramApp ? 'h-14' : 'h-16'
        }`}
      >
        <button
          type="button"
          onClick={() => onNavigate('pronostics')}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 rounded"
        >
          Cote<span className="text-emerald-400">Maître</span>
        </button>

        <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0 min-h-[36px]">
          {!authReady ? (
            <div
              aria-hidden="true"
              className="h-9 w-36 sm:w-44 rounded-lg bg-slate-800/60 border border-slate-800 animate-pulse"
            />
          ) : isSignedIn ? (
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  disabled={loadingAction}
                  onClick={() => onNavigate(activeTab === 'admin' ? 'pronostics' : 'admin')}
                  className={`h-9 px-2.5 sm:px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    activeTab === 'admin'
                      ? 'bg-emerald-400/15 border-emerald-400/60 text-emerald-300'
                      : 'bg-slate-900/90 border-slate-700/80 text-slate-200 hover:border-emerald-500/60 hover:text-emerald-300'
                  }`}
                >
                  Admin
                </button>
              )}
              <span className="hidden md:inline-flex items-center gap-1 h-9 px-2 text-xs text-slate-400 max-w-[180px] truncate shrink">
                <span className="truncate">
                  {profile?.telegramUsername
                    ? `@${profile.telegramUsername}`
                    : profile?.displayName || user?.displayName || 'Membre'}
                </span>
                <span aria-hidden="true">·</span>
                <strong
                  className={`shrink-0 ${
                    isPaid ? 'font-semibold text-amber-400' : 'font-semibold text-slate-200'
                  }`}
                >
                  {isAdmin ? 'Pro inclus' : profile ? PLAN_META[profile.plan].name : 'Gratuit'}
                </strong>
              </span>
              <button
                type="button"
                disabled={loadingAction}
                onClick={() => onNavigate(activeTab === 'abonnement' ? 'pronostics' : 'abonnement')}
                className={`h-9 px-3 sm:px-3.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  activeTab === 'abonnement'
                    ? 'bg-emerald-400/15 border-emerald-400/60 text-emerald-300'
                    : isPaid
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
                    : 'text-slate-950 bg-emerald-400 hover:bg-emerald-300 border-emerald-400'
                }`}
              >
                Abonnement
              </button>
              <button
                type="button"
                disabled={loadingAction}
                onClick={onRequestSignOut}
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:text-red-300 hover:border-red-500/50 hover:bg-red-950/50 transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Déconnexion</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (inTelegramApp) {
                    void signInWithTelegram();
                  } else {
                    void signInWithGoogle();
                  }
                }}
                disabled={loadingAction}
                className="h-9 min-w-[100px] px-3.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 border border-emerald-400 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                {loadingAction ? 'Connexion…' : 'Connexion'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
