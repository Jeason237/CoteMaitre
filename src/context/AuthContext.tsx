import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ADMIN_EMAIL } from '../lib/lockedPredictions';
import { isTelegramMiniApp, isTelegramMobileWebView } from '../lib/telegram';
import type { PlanTier, UserProfile } from '../types/sports';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  authError: string | null;
  loadingAction: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  updateUserPlan: (plan: PlanTier) => Promise<void>;
  updateBankrollSettings: (bankroll: number, unitSize: number) => Promise<void>;
  consumeAiQuota: () => Promise<boolean>;
  remainingFreeAnalyses: number;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function toTimestampMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: unknown }).toMillis;
    if (typeof fn === 'function') return Number(fn.call(value));
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

const SUBSCRIPTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

function getFirebaseAuthCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

function translateAuthError(err: unknown): string | null {
  const code = getFirebaseAuthCode(err);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return isTelegramMiniApp()
      ? 'La connexion Google est limitée dans la fenêtre intégrée de Telegram. Ouvrez CoteMaître dans votre navigateur (Chrome ou Safari) pour vous connecter.'
      : 'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les fenêtres pop-up puis réessayez.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Problème de connexion réseau. Vérifiez votre accès internet puis réessayez.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Un compte existe déjà avec cette adresse e-mail via une autre méthode de connexion.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Ce domaine n’est pas encore autorisé dans la configuration de connexion Firebase.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Trop de tentatives rapprochées. Patientez quelques instants avant de réessayer.';
  }
  if (code === 'auth/user-disabled') {
    return 'Ce compte a été désactivé.';
  }
  if (isTelegramMiniApp()) {
    return 'Google bloque parfois la connexion directement dans Telegram. Utilisez « Ouvrir dans le navigateur » ci-contre (Chrome ou Safari) pour vous connecter.';
  }
  return 'La connexion n’a pas pu aboutir. Veuillez réessayer dans un instant.';
}

