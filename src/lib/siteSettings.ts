import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { SiteSettings } from '../types/sports';

const COLLECTION_NAME = 'siteSettings';
const DOC_ID = 'public';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  facebookUrl: '',
  instagramUrl: '',
  xUrl: '',
  youtubeUrl: '',
  telegramUrl: '',
  whatsappUrl: '',
  contactEmail: '',
};

export function normalizeOptionalHttpsUrl(raw: string): { value: string; valid: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', valid: true };
  if (trimmed.length > 260) return { value: trimmed, valid: false };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || /\s/.test(trimmed)) {
      return { value: trimmed, valid: false };
    }
    return { value: trimmed, valid: true };
  } catch {
    return { value: trimmed, valid: false };
  }
}

export function normalizeOptionalEmail(raw: string): { value: string; valid: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', valid: true };
  if (trimmed.length > 160) return { value: trimmed, valid: false };
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  return { value: trimmed, valid: ok };
}

export async function fetchPublicSiteSettings(): Promise<SiteSettings> {
  try {
    const snap = await getDoc(doc(db, COLLECTION_NAME, DOC_ID));
    if (!snap.exists()) return DEFAULT_SITE_SETTINGS;
    const data = snap.data() as Record<string, unknown>;
    const str = (key: keyof SiteSettings) =>
      typeof data[key] === 'string' ? (data[key] as string).trim() : '';
    return {
      facebookUrl: str('facebookUrl'),
      instagramUrl: str('instagramUrl'),
      xUrl: str('xUrl'),
      youtubeUrl: str('youtubeUrl'),
      telegramUrl: str('telegramUrl'),
      whatsappUrl: str('whatsappUrl'),
      contactEmail: str('contactEmail'),
    };
  } catch {
    // Public visitors fall back silently if settings document does not yet exist or is unreachable
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function savePublicSiteSettings(settings: SiteSettings): Promise<SiteSettings> {
  const cleaned: SiteSettings = {
    facebookUrl: settings.facebookUrl.trim(),
    instagramUrl: settings.instagramUrl.trim(),
    xUrl: settings.xUrl.trim(),
    youtubeUrl: settings.youtubeUrl.trim(),
    telegramUrl: settings.telegramUrl.trim(),
    whatsappUrl: settings.whatsappUrl.trim(),
    contactEmail: settings.contactEmail.trim(),
  };

  try {
    await setDoc(doc(db, COLLECTION_NAME, DOC_ID), {
      ...cleaned,
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COLLECTION_NAME}/${DOC_ID}`);
    throw err;
  }
}
