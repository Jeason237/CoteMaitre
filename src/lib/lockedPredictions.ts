import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AiModelId,
  AutomatedPrediction,
  ConfidenceLevel,
  LeagueKey,
  PickCategory,
} from '../types/sports';

const COLLECTION_NAME = 'lockedPredictions';
export const ADMIN_EMAIL = 'oppeningblague@gmail.com';

const ALLOWED_LEAGUES = new Set<LeagueKey>([
  'ligue1',
  'premier_league',
  'ucl',
  'laliga',
  'serie_a',
  'bundesliga',
]);

const ALLOWED_PICK_CATEGORIES = new Set<PickCategory>([
  'home_win',
  'away_win',
  'draw',
  'home_or_draw',
  'away_or_draw',
  'btts',
  'over_2_5',
  'over_1_5',
  'under_2_5',
  'under_3_5',
  'home_or_draw_over_1_5',
  'away_or_draw_over_1_5',
  'home_over_1_5',
  'away_over_1_5',
]);

const ALLOWED_CONFIDENCE = new Set<ConfidenceLevel>(['standard', 'elevee', 'maximale']);
const ALLOWED_AI_MODELS = new Set<AiModelId>([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

export interface LockedPredictionDoc {
  id: string;
  leagueKey: LeagueKey;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeCode: string;
  awayCode: string;
  kickoffLabel: string;
  kickoffAt: string;
  kickoffAtMs: number;
  predictionType: string;
  pick: string;
  pickCategory: PickCategory;
  winProbability: number;
  engineScore?: number;
  geminiScore?: number | null;
  aiModel?: AiModelId | null;
  confidence: ConfidenceLevel;
  tier: 'free' | 'pro';
  rationale: string;
  keyFactors: string[];
}

export function isH2HFactor(text: string): boolean {
  return /confrontation|face-à-face|dernières rencontres|derniers duels|sur leurs \d+ derniers/i.test(
    text,
  );
}

function isValidFirestoreId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function clampStr(raw: string | undefined, maxLen: number, fallback: string): string {
  const cleaned = (raw ?? '').trim();
  const value = cleaned.length > 0 ? cleaned : fallback;
  return value.slice(0, maxLen);
}

export function buildLockedPayload(pred: AutomatedPrediction): LockedPredictionDoc | null {
  if (!pred.kickoffAt || !isValidFirestoreId(pred.id)) return null;
  const kickoffAtMs = new Date(pred.kickoffAt).getTime();
  if (Number.isNaN(kickoffAtMs) || kickoffAtMs <= Date.now()) return null;

  const leagueKey = ALLOWED_LEAGUES.has(pred.leagueKey) ? pred.leagueKey : null;
  if (!leagueKey) return null;

  const pickCategory: PickCategory =
    pred.pickCategory && ALLOWED_PICK_CATEGORIES.has(pred.pickCategory)
      ? pred.pickCategory
      : 'home_or_draw';
  const confidence: ConfidenceLevel = ALLOWED_CONFIDENCE.has(pred.confidence)
    ? pred.confidence
    : 'standard';

  const factors = (Array.isArray(pred.keyFactors) ? pred.keyFactors : [])
    .map((f) => (typeof f === 'string' ? f.trim().slice(0, 400) : ''))
    .filter((f) => f.length > 0)
    .slice(0, 3);
  if (factors.length === 0) return null;

  const winProbability = Math.round(
    Math.min(99, Math.max(1, Number(pred.winProbability) || 60)),
  );
  const engineScore = Math.round(
    Math.min(99, Math.max(1, Number(pred.engineScore ?? winProbability) || winProbability)),
  );
  const geminiScore =
    pred.geminiScore !== undefined && pred.geminiScore !== null
      ? Math.round(Math.min(99, Math.max(1, Number(pred.geminiScore))))
      : null;
  const aiModel =
    pred.aiModel && ALLOWED_AI_MODELS.has(pred.aiModel) ? pred.aiModel : null;

  return {
    id: pred.id,
    leagueKey,
    league: clampStr(pred.league, 80, 'Football'),
    homeTeam: clampStr(pred.homeTeam, 80, 'Équipe domicile'),
    awayTeam: clampStr(pred.awayTeam, 80, 'Équipe extérieur'),
    homeCode: clampStr(pred.homeCode, 10, 'DOM'),
    awayCode: clampStr(pred.awayCode, 10, 'EXT'),
    kickoffLabel: clampStr(pred.kickoffLabel, 80, 'À venir'),
    kickoffAt: pred.kickoffAt.slice(0, 40),
    kickoffAtMs,
    predictionType: clampStr(pred.predictionType, 80, 'Résultat du match'),
    pick: clampStr(pred.pick, 120, 'Match serré'),
    pickCategory,
    winProbability,
    engineScore,
    geminiScore,
    aiModel,
    confidence,
    tier: pred.tier === 'free' ? 'free' : 'pro',
    rationale: clampStr(pred.rationale, 750, 'Analyse enregistrée avant le coup d’envoi.'),
    keyFactors: factors,
  };
}

export interface LockedFetchResult {
  byId: Map<string, LockedPredictionDoc>;
  expiredDocs: LockedPredictionDoc[];
}

export async function fetchLockedPredictions(canReadAll: boolean): Promise<LockedFetchResult> {
  const byId = new Map<string, LockedPredictionDoc>();
  const expiredDocs: LockedPredictionDoc[] = [];

  try {
    const colRef = collection(db, COLLECTION_NAME);
    const q = canReadAll
      ? query(colRef, limit(80))
      : query(colRef, where('tier', '==', 'free'), limit(10));

    const snap = await getDocs(q);
    const nowMs = Date.now();
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<LockedPredictionDoc>;
      if (!data.id || !data.kickoffAtMs || !data.rationale || !data.pick) return;
      if (data.kickoffAtMs <= nowMs) {
        // Defer deletion until we verify against live schedule (protects postponed matches)
        expiredDocs.push(data as LockedPredictionDoc);
        byId.set(docSnap.id, data as LockedPredictionDoc);
        return;
      }
      byId.set(docSnap.id, data as LockedPredictionDoc);
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
    } catch {
      // non-fatal: keep live API feed usable
    }
  }

  return { byId, expiredDocs };
}

export function mergeWithLockedPredictions(
  liveItems: AutomatedPrediction[],
  lockedById: Map<string, LockedPredictionDoc>,
): AutomatedPrediction[] {
  if (lockedById.size === 0) return liveItems;

  return liveItems.map((item) => {
    const locked = lockedById.get(item.id);
    if (!locked) return item;

    // Point 4: Never lose a real head-to-head bullet fetched by the server
    const liveH2H = item.keyFactors.find((f) => isH2HFactor(f));
    const lockedFactors = Array.isArray(locked.keyFactors) ? locked.keyFactors : item.keyFactors;
    const mergedFactors =
      liveH2H && !lockedFactors.some((f) => isH2HFactor(f))
        ? [...lockedFactors.slice(0, 2), liveH2H]
        : lockedFactors;

    return {
      ...item,
      predictionType: locked.predictionType,
      pick: locked.pick,
      pickCategory: locked.pickCategory,
      winProbability: locked.winProbability,
      engineScore:
        locked.engineScore !== undefined ? locked.engineScore : item.engineScore,
      geminiScore:
        locked.geminiScore !== undefined ? locked.geminiScore : item.geminiScore,
      aiModel: locked.aiModel !== undefined ? locked.aiModel : item.aiModel,
      confidence: locked.confidence,
      rationale: locked.rationale,
      keyFactors: mergedFactors,
    };
  });
}

export interface AdminSyncSummary {
  created: number;
  updatedMeta: number;
  deleted: number;
}

let lockedSyncChain: Promise<unknown> = Promise.resolve();

async function runSyncAdminLockedPredictions(
  liveItems: AutomatedPrediction[],
  existingMap: Map<string, LockedPredictionDoc>,
): Promise<{ nextMap: Map<string, LockedPredictionDoc>; summary: AdminSyncSummary }> {
  const nextMap = new Map(existingMap);
  const summary: AdminSyncSummary = { created: 0, updatedMeta: 0, deleted: 0 };
  const liveById = new Map(liveItems.map((p) => [p.id, p]));
  const nowMs = Date.now();

  // 1. Create new saved match records & cleanly refresh metadata or newly enriched AI content
  for (const item of liveItems) {
    if (item.dataSource !== 'live') continue;
    const payload = buildLockedPayload(item);
    if (!payload) continue;

    let existing = nextMap.get(item.id);
    const ref = doc(db, COLLECTION_NAME, payload.id);

    if (!existing) {
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const remote = snap.data() as LockedPredictionDoc;
          if (remote?.id && remote?.kickoffAtMs) {
            existing = remote;
            nextMap.set(payload.id, remote);
          }
        }
      } catch {
        // non-fatal check error
      }
    }

    if (!existing) {
      try {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        nextMap.set(payload.id, payload);
        summary.created += 1;
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code)
            : '';
        if (code !== 'permission-denied' && code !== 'already-exists') {
          try {
            handleFirestoreError(error, OperationType.CREATE, `${COLLECTION_NAME}/${payload.id}`);
          } catch {
            // non-fatal background sync error
          }
        }
      }
      continue;
    }

    const tierChanged = existing.tier !== payload.tier;
    const scheduleChanged =
      existing.kickoffAt !== payload.kickoffAt ||
      Math.abs(existing.kickoffAtMs - payload.kickoffAtMs) > 60_000;
    const gainedAiEnrichment =
      (existing.geminiScore === null || existing.geminiScore === undefined) &&
      payload.geminiScore !== null &&
      payload.geminiScore !== undefined;
    const sameDecisionImprovedText =
      existing.pickCategory === payload.pickCategory &&
      (existing.predictionType !== payload.predictionType ||
        existing.pick !== payload.pick ||
        (payload.rationale.length > existing.rationale.length + 20 &&
          payload.geminiScore !== null));

    if (tierChanged || scheduleChanged || gainedAiEnrichment || sameDecisionImprovedText) {
      const patch: Partial<LockedPredictionDoc> = {};
      if (tierChanged) patch.tier = payload.tier;
      if (scheduleChanged) {
        patch.kickoffLabel = payload.kickoffLabel;
        patch.kickoffAt = payload.kickoffAt;
        patch.kickoffAtMs = payload.kickoffAtMs;
      }
      if (gainedAiEnrichment) {
        patch.predictionType = payload.predictionType;
        patch.pick = payload.pick;
        patch.pickCategory = payload.pickCategory;
        patch.winProbability = payload.winProbability;
        patch.engineScore = payload.engineScore;
        patch.geminiScore = payload.geminiScore;
        patch.aiModel = payload.aiModel;
        patch.confidence = payload.confidence;
        patch.rationale = payload.rationale;
        patch.keyFactors = payload.keyFactors;
      } else if (sameDecisionImprovedText) {
        patch.predictionType = payload.predictionType;
        patch.pick = payload.pick;
        if (payload.rationale.length > existing.rationale.length + 20) {
          patch.rationale = payload.rationale;
        }
      }

      try {
        await updateDoc(ref, patch);
        nextMap.set(payload.id, { ...existing, ...patch });
        summary.updatedMeta += 1;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, `${COLLECTION_NAME}/${payload.id}`);
        } catch {
          // non-fatal background sync error
        }
      }
    }
  }

  // 2. Remove truly expired matches from the active upcoming list (never delete postponed matches)
  for (const [id, existing] of existingMap.entries()) {
    if (existing.kickoffAtMs > nowMs) continue;
    const liveMatch = liveById.get(id);
    if (liveMatch?.kickoffAt) {
      const liveMs = new Date(liveMatch.kickoffAt).getTime();
      if (!Number.isNaN(liveMs) && liveMs > nowMs) continue;
    }
    if (!isValidFirestoreId(id)) continue;
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
      nextMap.delete(id);
      summary.deleted += 1;
    } catch {
      // non-fatal cleanup error
    }
  }

  return { nextMap, summary };
}