function buildFallbackProfile(firebaseUser: User): UserProfile {
  const rawName = (firebaseUser.displayName || '').trim();
  const safeName = (rawName.length >= 1 ? rawName : 'Membre CoteMaître').slice(0, 80);
  const rawEmail = (firebaseUser.email || '').trim();
  const safeEmail = (rawEmail.length >= 3 ? rawEmail : 'utilisateur@cotemaitre.fr').slice(0, 160);
  return {
    uid: firebaseUser.uid,
    displayName: safeName,
    email: safeEmail,
    plan: 'free',
    dailyAiCount: 0,
    lastAiResetDay: getTodayIsoDate(),
    bankroll: 500,
    unitSize: 10,
    hasUsedIntroOffer: false,
    subscriptionEndsAt: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authSyncing, setAuthSyncing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState(false);

  const authSeqRef = useRef(0);
  const popupInFlightRef = useRef(false);

  const loadOrCreateProfile = useCallback(
    async (firebaseUser: User, seq: number): Promise<UserProfile | null> => {
      const userPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);

      // Ensure the ID token (and email_verified claim) is attached before Firestore access
      try {
        await firebaseUser.getIdToken();
      } catch {
        // proceed and let Firestore request report status if offline
      }

      if (authSeqRef.current !== seq || auth.currentUser?.uid !== firebaseUser.uid) {
        return null;
      }

      let snap;
      try {
        snap = await getDoc(userRef);
      } catch (err) {
        const code = getFirebaseAuthCode(err);
        if (code === 'permission-denied' || code === 'unauthenticated') {
          try {
            await firebaseUser.getIdToken(true);
            snap = await getDoc(userRef);
          } catch (retryErr) {
            if (authSeqRef.current !== seq) return null;
            handleFirestoreError(retryErr, OperationType.GET, userPath);
          }
        } else {
          if (authSeqRef.current !== seq) return null;
          handleFirestoreError(err, OperationType.GET, userPath);
        }
      }

      if (authSeqRef.current !== seq || auth.currentUser?.uid !== firebaseUser.uid) {
        return null;
      }

      if (snap && snap.exists()) {
        const data = snap.data() as UserProfile;
        let safePlan: PlanTier =
          data.plan === 'pro' || data.plan === 'elite' ? data.plan : 'free';
        const today = getTodayIsoDate();
        const hasUsedIntro = Boolean(data.hasUsedIntroOffer);
        const endsAtMs = toTimestampMillis(data.subscriptionEndsAt);
        let effectiveEndsAt: unknown = data.subscriptionEndsAt ?? null;
        const isExpired =
          (safePlan === 'pro' || safePlan === 'elite') &&
          endsAtMs !== null &&
          endsAtMs <= Date.now();

        const normalizedProfile: UserProfile = {
          ...buildFallbackProfile(firebaseUser),
          ...data,
          uid: firebaseUser.uid,
          plan: safePlan,
          hasUsedIntroOffer: hasUsedIntro,
          subscriptionEndsAt: effectiveEndsAt,
        };

        if (isExpired) {
          safePlan = 'free';
          effectiveEndsAt = null;
          normalizedProfile.plan = 'free';
          normalizedProfile.subscriptionEndsAt = null;
          try {
            await updateDoc(userRef, {
              plan: 'free',
              hasUsedIntroOffer: true,
              subscriptionEndsAt: null,
              planUpdatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            normalizedProfile.hasUsedIntroOffer = true;
          } catch (expErr) {
            console.warn('Non-fatal expired subscription downgrade skipped:', expErr);
          }
        }

        if (data.lastAiResetDay !== today) {
          try {
            await updateDoc(userRef, {
              dailyAiCount: 0,
              lastAiResetDay: today,
              updatedAt: serverTimestamp(),
            });
            normalizedProfile.dailyAiCount = 0;
            normalizedProfile.lastAiResetDay = today;
          } catch (resetErr) {
            console.warn('Non-fatal daily counter reset skipped:', resetErr);
          }
        }

        return authSeqRef.current === seq ? normalizedProfile : null;
      }

      const initialProfile = buildFallbackProfile(firebaseUser);
      try {
        await setDoc(userRef, {
          ...initialProfile,
          planUpdatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return authSeqRef.current === seq ? initialProfile : null;
      } catch (err) {
        if (authSeqRef.current !== seq) return null;
        handleFirestoreError(err, OperationType.CREATE, userPath);
      }
    },
    [],
  );

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const friendly = translateAuthError(err);
      if (friendly) setAuthError(friendly);
    });

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const seq = ++authSeqRef.current;

      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setAuthSyncing(false);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setAuthSyncing(true);
      let resolvedProfile: UserProfile | null = null;
      try {
        resolvedProfile = await loadOrCreateProfile(firebaseUser, seq);
      } catch (err) {
        if (authSeqRef.current !== seq) return;
        console.warn('Profile sync conflict after sign-in:', err);
        resolvedProfile = buildFallbackProfile(firebaseUser);
        setAuthError(
          'Connexion réussie, mais la synchronisation de votre profil a pris plus de temps que prévu.',
        );
      }

      if (authSeqRef.current !== seq || auth.currentUser?.uid !== firebaseUser.uid) {
        return;
      }

      setUser(firebaseUser);
      setProfile((prev) =>
        resolvedProfile ??
        (prev?.uid === firebaseUser.uid ? prev : buildFallbackProfile(firebaseUser)),
      );
      setAuthSyncing(false);
      setAuthReady(true);
    });
    return () => {
      authSeqRef.current += 1;
      unsubscribe();
    };
  }, [loadOrCreateProfile]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (popupInFlightRef.current) return null;
    popupInFlightRef.current = true;
    setAuthError(null);
    setLoadingAction(true);

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      if (isTelegramMobileWebView()) {
        await signInWithRedirect(auth, provider);
        return null;
      }
      try {
        const cred = await signInWithPopup(auth, provider);
        return cred.user;
      } catch (popupErr) {
        const code = getFirebaseAuthCode(popupErr);
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return null;
        }
        throw popupErr;
      }
    } catch (err) {
      const friendly = translateAuthError(err);
      if (friendly) {
        setAuthError(friendly);
      }
      return null;
    } finally {
      popupInFlightRef.current = false;
      setLoadingAction(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setLoadingAction(true);
    setAuthSyncing(false);
    authSeqRef.current += 1;
    try {
      await signOut(auth);
      setProfile(null);
      setUser(null);
    } catch (err) {
      console.error('Sign out error:', err);
      setAuthError('Impossible de vous déconnecter pour le moment. Veuillez réessayer.');
      throw err;
    } finally {
      setLoadingAction(false);
    }
  }, []);

  const updateUserPlan = useCallback(
    async (plan: PlanTier) => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      if (
        currentUser.emailVerified &&
        currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
      ) {
        return;
      }
      setLoadingAction(true);
      setAuthError(null);
      const userPath = `users/${currentUser.uid}`;
      const userRef = doc(db, 'users', currentUser.uid);
      try {
        const snap = await getDoc(userRef);
        const isActivatingPro = plan === 'pro' || plan === 'elite';
        const nextEndsAt = isActivatingPro
          ? Timestamp.fromMillis(Date.now() + SUBSCRIPTION_PERIOD_MS)
          : null;

        if (!snap.exists()) {
          const initialFree = buildFallbackProfile(currentUser);
          await setDoc(userRef, {
            ...initialFree,
            planUpdatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (isActivatingPro) {
            await updateDoc(userRef, {
              plan,
              hasUsedIntroOffer: true,
              subscriptionEndsAt: nextEndsAt,
              planUpdatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setProfile({
              ...initialFree,
              plan,
              hasUsedIntroOffer: true,
              subscriptionEndsAt: nextEndsAt,
            });
          } else {
            setProfile(initialFree);
          }
        } else {
          const existingData = snap.data() as Partial<UserProfile>;
          const nextHasUsedIntro =
            isActivatingPro || Boolean(existingData.hasUsedIntroOffer);
          await updateDoc(userRef, {
            plan,
            hasUsedIntroOffer: nextHasUsedIntro,
            subscriptionEndsAt: nextEndsAt,
            planUpdatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  plan,
                  hasUsedIntroOffer: nextHasUsedIntro,
                  subscriptionEndsAt: nextEndsAt,
                }
              : {
                  ...buildFallbackProfile(currentUser),
                  plan,
                  hasUsedIntroOffer: nextHasUsedIntro,
                  subscriptionEndsAt: nextEndsAt,
                },
          );
        }
      } catch (err) {
        setAuthError('Impossible de mettre à jour votre abonnement pour le moment.');
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      } finally {
        setLoadingAction(false);
      }
    },
    [],
  );

  const updateBankrollSettings = useCallback(
    async (bankroll: number, unitSize: number) => {
      if (!user || !profile) return;
      const safeBankroll = Math.min(10000000, Math.max(0, Math.round(bankroll * 100) / 100));
      const safeUnit = Math.min(100000, Math.max(1, Math.round(unitSize * 100) / 100));
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          bankroll: safeBankroll,
          unitSize: safeUnit,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev ? { ...prev, bankroll: safeBankroll, unitSize: safeUnit } : prev,
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    },
    [user, profile],
  );

  const consumeAiQuota = useCallback(async (): Promise<boolean> => {
    if (!user || !profile) return false;
    const today = getTodayIsoDate();
    const currentCount = profile.lastAiResetDay === today ? profile.dailyAiCount : 0;
    if (profile.plan === 'free' && currentCount >= 3) {
      return false;
    }
    const nextCount = currentCount + 1;
    const userPath = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        dailyAiCount: nextCount,
        lastAiResetDay: today,
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev ? { ...prev, dailyAiCount: nextCount, lastAiResetDay: today } : prev,
      );
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }, [user, profile]);

  const today = getTodayIsoDate();
  const isAdminAccount =
    Boolean(user?.emailVerified) && user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const usedToday = profile && profile.lastAiResetDay === today ? profile.dailyAiCount : 0;
  const remainingFreeAnalyses =
    isAdminAccount || profile?.plan === 'pro' || profile?.plan === 'elite'
      ? 999
      : Math.max(0, 3 - usedToday);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        authError,
        loadingAction: loadingAction || authSyncing,
        signInWithGoogle,
        signOutUser,
        updateUserPlan,
        updateBankrollSettings,
        consumeAiQuota,
        remainingFreeAnalyses,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
