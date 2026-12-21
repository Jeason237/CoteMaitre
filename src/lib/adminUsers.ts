import { collection, getDocs, limit, query, Timestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ADMIN_EMAIL } from './lockedPredictions';
import type { PlanTier } from '../types/sports';

export const PRO_FIRST_MONTH_PRICE_FCFA = 500;
export const PRO_MONTHLY_PRICE_FCFA = 2000;
const FIRST_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export interface AdminUserRow {
  uid: string;
  displayName: string;
  email: string;
  plan: PlanTier;
  createdAtMs: number | null;
  planUpdatedAtMs: number | null;
  subscriptionEndsAtMs: number | null;
  hasUsedIntroOffer: boolean;
  isExpired: boolean;
  isFirstMonthPromo: boolean;
  currentMonthlyRateFcfa: number;
}

export interface AdminUsersOverview {
  users: AdminUserRow[];
  totalUsers: number;
  proUsers: number;
  freeUsers: number;
  expiredProUsers: number;
  conversionRatePct: number;
  estimatedMonthlyRevenueFcfa: number;
  recurringMonthlyRevenueFcfa: number;
  firstMonthProUsers: number;
  newLast7Days: number;
  error: string | null;
}

function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: unknown }).toMillis;
    if (typeof fn === 'function') return Number(fn.call(value));
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value).getTime();
    return Number.isNaN(d) ? null : d;
  }
  return null;
}

export async function fetchAdminUsersOverview(): Promise<AdminUsersOverview> {
  try {
    const q = query(collection(db, 'users'), limit(500));
    const snap = await getDocs(q);
    const users: AdminUserRow[] = [];
    const nowMs = Date.now();
    const adminEmailLower = ADMIN_EMAIL.toLowerCase();

    snap.forEach((docSnap) => {
      const data = docSnap.data() as {
        uid?: string;
        displayName?: string;
        email?: string;
        plan?: string;
        createdAt?: unknown;
        planUpdatedAt?: unknown;
        subscriptionEndsAt?: unknown;
        hasUsedIntroOffer?: boolean;
      };
      const emailTrimmed = (data.email || '').trim();
      if (emailTrimmed.toLowerCase() === adminEmailLower) {
        return;
      }
      const rawPlan: PlanTier =
        data.plan === 'pro' || data.plan === 'elite' ? data.plan : 'free';
      const createdAtMs = toMillis(data.createdAt);
      const planUpdatedAtMs = toMillis(data.planUpdatedAt);
      const subscriptionEndsAtMs = toMillis(data.subscriptionEndsAt);
      const hasUsedIntroOffer = Boolean(data.hasUsedIntroOffer);
      const isExpired =
        (rawPlan === 'pro' || rawPlan === 'elite') &&
        subscriptionEndsAtMs !== null &&
        subscriptionEndsAtMs <= nowMs;
      const plan: PlanTier = isExpired ? 'free' : rawPlan;
      const isPro = plan === 'pro' || plan === 'elite';
      const subStartMs = planUpdatedAtMs ?? createdAtMs;
      const isFirstMonthPromo =
        isPro && subStartMs !== null && nowMs - subStartMs < FIRST_MONTH_MS;
      const currentMonthlyRateFcfa = isPro
        ? isFirstMonthPromo
          ? PRO_FIRST_MONTH_PRICE_FCFA
          : PRO_MONTHLY_PRICE_FCFA
        : 0;

      users.push({
        uid: data.uid || docSnap.id,
        displayName: (data.displayName || 'Membre').trim(),
        email: emailTrimmed,
        plan,
        createdAtMs,
        planUpdatedAtMs,
        subscriptionEndsAtMs,
        hasUsedIntroOffer,
        isExpired,
        isFirstMonthPromo,
        currentMonthlyRateFcfa,
      });
    });

    users.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const totalUsers = users.length;
    const proList = users.filter((u) => u.plan === 'pro' || u.plan === 'elite');
    const proUsers = proList.length;
    const expiredProUsers = users.filter((u) => u.isExpired).length;
    const freeUsers = totalUsers - proUsers;
    const firstMonthProUsers = proList.filter((u) => u.isFirstMonthPromo).length;
    const conversionRatePct = totalUsers > 0 ? Math.round((proUsers / totalUsers) * 100) : 0;
    const estimatedMonthlyRevenueFcfa = proList.reduce(
      (sum, u) => sum + u.currentMonthlyRateFcfa,
      0,
    );
    const recurringMonthlyRevenueFcfa = proUsers * PRO_MONTHLY_PRICE_FCFA;
    const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
    const newLast7Days = users.filter(
      (u) => u.createdAtMs !== null && u.createdAtMs >= sevenDaysAgo,
    ).length;

    return {
      users,
      totalUsers,
      proUsers,
      freeUsers,
      expiredProUsers,
      conversionRatePct,
      estimatedMonthlyRevenueFcfa,
      recurringMonthlyRevenueFcfa,
      firstMonthProUsers,
      newLast7Days,
      error: null,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, 'users');
    } catch {
      // handled cleanly in returned error message
    }
    return {
      users: [],
      totalUsers: 0,
      proUsers: 0,
      freeUsers: 0,
      expiredProUsers: 0,
      conversionRatePct: 0,
      estimatedMonthlyRevenueFcfa: 0,
      recurringMonthlyRevenueFcfa: 0,
      firstMonthProUsers: 0,
      newLast7Days: 0,
      error: 'Impossible de charger les comptes utilisateurs pour le moment.',
    };
  }
}
