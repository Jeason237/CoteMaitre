export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramBackButton {
  isVisible: boolean;
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface TelegramHapticFeedback {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  selectionChanged: () => void;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  platform?: string;
  version?: string;
  isExpanded?: boolean;
  isFullscreen?: boolean;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHapticFeedback;
  isVersionAtLeast?: (version: string) => boolean;
  ready: () => void;
  expand: () => void;
  close: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openTelegramLink?: (url: string) => void;
  onEvent?: (eventType: string, cb: () => void) => void;
  offEvent?: (eventType: string, cb: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export interface TelegramLaunchUser {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
}

function getWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function isTelegramMiniApp(): boolean {
  if (typeof window === 'undefined') return false;
  const tg = getWebApp();
  if (!tg) return false;
  if (typeof tg.initData === 'string' && tg.initData.length > 0) return true;
  if (tg.platform && tg.platform !== 'unknown') return true;
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return (
    hash.includes('tgWebAppData') ||
    hash.includes('tgWebAppPlatform') ||
    search.includes('tgWebAppPlatform')
  );
}

export function isTelegramMobileWebView(): boolean {
  const tg = getWebApp();
  if (!tg || !isTelegramMiniApp()) return false;
  const p = (tg.platform || '').toLowerCase();
  if (p === 'android' || p === 'ios' || p === 'android_x') return true;
  if (p === 'tdesktop' || p === 'macos' || p === 'web' || p === 'weba' || p === 'webk') {
    return false;
  }
  return typeof window !== 'undefined' && window.innerWidth < 768;
}

export function getTelegramUser(): TelegramLaunchUser | null {
  if (!isTelegramMiniApp()) return null;
  const raw = getWebApp()?.initDataUnsafe?.user;
  if (!raw || typeof raw.id !== 'number') return null;
  const firstName = (raw.first_name || raw.username || 'Supporter').trim();
  return {
    id: raw.id,
    firstName,
    lastName: raw.last_name?.trim() || undefined,
    username: raw.username?.trim() || undefined,
  };
}

export function getTelegramInitData(): string {
  if (!isTelegramMiniApp()) return '';
  return getWebApp()?.initData || '';
}

function applyTelegramSafeAreaCss(tg: TelegramWebApp): void {
  const root = document.documentElement;
  const sysTop = Number(tg.safeAreaInset?.top ?? 0) || 0;
  const contentTop = Number(tg.contentSafeAreaInset?.top ?? 0) || 0;
  const sysBottom = Number(tg.safeAreaInset?.bottom ?? 0) || 0;
  const contentBottom = Number(tg.contentSafeAreaInset?.bottom ?? 0) || 0;
  const totalTop = Math.max(0, Math.round(sysTop + contentTop));
  const totalBottom = Math.max(0, Math.round(sysBottom + contentBottom));

  root.classList.toggle('tg-fullscreen', Boolean(tg.isFullscreen));

  if (totalTop > 0) {
    root.style.setProperty('--tg-safe-top', `${totalTop}px`);
  } else if (tg.isFullscreen && isTelegramMobileWebView()) {
    // Fallback while WebView finishes reporting Bot API 8.0 contentSafeAreaInset
    root.style.setProperty('--tg-safe-top', 'max(env(safe-area-inset-top, 0px), 52px)');
  } else {
    root.style.setProperty('--tg-safe-top', 'env(safe-area-inset-top, 0px)');
  }

  root.style.setProperty(
    '--tg-safe-bottom',
    totalBottom > 0 ? `${totalBottom}px` : 'env(safe-area-inset-bottom, 0px)',
  );
}

function tryEnterTelegramFullscreen(tg: TelegramWebApp): void {
  if (!isTelegramMobileWebView()) return;
  const supportsApi8 = tg.isVersionAtLeast ? tg.isVersionAtLeast('8.0') : true;
  if (!supportsApi8 || typeof tg.requestFullscreen !== 'function') return;
  if (tg.isFullscreen) return;
  try {
    tg.requestFullscreen();
  } catch {
    // Ignore on unsupported clients; expand() fallback remains active
  }
}

export function initTelegramMiniApp(): () => void {
  if (!isTelegramMiniApp()) return () => {};
  const tg = getWebApp();
  if (!tg) return () => {};

  document.documentElement.classList.add('tg-miniapp');

  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#080D17');
    tg.setBackgroundColor?.('#050810');
    tg.setBottomBarColor?.('#050810');
    tg.disableVerticalSwipes?.();
    tryEnterTelegramFullscreen(tg);
  } catch {
    // older Telegram client versions may omit newer WebApp methods
  }

  const syncLayout = () => applyTelegramSafeAreaCss(tg);
  syncLayout();

  // Retry once after initial sheet animation so mobile clients apply expand + fullscreen reliably
  const retryTimer = window.setTimeout(() => {
    try {
      if (!tg.isExpanded) tg.expand();
      tg.disableVerticalSwipes?.();
      tryEnterTelegramFullscreen(tg);
    } catch {
      // ignore
    }
    syncLayout();
  }, 150);

  tg.onEvent?.('viewportChanged', syncLayout);
  tg.onEvent?.('safeAreaChanged', syncLayout);
  tg.onEvent?.('contentSafeAreaChanged', syncLayout);
  tg.onEvent?.('fullscreenChanged', syncLayout);
  tg.onEvent?.('fullscreenFailed', syncLayout);

  return () => {
    window.clearTimeout(retryTimer);
    tg.offEvent?.('viewportChanged', syncLayout);
    tg.offEvent?.('safeAreaChanged', syncLayout);
    tg.offEvent?.('contentSafeAreaChanged', syncLayout);
    tg.offEvent?.('fullscreenChanged', syncLayout);
    tg.offEvent?.('fullscreenFailed', syncLayout);
  };
}

export function syncTelegramBackButton(visible: boolean, onBack: () => void): () => void {
  if (!isTelegramMiniApp()) return () => {};
  const backButton = getWebApp()?.BackButton;
  if (!backButton) return () => {};

  try {
    if (visible) {
      backButton.show();
      backButton.onClick(onBack);
    } else {
      backButton.hide();
    }
  } catch {
    // ignore unsupported BackButton calls
  }

  return () => {
    try {
      backButton.offClick(onBack);
      if (!visible) {
        backButton.hide();
      }
    } catch {
      // ignore cleanup errors
    }
  };
}

export function hapticFeedback(kind: 'light' | 'medium' | 'selection' = 'light'): void {
  if (!isTelegramMiniApp()) return;
  const haptics = getWebApp()?.HapticFeedback;
  if (!haptics) return;
  try {
    if (kind === 'selection') {
      haptics.selectionChanged();
    } else {
      haptics.impactOccurred(kind);
    }
  } catch {
    // ignore unsupported haptics
  }
}

export function openExternalSafeUrl(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) return;
  const tg = getWebApp();
  if (isTelegramMiniApp() && tg) {
    try {
      if (/^https:\/\/(t\.me|telegram\.me)\//i.test(trimmed) && tg.openTelegramLink) {
        tg.openTelegramLink(trimmed);
        return;
      }
      if (tg.openLink) {
        tg.openLink(trimmed);
        return;
      }
    } catch {
      // fall through to browser navigation
    }
  }
  window.open(trimmed, '_blank', 'noopener,noreferrer');
}

export function getTelegramStartParam(): string | null {
  const tg = getWebApp();
  const fromSdk = tg?.initDataUnsafe?.start_param?.trim() || '';
  if (/^ref_[1-9][0-9]{1,19}$/.test(fromSdk)) {
    return fromSdk;
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const candidate = (
      params.get('tgWebAppStartParam') ||
      params.get('startapp') ||
      params.get('ref') ||
      ''
    ).trim();
    if (/^ref_[1-9][0-9]{1,19}$/.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function getTelegramTargetTab(): 'parrainage' | 'abonnement' | null {
  const tg = getWebApp();
  const fromSdk = tg?.initDataUnsafe?.start_param?.trim() || '';
  if (fromSdk === 'tab_parrainage') return 'parrainage';
  if (fromSdk === 'tab_abonnement') return 'abonnement';
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const candidate = (
      params.get('tgWebAppStartParam') ||
      params.get('startapp') ||
      ''
    ).trim();
    if (candidate === 'tab_parrainage') return 'parrainage';
    if (candidate === 'tab_abonnement') return 'abonnement';
  }
  return null;
}

export function shareTelegramInvite(url: string, text: string): void {
  const cleanUrl = url.trim();
  const cleanText = text.trim();
  if (!cleanUrl) return;
  const shareEndpoint = `https://t.me/share/url?url=${encodeURIComponent(cleanUrl)}&text=${encodeURIComponent(cleanText)}`;
  openExternalSafeUrl(shareEndpoint);
}

export function openCurrentAppInBrowser(): void {
  if (typeof window === 'undefined') return;
  const url = `${window.location.origin}${window.location.pathname}`;
  const tg = getWebApp();
  if (isTelegramMiniApp() && tg?.openLink) {
    try {
      tg.openLink(url);
      return;
    } catch {
      // fallback below
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
