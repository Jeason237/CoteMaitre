import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AiModelId,
  CalibrationMarketBucket,
  CalibrationMarketKey,
  CalibrationModelBucket,
  CalibrationModelKey,
  CalibrationStats,
  ConfidenceLevel,
  HistoryPredictionRecordClient,
  PickCategory,
} from '../types/sports';

const COLLECTION_NAME = 'calibrationHistory';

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

function marketKeyForCategory(cat: PickCategory): CalibrationMarketKey {
  if (cat === 'home_win' || cat === 'away_win' || cat === 'draw') return 'result_1x2';
  if (cat === 'home_or_draw' || cat === 'away_or_draw') return 'double_chance';
  return 'goals';
}

function clampScore(val: unknown, fallback = 60): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(99, Math.max(1, Math.round(n)));
}

function clampGoals(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 50) return null;
  return Math.round(n);
}

function parseDocToRecord(id: string, data: Record<string, unknown>): HistoryPredictionRecordClient | null {
  const rawCat = data.pickCategory as PickCategory;
  if (!ALLOWED_PICK_CATEGORIES.has(rawCat)) return null;
  const rawConf = data.confidence as ConfidenceLevel;
  const confidence: ConfidenceLevel = ALLOWED_CONFIDENCE.has(rawConf) ? rawConf : 'standard';
  const rawModel = data.aiModel;
  const aiModel: AiModelId | null =
    typeof rawModel === 'string' && ALLOWED_AI_MODELS.has(rawModel as AiModelId)
      ? (rawModel as AiModelId)
      : null;
  const status =
    data.status === 'won' || data.status === 'lost' ? data.status : 'upcoming';

  const recordedAt =
    typeof data.recordedAtMs === 'number' && data.recordedAtMs > 0
      ? data.recordedAtMs
      : Date.now();
  const settledAt =
    typeof data.settledAtMs === 'number' && data.settledAtMs > 0
      ? data.settledAtMs
      : undefined;

  return {
    id,
    match: String(data.match || ''),
    league: String(data.league || ''),
    kickoffAt: typeof data.kickoffAt === 'string' ? data.kickoffAt : undefined,
    pick: String(data.pick || ''),
    pickCategory: rawCat,
    engineScore: clampScore(data.engineScore, clampScore(data.winProbability, 60)),
    geminiScore:
      data.geminiScore === null || data.geminiScore === undefined
        ? null
        : clampScore(data.geminiScore, 60),
    winProbability: clampScore(data.winProbability, 60),
    confidence,
    aiModel,
    status,
    homeScore: clampGoals(data.homeScore),
    awayScore: clampGoals(data.awayScore),
    recordedAt,
    settledAt,
  };
}