export function syncAdminLockedPredictions(
  liveItems: AutomatedPrediction[],
  existingMap: Map<string, LockedPredictionDoc>,
): Promise<{ nextMap: Map<string, LockedPredictionDoc>; summary: AdminSyncSummary }> {
  const run = lockedSyncChain.then(
    () => runSyncAdminLockedPredictions(liveItems, existingMap),
    () => runSyncAdminLockedPredictions(liveItems, existingMap),
  );
  lockedSyncChain = run.catch(() => undefined);
  return run;
}

const LEGACY_CLEANUP_KEY = 'cotemaitre_legacy_locked_cleared_v1';

export async function clearLegacyLockedPredictionsOnce(): Promise<number> {
  try {
    if (window.localStorage.getItem(LEGACY_CLEANUP_KEY) === '1') {
      return 0;
    }
  } catch {
    // ignore storage read error
  }

  let deleted = 0;
  try {
    const snap = await getDocs(query(collection(db, COLLECTION_NAME), limit(100)));
    for (const docSnap of snap.docs) {
      if (!isValidFirestoreId(docSnap.id)) continue;
      try {
        await deleteDoc(doc(db, COLLECTION_NAME, docSnap.id));
        deleted += 1;
      } catch {
        // non-fatal cleanup error
      }
    }
    try {
      window.localStorage.setItem(LEGACY_CLEANUP_KEY, '1');
    } catch {
      // ignore storage write error
    }
  } catch {
    // non-fatal: keep normal app operation unaffected
  }
  return deleted;
}