export async function fetchCalibrationHistory(): Promise<Map<string, HistoryPredictionRecordClient>> {
  const byId = new Map<string, HistoryPredictionRecordClient>();
  try {
    const snap = await getDocs(collection(db, COLLECTION_NAME));
    for (const d of snap.docs) {
      const parsed = parseDocToRecord(d.id, d.data() as Record<string, unknown>);
      if (parsed && parsed.match && parsed.pick) {
        byId.set(d.id, parsed);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_NAME);
  }
  return byId;
}

let calibrationSyncChain: Promise<unknown> = Promise.resolve();

async function runSyncCalibrationHistory(
  serverRecords: HistoryPredictionRecordClient[],
  existingMap: Map<string, HistoryPredictionRecordClient>,
): Promise<{
  nextMap: Map<string, HistoryPredictionRecordClient>;
  upserted: number;
  settled: number;
}> {
  const nextMap = new Map(existingMap);
  let upserted = 0;
  let settled = 0;

  for (const rec of serverRecords) {
    if (!rec?.id || !rec.match || !rec.pick || !ALLOWED_PICK_CATEGORIES.has(rec.pickCategory)) {
      continue;
    }
    const safeId = rec.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    if (!safeId) continue;

    let existing = nextMap.get(safeId);
    // Preserve already-settled Firestore entries forever
    if (existing && (existing.status === 'won' || existing.status === 'lost')) {
      continue;
    }

    const ref = doc(db, COLLECTION_NAME, safeId);

    // Confirm remote existence before calling setDoc so we never overwrite an existing doc's immutable createdAt
    if (!existing) {
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const parsed = parseDocToRecord(snap.id, snap.data() as Record<string, unknown>);
          if (parsed) {
            existing = parsed;
            nextMap.set(safeId, parsed);
            if (parsed.status === 'won' || parsed.status === 'lost') {
              continue;
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `${COLLECTION_NAME}/${safeId}`);
      }
    }

    const kickoffAt =
      typeof rec.kickoffAt === 'string' && rec.kickoffAt.length >= 10 && rec.kickoffAt.length <= 40
        ? rec.kickoffAt
        : null;
    const aiModel: AiModelId | null =
      rec.aiModel && ALLOWED_AI_MODELS.has(rec.aiModel) ? rec.aiModel : null;
    const homeScore = clampGoals(rec.homeScore);
    const awayScore = clampGoals(rec.awayScore);
    const recordedAtMs =
      existing?.recordedAt && existing.recordedAt > 0
        ? existing.recordedAt
        : rec.recordedAt > 0
        ? rec.recordedAt
        : Date.now();
    const settledAtMs =
      rec.status === 'won' || rec.status === 'lost'
        ? rec.settledAt && rec.settledAt > 0
          ? rec.settledAt
          : Date.now()
        : null;

    const payload = {
      id: safeId,
      match: rec.match.slice(0, 160),
      league: rec.league.slice(0, 80),
      kickoffAt,
      pick: rec.pick.slice(0, 120),
      pickCategory: rec.pickCategory,
      engineScore: clampScore(rec.engineScore, clampScore(rec.winProbability, 60)),
      geminiScore:
        rec.geminiScore === null || rec.geminiScore === undefined
          ? null
          : clampScore(rec.geminiScore, 60),
      winProbability: clampScore(rec.winProbability, 60),
      confidence: ALLOWED_CONFIDENCE.has(rec.confidence) ? rec.confidence : 'standard',
      aiModel,
      status: rec.status === 'won' || rec.status === 'lost' ? rec.status : 'upcoming',
      homeScore,
      awayScore,
      recordedAtMs,
      settledAtMs,
    };

    try {
      if (!existing) {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        nextMap.set(safeId, {
          ...rec,
          id: safeId,
          kickoffAt: kickoffAt ?? undefined,
          recordedAt: recordedAtMs,
          settledAt: settledAtMs ?? undefined,
        });
        upserted += 1;
        if (payload.status !== 'upcoming') settled += 1;
      } else {
        const changed =
          existing.status !== payload.status ||
          existing.pick !== payload.pick ||
          existing.winProbability !== payload.winProbability ||
          existing.aiModel !== payload.aiModel ||
          existing.homeScore !== payload.homeScore ||
          existing.awayScore !== payload.awayScore;
        if (changed) {
          await updateDoc(ref, {
            ...payload,
            updatedAt: serverTimestamp(),
          });
          nextMap.set(safeId, {
            ...rec,
            id: safeId,
            kickoffAt: kickoffAt ?? undefined,
            recordedAt: recordedAtMs,
            settledAt: settledAtMs ?? undefined,
          });
          upserted += 1;
          if (existing.status === 'upcoming' && payload.status !== 'upcoming') settled += 1;
        }
      }
    } catch (err) {
      handleFirestoreError(
        err,
        existing ? OperationType.UPDATE : OperationType.CREATE,
        `${COLLECTION_NAME}/${safeId}`,
      );
    }
  }

  return { nextMap, upserted, settled };
}

export function syncCalibrationHistory(
  serverRecords: HistoryPredictionRecordClient[],
  existingMap: Map<string, HistoryPredictionRecordClient>,
): Promise<{
  nextMap: Map<string, HistoryPredictionRecordClient>;
  upserted: number;
  settled: number;
}> {
  const run = calibrationSyncChain.then(
    () => runSyncCalibrationHistory(serverRecords, existingMap),
    () => runSyncCalibrationHistory(serverRecords, existingMap),
  );
  calibrationSyncChain = run.catch(() => undefined);
  return run;
}

export function mergeCalibrationRecords(
  firestoreMap: Map<string, HistoryPredictionRecordClient>,
  serverRecords: HistoryPredictionRecordClient[],
): HistoryPredictionRecordClient[] {
  const merged = new Map<string, HistoryPredictionRecordClient>(firestoreMap);
  for (const rec of serverRecords) {
    const existing = merged.get(rec.id);
    if (!existing) {
      merged.set(rec.id, rec);
      continue;
    }
    if (existing.status === 'upcoming' && rec.status !== 'upcoming') {
      merged.set(rec.id, rec);
      continue;
    }
    if (existing.status === 'upcoming' && rec.status === 'upcoming') {
      merged.set(rec.id, {
        ...existing,
        ...rec,
        recordedAt: Math.min(existing.recordedAt, rec.recordedAt),
      });
    }
  }
  return Array.from(merged.values());
}

export function computeCalibrationStatsFromRecords(
  records: HistoryPredictionRecordClient[],
): CalibrationStats {
  let trackedPendingCount = 0;
  let wonCount = 0;
  let lostCount = 0;
  const intervalBuckets = {
    maximale: { evaluated: 0, won: 0 },
    elevee: { evaluated: 0, won: 0 },
    standard: { evaluated: 0, won: 0 },
  };
  const marketBuckets: Record<CalibrationMarketKey, { label: string; evaluated: number; won: number }> = {
    result_1x2: { label: 'Victoire sèche (1X2)', evaluated: 0, won: 0 },
    double_chance: { label: 'Double chance', evaluated: 0, won: 0 },
    goals: { label: 'Buts & combinés', evaluated: 0, won: 0 },
  };
  const modelBuckets: Record<CalibrationModelKey, { label: string; evaluated: number; won: number }> = {
    'gemini-helium': { label: 'Gemini Helium', evaluated: 0, won: 0 },
    'gemini-4-hydrogen': { label: 'Gemini 4 Hydrogen', evaluated: 0, won: 0 },
    'gemini-3.5-flash-lite': { label: 'Gemini 3.5 Flash-Lite', evaluated: 0, won: 0 },
    statistical: { label: 'Moteur seul', evaluated: 0, won: 0 },
  };
  const settled: HistoryPredictionRecordClient[] = [];

  for (const rec of records) {
    if (rec.status === 'upcoming') {
      trackedPendingCount += 1;
      continue;
    }
    if (rec.status === 'won' || rec.status === 'lost') {
      const won = rec.status === 'won';
      if (won) wonCount += 1;
      else lostCount += 1;

      intervalBuckets[rec.confidence].evaluated += 1;
      if (won) intervalBuckets[rec.confidence].won += 1;

      const mKey = marketKeyForCategory(rec.pickCategory);
      marketBuckets[mKey].evaluated += 1;
      if (won) marketBuckets[mKey].won += 1;

      const aiKey: CalibrationModelKey = rec.aiModel ?? 'statistical';
      modelBuckets[aiKey].evaluated += 1;
      if (won) modelBuckets[aiKey].won += 1;

      settled.push(rec);
    }
  }

  const pct = (w: number, t: number) => (t > 0 ? Math.round((w / t) * 100) : null);
  const evaluatedCount = wonCount + lostCount;

  settled.sort((a, b) => (b.settledAt ?? b.recordedAt) - (a.settledAt ?? a.recordedAt));

  const byMarket: CalibrationMarketBucket[] = (Object.keys(marketBuckets) as CalibrationMarketKey[]).map(
    (key) => ({
      key,
      label: marketBuckets[key].label,
      evaluated: marketBuckets[key].evaluated,
      won: marketBuckets[key].won,
      winRatePct: pct(marketBuckets[key].won, marketBuckets[key].evaluated),
    }),
  );

  const byModel: CalibrationModelBucket[] = (Object.keys(modelBuckets) as CalibrationModelKey[]).map(
    (key) => ({
      key,
      label: modelBuckets[key].label,
      evaluated: modelBuckets[key].evaluated,
      won: modelBuckets[key].won,
      winRatePct: pct(modelBuckets[key].won, modelBuckets[key].evaluated),
    }),
  );

  return {
    trackedPendingCount,
    evaluatedCount,
    wonCount,
    lostCount,
    winRatePct: pct(wonCount, evaluatedCount),
    byInterval: {
      maximale: {
        evaluated: intervalBuckets.maximale.evaluated,
        won: intervalBuckets.maximale.won,
        winRatePct: pct(intervalBuckets.maximale.won, intervalBuckets.maximale.evaluated),
      },
      elevee: {
        evaluated: intervalBuckets.elevee.evaluated,
        won: intervalBuckets.elevee.won,
        winRatePct: pct(intervalBuckets.elevee.won, intervalBuckets.elevee.evaluated),
      },
      standard: {
        evaluated: intervalBuckets.standard.evaluated,
        won: intervalBuckets.standard.won,
        winRatePct: pct(intervalBuckets.standard.won, intervalBuckets.standard.evaluated),
      },
    },
    byMarket,
    byModel,
    recentResults: settled.slice(0, 12).map((r) => ({
      id: r.id,
      match: r.match,
      league: r.league,
      pick: r.pick,
      scoreLabel:
        r.homeScore !== null && r.awayScore !== null ? `${r.homeScore} – ${r.awayScore}` : '—',
      winProbability: r.winProbability,
      confidence: r.confidence,
      status: r.status as 'won' | 'lost',
    })),
  };
}
