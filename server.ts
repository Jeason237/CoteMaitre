import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export type LeagueKey =
  | 'ligue1'
  | 'premier_league'
  | 'ucl'
  | 'laliga'
  | 'serie_a'
  | 'bundesliga';

export type FormResult = 'V' | 'N' | 'D';
export type MatchStatus = 'upcoming' | 'live' | 'finished';
export type AiModelId =
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite';

const GEMINI_MODEL_CHAIN: ReadonlyArray<{ id: AiModelId; label: string }> = [
  { id: 'gemini-helium', label: 'Gemini Helium' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
];

export type PickCategory =
  | 'home_win'
  | 'away_win'
  | 'draw'
  | 'home_or_draw'
  | 'away_or_draw'
  | 'btts'
  | 'over_2_5'
  | 'over_1_5'
  | 'under_2_5'
  | 'under_3_5'
  | 'home_or_draw_over_1_5'
  | 'away_or_draw_over_1_5'
  | 'home_over_1_5'
  | 'away_over_1_5';

export interface AutomatedPrediction {
  id: string;
  sport: 'football';
  leagueKey: LeagueKey;
  league: string;
  stadium?: string;
  homeTeam: string;
  awayTeam: string;
  homeCode: string;
  awayCode: string;
  homeCrest?: string;
  awayCrest?: string;
  homeColor: string;
  awayColor: string;
  homeForm: FormResult[];
  awayForm: FormResult[];
  homeExpectedGoals: number;
  awayExpectedGoals: number;
  probHome: number;
  probDraw: number;
  probAway: number;
  kickoffLabel: string;
  kickoffAt?: string;
  predictionType: string;
  pick: string;
  pickCategory?: PickCategory;
  winProbability: number;
  engineScore?: number;
  geminiScore?: number | null;
  aiModel?: AiModelId | null;
  confidence: 'standard' | 'elevee' | 'maximale';
  tier: 'free' | 'pro';
  rationale: string;
  keyFactors: string[];
  status: 'upcoming' | 'won' | 'lost' | 'void';
  matchStatus?: MatchStatus;
  homeScore?: number | null;
  awayScore?: number | null;
  dataSource?: 'live' | 'sample';
  generatedAt: string;
}

const ALLOWED_LEAGUES: LeagueKey[] = [
  'ligue1',
  'premier_league',
  'ucl',
  'laliga',
  'serie_a',
  'bundesliga',
];

const LEAGUE_NAME_MAP: Record<LeagueKey, string> = {
  ligue1: 'Ligue 1',
  premier_league: 'Premier League',
  ucl: 'Ligue des Champions',
  laliga: 'La Liga',
  serie_a: 'Serie A',
  bundesliga: 'Bundesliga',
};

const FD_CODE_TO_LEAGUE: Record<string, LeagueKey> = {
  FL1: 'ligue1',
  PL: 'premier_league',
  CL: 'ucl',
  PD: 'laliga',
  SA: 'serie_a',
  BL1: 'bundesliga',
};

const LEAGUE_TO_FD_CODE: Record<LeagueKey, string> = {
  ligue1: 'FL1',
  premier_league: 'PL',
  ucl: 'CL',
  laliga: 'PD',
  serie_a: 'SA',
  bundesliga: 'BL1',
};

const INITIAL_SLATE: AutomatedPrediction[] = [
  {
    id: 'foot_psg_ol_01',
    sport: 'football',
    leagueKey: 'ligue1',
    league: 'Ligue 1',
    stadium: 'Parc des Princes',
    homeTeam: 'Paris Saint-Germain',
    awayTeam: 'Olympique Lyonnais',
    homeCode: 'PSG',
    awayCode: 'OL',
    homeColor: '#1D4ED8',
    awayColor: '#DC2626',
    homeForm: ['V', 'V', 'N', 'V', 'V'],
    awayForm: ['V', 'D', 'V', 'N', 'D'],
    homeExpectedGoals: 2.4,
    awayExpectedGoals: 0.9,
    probHome: 63,
    probDraw: 21,
    probAway: 16,
    kickoffLabel: "Aujourd'hui · 21:00",
    predictionType: 'Résultat du match',
    pick: 'Victoire Paris Saint-Germain',
    pickCategory: 'home_win',
    winProbability: 64,
    confidence: 'elevee',
    tier: 'free',
    rationale:
      "Paris reste très solide à domicile face à un Lyon plus friable en déplacement.",
    keyFactors: [
      'Paris s’appuie sur une belle maîtrise collective et une attaque efficace à domicile.',
      'Lyon laisse souvent des espaces défensifs lors de ses déplacements.',
      'La dynamique récente penche nettement en faveur du club parisien.',
      'Au classement, le PSG occupe le haut du tableau devant Lyon.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_ars_liv_02',
    sport: 'football',
    leagueKey: 'premier_league',
    league: 'Premier League',
    stadium: 'Emirates Stadium',
    homeTeam: 'Arsenal',
    awayTeam: 'Liverpool',
    homeCode: 'ARS',
    awayCode: 'LIV',
    homeColor: '#EF4444',
    awayColor: '#B91C1C',
    homeForm: ['V', 'N', 'V', 'V', 'V'],
    awayForm: ['V', 'V', 'V', 'N', 'V'],
    homeExpectedGoals: 1.7,
    awayExpectedGoals: 1.5,
    probHome: 41,
    probDraw: 27,
    probAway: 32,
    kickoffLabel: "Aujourd'hui · 18:30",
    predictionType: 'Les deux équipes marquent',
    pick: 'Les deux équipes marquent',
    pickCategory: 'btts',
    winProbability: 66,
    confidence: 'elevee',
    tier: 'pro',
    rationale:
      "Arsenal et Liverpool jouent tous les deux haut et se créent beaucoup d’occasions.",
    keyFactors: [
      'Arsenal impose un rythme élevé et marque régulièrement devant son public.',
      'Liverpool reste très dangereux en transition rapide à l’extérieur.',
      'Leurs dernières confrontations offrent presque toujours des buts des deux côtés.',
      'Au classement, les deux clubs luttent dans le haut de tableau.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_rma_bay_03',
    sport: 'football',
    leagueKey: 'ucl',
    league: 'Ligue des Champions',
    stadium: 'Santiago Bernabéu',
    homeTeam: 'Real Madrid',
    awayTeam: 'Bayern Munich',
    homeCode: 'RMA',
    awayCode: 'BAY',
    homeColor: '#E2E8F0',
    awayColor: '#DC2626',
    homeForm: ['V', 'V', 'V', 'N', 'V'],
    awayForm: ['V', 'D', 'V', 'V', 'N'],
    homeExpectedGoals: 2.1,
    awayExpectedGoals: 1.4,
    probHome: 48,
    probDraw: 25,
    probAway: 27,
    kickoffLabel: 'Demain · 21:00',
    predictionType: 'Double chance',
    pick: 'Real Madrid ou nul',
    pickCategory: 'home_or_draw',
    winProbability: 69,
    confidence: 'maximale',
    tier: 'pro',
    rationale:
      "Le Real Madrid perd rarement à domicile face à un Bayern parfois exposé derrière.",
    keyFactors: [
      'Le Real Madrid reste solide et efficace au Santiago Bernabéu.',
      'Le Bayern attaque fort mais concède souvent des occasions en déplacement.',
      'Les duels récents entre les deux clubs restent très disputés et rythmés.',
      'Au classement européen, les deux formations visent directement le haut de tableau.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_int_juv_04',
    sport: 'football',
    leagueKey: 'serie_a',
    league: 'Serie A',
    stadium: 'Giuseppe Meazza',
    homeTeam: 'Inter Milan',
    awayTeam: 'Juventus Turin',
    homeCode: 'INT',
    awayCode: 'JUV',
    homeColor: '#2563EB',
    awayColor: '#94A3B8',
    homeForm: ['V', 'V', 'V', 'V', 'N'],
    awayForm: ['N', 'V', 'N', 'D', 'V'],
    homeExpectedGoals: 1.9,
    awayExpectedGoals: 0.8,
    probHome: 58,
    probDraw: 26,
    probAway: 16,
    kickoffLabel: 'Dimanche · 20:45',
    predictionType: 'Résultat du match',
    pick: 'Victoire Inter Milan',
    pickCategory: 'home_win',
    winProbability: 58,
    confidence: 'elevee',
    tier: 'pro',
    rationale:
      "L’Inter maîtrise bien son jeu à domicile face à une Juventus moins régulière hors de chez elle.",
    keyFactors: [
      'L’Inter s’appuie sur un bloc défensif compact et maîtrisé à San Siro.',
      'La Juventus peine parfois à imposer son rythme en déplacement.',
      'La dynamique récente avantage clairement les Milanais.',
      'Au classement, l’Inter devance la Juventus dans la course de tête.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_fcb_atm_05',
    sport: 'football',
    leagueKey: 'laliga',
    league: 'La Liga',
    stadium: 'Estadi Olímpic',
    homeTeam: 'FC Barcelone',
    awayTeam: 'Atlético Madrid',
    homeCode: 'FCB',
    awayCode: 'ATM',
    homeColor: '#2563EB',
    awayColor: '#E11D48',
    homeForm: ['V', 'V', 'N', 'V', 'D'],
    awayForm: ['V', 'V', 'V', 'D', 'V'],
    homeExpectedGoals: 2.1,
    awayExpectedGoals: 1.3,
    probHome: 54,
    probDraw: 23,
    probAway: 23,
    kickoffLabel: 'Samedi · 21:00',
    predictionType: 'Nombre de buts',
    pick: 'Plus de 2,5 buts',
    pickCategory: 'over_2_5',
    winProbability: 65,
    confidence: 'maximale',
    tier: 'pro',
    rationale:
      "Le jeu offensif du Barça expose sa défense aux contres rapides de l’Atlético.",
    keyFactors: [
      'Barcelone attaque haut à domicile et crée de nombreux espaces.',
      'L’Atlético exploite très bien les transitions rapides en déplacement.',
      'Les deux équipes arrivent avec des attaquants en confiance.',
      'Au classement, les deux clubs se disputent les premières places.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_lev_bvb_06',
    sport: 'football',
    leagueKey: 'bundesliga',
    league: 'Bundesliga',
    stadium: 'BayArena',
    homeTeam: 'Bayer Leverkusen',
    awayTeam: 'Borussia Dortmund',
    homeCode: 'LEV',
    awayCode: 'BVB',
    homeColor: '#DC2626',
    awayColor: '#EAB308',
    homeForm: ['V', 'V', 'V', 'N', 'V'],
    awayForm: ['D', 'V', 'N', 'V', 'D'],
    homeExpectedGoals: 2.2,
    awayExpectedGoals: 1.2,
    probHome: 59,
    probDraw: 22,
    probAway: 19,
    kickoffLabel: 'Samedi · 18:30',
    predictionType: 'Résultat du match',
    pick: 'Victoire Bayer Leverkusen',
    pickCategory: 'home_win',
    winProbability: 61,
    confidence: 'maximale',
    tier: 'pro',
    rationale:
      "Leverkusen contrôle bien ses matchs à domicile face à un Dortmund irrégulier à l’extérieur.",
    keyFactors: [
      'Leverkusen impose une belle maîtrise collective à la BayArena.',
      'Dortmund commet trop d’erreurs défensives hors de ses bases.',
      'La forme récente est nettement plus régulière côté Leverkusen.',
      'Au classement, Leverkusen se place devant Dortmund.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_om_asm_07',
    sport: 'football',
    leagueKey: 'ligue1',
    league: 'Ligue 1',
    stadium: 'Orange Vélodrome',
    homeTeam: 'Olympique de Marseille',
    awayTeam: 'AS Monaco',
    homeCode: 'OM',
    awayCode: 'ASM',
    homeColor: '#38BDF8',
    awayColor: '#EF4444',
    homeForm: ['V', 'N', 'V', 'D', 'V'],
    awayForm: ['V', 'V', 'D', 'V', 'N'],
    homeExpectedGoals: 1.8,
    awayExpectedGoals: 1.5,
    probHome: 44,
    probDraw: 25,
    probAway: 31,
    kickoffLabel: 'Dimanche · 17:00',
    predictionType: 'Les deux équipes marquent',
    pick: 'Les deux équipes marquent',
    pickCategory: 'btts',
    winProbability: 60,
    confidence: 'elevee',
    tier: 'pro',
    rationale:
      "Marseille et Monaco pratiquent un jeu tourné vers l’attaque qui favorise un match ouvert.",
    keyFactors: [
      'Marseille pousse fort au Vélodrome mais concède parfois des contres.',
      'Monaco dispose d’une attaque rapide capable de punir n’importe quel adversaire.',
      'Leurs dernières confrontations offrent régulièrement des buts des deux côtés.',
      'Au classement, les deux équipes jouent les places européennes.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
  {
    id: 'foot_mci_che_08',
    sport: 'football',
    leagueKey: 'premier_league',
    league: 'Premier League',
    stadium: 'Etihad Stadium',
    homeTeam: 'Manchester City',
    awayTeam: 'Chelsea',
    homeCode: 'MCI',
    awayCode: 'CHE',
    homeColor: '#38BDF8',
    awayColor: '#1D4ED8',
    homeForm: ['V', 'N', 'V', 'V', 'D'],
    awayForm: ['V', 'V', 'N', 'V', 'V'],
    homeExpectedGoals: 2.0,
    awayExpectedGoals: 1.3,
    probHome: 51,
    probDraw: 24,
    probAway: 25,
    kickoffLabel: 'Samedi · 16:00',
    predictionType: 'Double chance',
    pick: 'Manchester City ou nul',
    pickCategory: 'home_or_draw',
    winProbability: 62,
    confidence: 'elevee',
    tier: 'pro',
    rationale:
      "Manchester City garde la main à l’Etihad mais affronte un Chelsea dangereux en attaque.",
    keyFactors: [
      'Manchester City maîtrise généralement le ballon et le tempo à domicile.',
      'Chelsea reste en confiance et trouve facilement des solutions offensives.',
      'La dynamique récente des deux équipes annonce un duel accroché.',
      'Au classement, les deux clubs figurent dans le groupe de tête.',
    ],
    status: 'upcoming',
    matchStatus: 'upcoming',
    dataSource: 'sample',
    generatedAt: new Date().toISOString(),
  },
];

function saveDailyFreeState(state: DailyFreeState) {
  try {
    fs.writeFileSync(DAILY_FREE_PATH, JSON.stringify(state));
  } catch {
    // ignore daily free write error
  }
}

let dailyFreeRecoveryPromise: Promise<void> | null = null;

async function recoverDailyFreeFromFirestore(): Promise<void> {
  const todayKey = parisDateKey(new Date());
  if (dailyFreeState && dailyFreeState.dayKey === todayKey) return;
  if (dailyFreeRecoveryPromise) return dailyFreeRecoveryPromise;

  dailyFreeRecoveryPromise = (async () => {
    try {
      const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
      if (!fs.existsSync(cfgPath)) return;
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
        apiKey?: string;
      };
      if (!cfg.projectId || !cfg.firestoreDatabaseId || !cfg.apiKey) return;

      const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents:runQuery?key=${cfg.apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'lockedPredictions' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'tier' },
                op: 'EQUAL',
                value: { stringValue: 'free' },
              },
            },
            limit: 10,
          },
        }),
      });
      if (!res.ok) return;

      const rows = (await res.json()) as Array<{
        document?: {
          name?: string;
          fields?: {
            id?: { stringValue?: string };
            kickoffAt?: { stringValue?: string };
          };
        };
      }>;

      for (const row of rows) {
        const fields = row.document?.fields;
        const docId = fields?.id?.stringValue || row.document?.name?.split('/').pop();
        const kickoffAt = fields?.kickoffAt?.stringValue;
        if (!docId || !kickoffAt) continue;
        const d = new Date(kickoffAt);
        if (Number.isNaN(d.getTime())) continue;
        if (parisDateKey(d) === todayKey) {
          dailyFreeState = {
            dayKey: todayKey,
            predictionId: docId,
            kickoffAt,
            pickedAt: new Date().toISOString(),
          };
          saveDailyFreeState(dailyFreeState);
          return;
        }
      }
    } catch {
      // non-fatal: fall back to server selection if Firestore is unreachable
    }
  })().finally(() => {
    dailyFreeRecoveryPromise = null;
  });

  return dailyFreeRecoveryPromise;
}

function getDailyFreeStatus(items: AutomatedPrediction[]): DailyFreeStatus {
  const isLive = items.some((item) => item.dataSource === 'live');
  if (!isLive) {
    return items.some((item) => item.tier === 'free') ? 'available' : 'none_today';
  }
  const todayKey = parisDateKey(new Date());
  if (!dailyFreeState || dailyFreeState.dayKey !== todayKey) return 'none_today';
  if (!dailyFreeState.predictionId) return 'none_today';
  const stillHere = items.some((item) => item.id === dailyFreeState!.predictionId);
  return stillHere ? 'available' : 'used';
}

function enforceSingleFreeMostProbable(items: AutomatedPrediction[]): AutomatedPrediction[] {
  if (items.length === 0) return [];

  const isLive = items.some((item) => item.dataSource === 'live');
  const statusRank = (m?: MatchStatus) => (m === 'upcoming' ? 0 : m === 'live' ? 1 : 2);

  // Sample fallback (when no live API key is configured)
  if (!isLive) {
    const firstUpcoming = items.find((i) => i.matchStatus === 'upcoming') ?? items[0];
    return items
      .map((item) => ({
        ...item,
        tier: (item.id === firstUpcoming.id ? 'free' : 'pro') as 'free' | 'pro',
      }))
      .sort((a, b) => {
        if (a.tier === 'free' && b.tier !== 'free') return -1;
        if (a.tier !== 'free' && b.tier === 'free') return 1;
        return b.winProbability - a.winProbability;
      });
  }

  // Strictly 1 free match per Europe/Paris calendar day, played TODAY, chosen randomly among maximale / elevee
  const todayKey = parisDateKey(new Date());
  const nowMs = Date.now();

  if (!dailyFreeState || dailyFreeState.dayKey !== todayKey) {
    const todayUpcoming = items.filter((item) => {
      if (!item.kickoffAt) return false;
      const d = new Date(item.kickoffAt);
      const t = d.getTime();
      if (Number.isNaN(t) || t <= nowMs) return false;
      return parisDateKey(d) === todayKey;
    });

    if (todayUpcoming.length === 0) {
      dailyFreeState = {
        dayKey: todayKey,
        predictionId: null,
        pickedAt: new Date().toISOString(),
      };
      saveDailyFreeState(dailyFreeState);
    } else {
      const strongCandidates = todayUpcoming.filter(
        (item) => item.confidence === 'maximale' || item.confidence === 'elevee',
      );
      const pool = strongCandidates.length > 0 ? strongCandidates : todayUpcoming;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      dailyFreeState = {
        dayKey: todayKey,
        predictionId: chosen.id,
        kickoffAt: chosen.kickoffAt,
        pickedAt: new Date().toISOString(),
      };
      saveDailyFreeState(dailyFreeState);
      void notifyDailyFreePickToTelegramUsers(chosen, todayKey);
    }
  }

  const lockedFreeId = dailyFreeState?.predictionId ?? null;
  const mapped = items.map((item) => ({
    ...item,
    tier: (lockedFreeId && item.id === lockedFreeId ? 'free' : 'pro') as 'free' | 'pro',
  }));

  mapped.sort((a, b) => {
    if (a.tier === 'free' && b.tier !== 'free') return -1;
    if (a.tier !== 'free' && b.tier === 'free') return 1;
    const rankDiff = statusRank(a.matchStatus) - statusRank(b.matchStatus);
    if (rankDiff !== 0) return rankDiff;
    return b.winProbability - a.winProbability;
  });

  return mapped;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || `foot_${Date.now()}`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function formatOrdinalFr(pos: number): string {
  return pos === 1 ? '1re' : `${pos}e`;
}

function normalizeForm(raw: unknown): FormResult[] | null {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parts = raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .map((s) => (s === 'W' || s === 'V' ? 'V' : s === 'D' || s === 'N' ? 'N' : s === 'L' ? 'D' : null))
      .filter((x): x is FormResult => x !== null)
      .slice(-5);
    if (parts.length > 0) {
      while (parts.length < 5) parts.unshift('N');
      return parts;
    }
  }
  if (Array.isArray(raw)) {
    const cleaned = raw
      .map((x) => String(x).toUpperCase().trim())
      .filter((x): x is FormResult => x === 'V' || x === 'N' || x === 'D')
      .slice(0, 5);
    if (cleaned.length > 0) {
      while (cleaned.length < 5) cleaned.push('N');
      return cleaned;
    }
  }
  return null;
}

function buildFormFromStandings(
  row: FDStandingRow | undefined,
  recentResults: FormResult[] | undefined,
  teamId: number,
): FormResult[] {
  const recent = recentResults ? [...recentResults].slice(-5) : [];
  if (recent.length >= 5) return recent;

  const needed = 5 - recent.length;
  const total = Math.max(1, (row?.won ?? 2) + (row?.draw ?? 1) + (row?.lost ?? 2));
  const vCount = Math.round(((row?.won ?? 2) / total) * 5);
  const nCount = Math.round(((row?.draw ?? 1) / total) * 5);
  const dCount = Math.max(0, 5 - vCount - nCount);

  const pool: FormResult[] = [
    ...Array<FormResult>(Math.min(5, vCount)).fill('V'),
    ...Array<FormResult>(Math.min(5, nCount)).fill('N'),
    ...Array<FormResult>(Math.min(5, dCount)).fill('D'),
  ];
  while (pool.length < 5) pool.push('N');

  // Deterministic team-specific shuffle so clubs do not share identical placeholder patterns
  const rotated: FormResult[] = [];
  for (let i = 0; i < 5; i++) {
    rotated.push(pool[(i * 2 + (teamId % 5)) % 5]);
  }

  return [...rotated.slice(0, needed), ...recent];
}

function buildTeamFormMap(finishedMatches: FDMatch[]): Map<number, FormResult[]> {
  const sorted = [...finishedMatches]
    .filter((m) => m.status === 'FINISHED' && m.score?.fullTime?.home != null && m.score?.fullTime?.away != null)
    .sort((a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime());

  const map = new Map<number, FormResult[]>();
  const seenMatches = new Set<number>();

  for (const m of sorted) {
    if (seenMatches.has(m.id)) continue;
    seenMatches.add(m.id);

    const h = m.score!.fullTime!.home!;
    const a = m.score!.fullTime!.away!;
    const hRes: FormResult = h > a ? 'V' : h === a ? 'N' : 'D';
    const aRes: FormResult = a > h ? 'V' : a === h ? 'N' : 'D';

    const hList = map.get(m.homeTeam.id) || [];
    hList.push(hRes);
    map.set(m.homeTeam.id, hList.slice(-5));

    const aList = map.get(m.awayTeam.id) || [];
    aList.push(aRes);
    map.set(m.awayTeam.id, aList.slice(-5));
  }
  return map;
}

function normalize1X2(h: number, d: number, a: number): [number, number, number] {
  const sum = h + d + a;
  if (!Number.isFinite(sum) || sum <= 0) return [45, 27, 28];
  const ph = Math.round((h / sum) * 100);
  const pd = Math.round((d / sum) * 100);
  const pa = Math.max(5, 100 - ph - pd);
  return [ph, pd, pa];
}

function evaluatePickStatus(
  category: PickCategory | undefined,
  homeScore: number | null,
  awayScore: number | null,
  matchStatus: MatchStatus,
): 'upcoming' | 'won' | 'lost' {
  if (matchStatus !== 'finished' || homeScore === null || awayScore === null || !category) {
    return 'upcoming';
  }
  const total = homeScore + awayScore;
  switch (category) {
    case 'home_win':
      return homeScore > awayScore ? 'won' : 'lost';
    case 'away_win':
      return awayScore > homeScore ? 'won' : 'lost';
    case 'draw':
      return homeScore === awayScore ? 'won' : 'lost';
    case 'home_or_draw':
      return homeScore >= awayScore ? 'won' : 'lost';
    case 'away_or_draw':
      return awayScore >= homeScore ? 'won' : 'lost';
    case 'btts':
      return homeScore > 0 && awayScore > 0 ? 'won' : 'lost';
    case 'over_2_5':
      return total >= 3 ? 'won' : 'lost';
    case 'over_1_5':
      return total >= 2 ? 'won' : 'lost';
    case 'under_2_5':
      return total <= 2 ? 'won' : 'lost';
    case 'under_3_5':
      return total <= 3 ? 'won' : 'lost';
    case 'home_or_draw_over_1_5':
      return homeScore >= awayScore && total >= 2 ? 'won' : 'lost';
    case 'away_or_draw_over_1_5':
      return awayScore >= homeScore && total >= 2 ? 'won' : 'lost';
    case 'home_over_1_5':
      return homeScore >= 2 ? 'won' : 'lost';
    case 'away_over_1_5':
      return awayScore >= 2 ? 'won' : 'lost';
    default:
      return 'upcoming';
  }
}

function parisDateKey(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
}

function formatFrenchKickoff(utcDate: string): string {
  const date = new Date(utcDate);
  if (Number.isNaN(date.getTime())) return 'Prochainement';

  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dateKey = parisDateKey(date);

  const timeStr = date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  });

  if (dateKey === parisDateKey(now)) return `Aujourd'hui · ${timeStr}`;
  if (dateKey === parisDateKey(tomorrow)) return `Demain · ${timeStr}`;

  const dayStr = date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Paris',
  });
  return `${dayStr} · ${timeStr}`;
}

interface FDMatch {
  id: number;
  utcDate: string;
  status: string;
  stage?: string | null;
  matchday?: number | null;
  venue?: string | null;
  competition: { code: string; name: string };
  homeTeam: { id: number; name: string; shortName?: string; tla?: string; crest?: string };
  awayTeam: { id: number; name: string; shortName?: string; tla?: string; crest?: string };
  score?: {
    fullTime?: { home: number | null; away: number | null };
  };
}

interface FDStandingRow {
  position: number;
  team: { id: number; name: string; shortName?: string };
  playedGames: number;
  form?: string | null;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

interface StandingsBundle {
  total: Map<number, FDStandingRow>;
  home: Map<number, FDStandingRow>;
  away: Map<number, FDStandingRow>;
}

interface FDHeadToHeadResponse {
  aggregates?: {
    numberOfMatches?: number;
    homeTeam?: { id: number; wins: number; draws: number; losses: number };
    awayTeam?: { id: number; wins: number; draws: number; losses: number };
  };
  matches?: FDMatch[];
}

const ENGINE_VERSION = 2;
const STANDING_CACHE_TTL_MS = 30 * 60 * 1000;
const SLATE_CACHE_TTL_MS = 20 * 60 * 1000;
const H2H_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GEMINI_COOLDOWN_MS = 60 * 60 * 1000;
const GEMINI_ERROR_COOLDOWN_MS = 5 * 60 * 1000;
const GEMINI_BATCH_SIZE = 3;
const GEMINI_MAX_BATCHES_PER_RUN = 5;
const GEMINI_TIMEOUT_MS = 55_000;
const HISTORY_RETENTION_MS = 21 * 24 * 60 * 60 * 1000;
const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(__dirname, '.data');
const DISK_CACHE_PATH = path.join(DATA_DIR, 'slate-cache.json');
const H2H_CACHE_PATH = path.join(DATA_DIR, 'h2h-cache.json');
const GEMINI_CACHE_PATH = path.join(DATA_DIR, 'locked-gemini-cache.json');
const HISTORY_CACHE_PATH = path.join(DATA_DIR, 'prediction-history.json');
const DAILY_FREE_PATH = path.join(DATA_DIR, 'daily-free.json');
const TELEGRAM_USERS_PATH = path.join(DATA_DIR, 'telegram-users.json');
const CRESTS_DIR = path.join(DATA_DIR, 'crests');
const LEGACY_TMP_H2H_PATH = '/tmp/cotemaitre-fd-h2h.json';
const LEGACY_TMP_GEMINI_PATH = '/tmp/cotemaitre-gemini-cache.json';

const TELEGRAM_SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TELEGRAM_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TELEGRAM_SUBSCRIPTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const TELEGRAM_REFERRAL_TARGET = 5;

let cachedTelegramBotUsername: string | null =
  process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || null;
let lastBotUsernameLookupAt = 0;

async function resolveTelegramBotUsername(): Promise<string | null> {
  if (cachedTelegramBotUsername) return cachedTelegramBotUsername;
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  if (Date.now() - lastBotUsernameLookupAt < 5 * 60 * 1000) return null;
  lastBotUsernameLookupAt = Date.now();
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; result?: { username?: string } };
    const uname = data?.result?.username?.trim().replace(/^@/, '');
    if (data?.ok && uname) {
      cachedTelegramBotUsername = uname;
      return uname;
    }
  } catch {
    // non-fatal; retry after cooldown
  }
  return null;
}

let registeredTelegramWebhookUrl: string | null = null;
let lastWebhookAttemptAt = 0;
let cachedTelegramPublicOrigin: string | null = null;

function getTelegramWebhookSecret(): string | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  return crypto
    .createHmac('sha256', botToken)
    .update('cotemaitre-tg-webhook-secret')
    .digest('hex');
}

function getPreferredPublicOrigin(req?: express.Request): string | null {
  const envOrigin = (
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    ''
  ).replace(/\/+$/, '');
  if (envOrigin.startsWith('https://')) {
    cachedTelegramPublicOrigin = envOrigin;
    return envOrigin;
  }
  if (req) {
    const host = (req.get('host') || '').trim();
    if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
      const proto =
        req.protocol === 'https' || host.includes('onrender.com') || host.includes('.run.app')
          ? 'https'
          : req.protocol;
      if (proto === 'https') {
        const resolved = `https://${host}`;
        cachedTelegramPublicOrigin = resolved;
        return resolved;
      }
    }
  }
  return cachedTelegramPublicOrigin;
}

async function sendTelegramBotMessage(
  chatId: number,
  text: string,
  buttonLabel = 'Ouvrir CoteMaître',
  startParam?: string,
): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || typeof chatId !== 'number' || !Number.isSafeInteger(chatId) || chatId <= 0) {
    return false;
  }

  const origin = cachedTelegramPublicOrigin || getPreferredPublicOrigin();
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
  };

  if (origin && origin.startsWith('https://')) {
    const webAppUrl = startParam
      ? `${origin}/?startapp=${encodeURIComponent(startParam)}`
      : `${origin}/`;
    payload.reply_markup = {
      inline_keyboard: [
        [
          {
            text: buttonLabel,
            web_app: { url: webAppUrl },
          },
        ],
      ],
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return res.ok && Boolean(data.ok);
  } catch {
    return false;
  }
}

async function ensureTelegramWebhookRegistered(origin: string): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = getTelegramWebhookSecret();
  if (!botToken || !secret || !origin.startsWith('https://')) return;

  const targetWebhook = `${origin.replace(/\/+$/, '')}/api/telegram/webhook`;
  if (registeredTelegramWebhookUrl !== targetWebhook && Date.now() - lastWebhookAttemptAt >= 60_000) {
    lastWebhookAttemptAt = Date.now();
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetWebhook,
          secret_token: secret,
          allowed_updates: ['message'],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
      if (res.ok && data.ok) {
        registeredTelegramWebhookUrl = targetWebhook;
      }
    } catch {
      // non-fatal; retried after cooldown
    }
  }

  void ensureTelegramBotProfileConfigured(origin);
}

const TELEGRAM_BOT_CONFIG_PATH = path.join(DATA_DIR, 'telegram-bot-config.json');
const TELEGRAM_BOT_CONFIG_VERSION = 1;
let telegramBotProfileSyncPromise: Promise<void> | null = null;
let telegramBotProfileFullySynced = false;
let lastBotProfileSyncAttemptAt = 0;

interface TelegramBotConfigCache {
  textSyncedVersion?: number;
  menuSyncedOrigin?: string;
  avatarSyncedHash?: string;
}

function readTelegramBotConfigCache(): TelegramBotConfigCache {
  try {
    if (!fs.existsSync(TELEGRAM_BOT_CONFIG_PATH)) return {};
    return JSON.parse(fs.readFileSync(TELEGRAM_BOT_CONFIG_PATH, 'utf8')) as TelegramBotConfigCache;
  } catch {
    return {};
  }
}

function writeTelegramBotConfigCache(cache: TelegramBotConfigCache): void {
  try {
    ensureDataDir();
    fs.writeFileSync(TELEGRAM_BOT_CONFIG_PATH, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // ignore cache write failure
  }
}

async function callTelegramBotJson(
  botToken: string,
  method: string,
  body: Record<string, unknown>,
): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return res.ok && Boolean(data.ok);
  } catch {
    return false;
  }
}

async function ensureTelegramBotProfileConfigured(origin: string): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !origin.startsWith('https://')) return;
  if (telegramBotProfileFullySynced) return;
  if (telegramBotProfileSyncPromise) return telegramBotProfileSyncPromise;
  if (Date.now() - lastBotProfileSyncAttemptAt < 60_000) return;

  const cache = readTelegramBotConfigCache();
  const avatarPath = path.resolve(
    __dirname,
    'src',
    'assets',
    'images',
    'bot_avatar_logo_1797859111882.jpg',
  );
  let avatarBytes: Buffer | null = null;
  let avatarHash = '';
  if (fs.existsSync(avatarPath)) {
    try {
      avatarBytes = fs.readFileSync(avatarPath);
      avatarHash = crypto.createHash('sha256').update(avatarBytes).digest('hex');
    } catch {
      avatarBytes = null;
    }
  }

  const needsTextSync = cache.textSyncedVersion !== TELEGRAM_BOT_CONFIG_VERSION;
  const needsMenuSync = cache.menuSyncedOrigin !== origin;
  const needsAvatarSync = Boolean(avatarBytes && avatarHash && cache.avatarSyncedHash !== avatarHash);

  if (!needsTextSync && !needsMenuSync && !needsAvatarSync) {
    telegramBotProfileFullySynced = true;
    return;
  }

  lastBotProfileSyncAttemptAt = Date.now();
  telegramBotProfileSyncPromise = (async () => {
    const nextCache: TelegramBotConfigCache = { ...cache };

    if (needsTextSync) {
      const shortDesc =
        '1 prono foot gratuit chaque jour & analyses IA sur les 6 plus grands championnats européens.';
      const fullDesc =
        '⚽ Bienvenue sur CoteMaître !\n\n' +
        'Chaque jour, profite d’1 pronostic gratuit sélectionné par notre algorithme + l’IA sur les 6 championnats européens.\n\n' +
        'Appuie sur Démarrer puis sur Ouvrir CoteMaître pour accéder aux analyses, au classement et au parrainage.';
      const commands = [
        { command: 'start', description: 'Ouvrir CoteMaître et voir le prono du jour' },
        { command: 'notif', description: 'Activer les alertes quotidiennes' },
        { command: 'stop', description: 'Couper les alertes quotidiennes' },
      ];

      const [nameOk, shortOk, descOk, cmdOk] = await Promise.all([
        callTelegramBotJson(botToken, 'setMyName', { name: 'CoteMaître' }),
        callTelegramBotJson(botToken, 'setMyShortDescription', { short_description: shortDesc }),
        callTelegramBotJson(botToken, 'setMyDescription', { description: fullDesc }),
        callTelegramBotJson(botToken, 'setMyCommands', { commands }),
      ]);
      await Promise.all([
        callTelegramBotJson(botToken, 'setMyName', { name: 'CoteMaître', language_code: 'fr' }),
        callTelegramBotJson(botToken, 'setMyShortDescription', {
          short_description: shortDesc,
          language_code: 'fr',
        }),
        callTelegramBotJson(botToken, 'setMyDescription', {
          description: fullDesc,
          language_code: 'fr',
        }),
        callTelegramBotJson(botToken, 'setMyCommands', { commands, language_code: 'fr' }),
      ]);

      if (nameOk || shortOk || descOk || cmdOk) {
        nextCache.textSyncedVersion = TELEGRAM_BOT_CONFIG_VERSION;
      }
    }

    if (needsMenuSync) {
      const menuOk = await callTelegramBotJson(botToken, 'setChatMenuButton', {
        menu_button: {
          type: 'web_app',
          text: 'Ouvrir CoteMaître',
          web_app: { url: `${origin.replace(/\/+$/, '')}/` },
        },
      });
      if (menuOk) {
        nextCache.menuSyncedOrigin = origin;
      }
    }

    if (needsAvatarSync && avatarBytes) {
      try {
        const form = new FormData();
        form.append('photo', JSON.stringify({ type: 'static', photo: 'attach://avatar' }));
        form.append(
          'avatar',
          new Blob([new Uint8Array(avatarBytes)], { type: 'image/jpeg' }),
          'cotemaitre-avatar.jpg',
        );
        const res = await fetch(`https://api.telegram.org/bot${botToken}/setMyProfilePhoto`, {
          method: 'POST',
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
        if (res.ok && data.ok) {
          nextCache.avatarSyncedHash = avatarHash;
        }
      } catch {
        // non-fatal; retried on next window if needed
      }
    }

    writeTelegramBotConfigCache(nextCache);
    if (
      nextCache.textSyncedVersion === TELEGRAM_BOT_CONFIG_VERSION &&
      nextCache.menuSyncedOrigin === origin &&
      (!avatarHash || nextCache.avatarSyncedHash === avatarHash)
    ) {
      telegramBotProfileFullySynced = true;
    }
    void resolveTelegramBotUsername();
  })().finally(() => {
    telegramBotProfileSyncPromise = null;
  });

  return telegramBotProfileSyncPromise;
}

interface TelegramUserRecord {
  uid: string;
  telegramId: number;
  telegramUsername?: string;
  displayName: string;
  email: string;
  plan: 'free' | 'pro';
  dailyAiCount: number;
  lastAiResetDay: string;
  bankroll: number;
  unitSize: number;
  authProvider: 'telegram';
  hasUsedIntroOffer: boolean;
  subscriptionEndsAt: string | null;
  referredByUid?: string | null;
  referralJoinedAt?: string | null;
  referralPaidCounted?: boolean;
  referralPaidAt?: string | null;
  referralCyclePaidCount?: number;
  totalPaidReferrals?: number;
  availableProRewards?: number;
  claimedProRewards?: number;
  notificationsEnabled?: boolean;
  lastDailyNotifiedDay?: string | null;
  createdAt: string;
  updatedAt: string;
}

const telegramUsers = new Map<string, TelegramUserRecord>();

function loadTelegramUsersFromDisk(): void {
  try {
    if (!fs.existsSync(TELEGRAM_USERS_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(TELEGRAM_USERS_PATH, 'utf8')) as {
      users?: Record<string, TelegramUserRecord>;
    };
    if (raw?.users && typeof raw.users === 'object') {
      for (const [uid, rec] of Object.entries(raw.users)) {
        if (rec && typeof rec.uid === 'string' && typeof rec.telegramId === 'number') {
          telegramUsers.set(uid, rec);
        }
      }
    }
  } catch {
    // ignore corrupt telegram users cache
  }
}

function saveTelegramUsersToDisk(): void {
  try {
    ensureDataDir();
    const obj: Record<string, TelegramUserRecord> = {};
    for (const [uid, rec] of telegramUsers.entries()) {
      obj[uid] = rec;
    }
    fs.writeFileSync(TELEGRAM_USERS_PATH, JSON.stringify({ users: obj }, null, 2), 'utf8');
  } catch {
    // ignore write error
  }
}

loadTelegramUsersFromDisk();

function normalizeTelegramUserRecord(rec: TelegramUserRecord): {
  record: TelegramUserRecord;
  changed: boolean;
  proExpiredNow: boolean;
} {
  let changed = false;
  let proExpiredNow = false;
  const next = { ...rec };
  const today = new Date().toISOString().slice(0, 10);

  if (next.lastAiResetDay !== today) {
    next.dailyAiCount = 0;
    next.lastAiResetDay = today;
    next.updatedAt = new Date().toISOString();
    changed = true;
  }

  if (next.plan === 'pro' && next.subscriptionEndsAt) {
    const endsMs = new Date(next.subscriptionEndsAt).getTime();
    if (!Number.isNaN(endsMs) && endsMs <= Date.now()) {
      next.plan = 'free';
      next.hasUsedIntroOffer = true;
      next.subscriptionEndsAt = null;
      next.updatedAt = new Date().toISOString();
      changed = true;
      proExpiredNow = true;
    }
  }

  if (
    typeof next.referralCyclePaidCount !== 'number' ||
    !Number.isFinite(next.referralCyclePaidCount) ||
    next.referralCyclePaidCount < 0
  ) {
    next.referralCyclePaidCount = 0;
  }
  if (
    typeof next.totalPaidReferrals !== 'number' ||
    !Number.isFinite(next.totalPaidReferrals) ||
    next.totalPaidReferrals < 0
  ) {
    next.totalPaidReferrals = 0;
  }
  if (
    typeof next.availableProRewards !== 'number' ||
    !Number.isFinite(next.availableProRewards) ||
    next.availableProRewards < 0
  ) {
    next.availableProRewards = 0;
  }
  if (
    typeof next.claimedProRewards !== 'number' ||
    !Number.isFinite(next.claimedProRewards) ||
    next.claimedProRewards < 0
  ) {
    next.claimedProRewards = 0;
  }
  if (typeof next.notificationsEnabled !== 'boolean') {
    next.notificationsEnabled = true;
  }

  return { record: next, changed, proExpiredNow };
}

function notifyTelegramProExpired(rec: TelegramUserRecord): void {
  const text =
    '⏳ Ton Pass Pro CoteMaître vient d’arriver à échéance.\n\n' +
    'Renouvelle ton accès ou invite des amis pour continuer à débloquer tous nos pronostics et analyses IA en illimité.';
  void sendTelegramBotMessage(rec.telegramId, text, 'Renouveler mon Pass Pro', 'tab_abonnement');
}

function formatParisDateFr(isoString: string): string {
  try {
    return new Date(isoString).toLocaleDateString('fr-FR', {
      timeZone: 'Europe/Paris',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoString.slice(0, 10);
  }
}

let activeDailyBroadcastKey: string | null = null;

async function notifyDailyFreePickToTelegramUsers(
  pick: AutomatedPrediction,
  dayKey: string,
): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim() || telegramUsers.size === 0) return;
  if (activeDailyBroadcastKey === dayKey) return;
  activeDailyBroadcastKey = dayKey;

  let timeLabel = '';
  if (pick.kickoffAt) {
    try {
      timeLabel = new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
      })
        .format(new Date(pick.kickoffAt))
        .replace(':', 'h');
    } catch {
      timeLabel = '';
    }
  }

  const text =
    '⚽ Pronostic gratuit du jour disponible !\n\n' +
    `${pick.homeTeam} vs ${pick.awayTeam} (${pick.league}${timeLabel ? ` • ${timeLabel}` : ''})\n\n` +
    'Notre sélection du jour vient d’être publiée. Ouvre l’application pour voir l’analyse complète :';

  let anyModified = false;
  try {
    for (const raw of Array.from(telegramUsers.values())) {
      const { record, changed, proExpiredNow } = normalizeTelegramUserRecord(raw);
      if (changed) {
        telegramUsers.set(record.uid, record);
        anyModified = true;
      }
      if (proExpiredNow) {
        notifyTelegramProExpired(record);
      }
      if (record.notificationsEnabled === false || record.lastDailyNotifiedDay === dayKey) {
        continue;
      }
      const sent = await sendTelegramBotMessage(record.telegramId, text, 'Voir le prono du jour');
      if (sent) {
        telegramUsers.set(record.uid, {
          ...record,
          lastDailyNotifiedDay: dayKey,
          updatedAt: new Date().toISOString(),
        });
        anyModified = true;
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  } finally {
    if (anyModified) {
      saveTelegramUsersToDisk();
    }
    if (activeDailyBroadcastKey === dayKey) {
      activeDailyBroadcastKey = null;
    }
  }
}

interface VerifiedTelegramIdentity {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
  displayName: string;
}

function verifyTelegramInitData(initData: string):
  | { status: 'ok'; user: VerifiedTelegramIdentity; startParam?: string }
  | { status: 'unconfigured'; parsedUser: Record<string, unknown> | null }
  | { status: 'invalid' } {
  const params = new URLSearchParams(initData);
  let parsedUser: Record<string, unknown> | null = null;
  const userJson = params.get('user');
  if (userJson) {
    try {
      parsedUser = JSON.parse(userJson) as Record<string, unknown>;
    } catch {
      parsedUser = null;
    }
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { status: 'unconfigured', parsedUser };
  }

  const hash = params.get('hash') || '';
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
    return { status: 'invalid' };
  }

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(hash.toLowerCase(), 'hex');
  const signatureOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!signatureOk) {
    return { status: 'invalid' };
  }

  const authDate = Number(params.get('auth_date') || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0 || authDate > nowSec + 300 || nowSec - authDate > 86400) {
    return { status: 'invalid' };
  }

  if (!parsedUser || typeof parsedUser.id !== 'number' || !Number.isSafeInteger(parsedUser.id) || parsedUser.id <= 0) {
    return { status: 'invalid' };
  }

  const firstName =
    typeof parsedUser.first_name === 'string' ? parsedUser.first_name.trim().slice(0, 60) : '';
  const lastName =
    typeof parsedUser.last_name === 'string' ? parsedUser.last_name.trim().slice(0, 60) : '';
  const username =
    typeof parsedUser.username === 'string'
      ? parsedUser.username.replace(/^@/, '').trim().slice(0, 60)
      : '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
  const displayName = (fullName || (username ? `@${username}` : `Telegram ${parsedUser.id}`)).slice(0, 80);

  const rawStartParam = params.get('start_param')?.trim() || '';
  const startParam = /^ref_[1-9][0-9]{1,19}$/.test(rawStartParam) ? rawStartParam : undefined;

  return {
    status: 'ok',
    user: {
      id: parsedUser.id,
      firstName: firstName || username || 'Membre',
      lastName: lastName || undefined,
      username: username || undefined,
      displayName,
    },
    startParam,
  };
}

function issueTelegramSessionToken(uid: string, tgId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, tgId, exp: Date.now() + TELEGRAM_SESSION_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TELEGRAM_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyTelegramBearerToken(authHeader: string | undefined): TelegramUserRecord | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', TELEGRAM_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      tgId?: number;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    const existing = telegramUsers.get(parsed.uid);
    if (!existing) return null;
    const { record, changed, proExpiredNow } = normalizeTelegramUserRecord(existing);
    if (changed) {
      telegramUsers.set(record.uid, record);
      saveTelegramUsersToDisk();
    }
    if (proExpiredNow) {
      notifyTelegramProExpired(record);
    }
    return record;
  } catch {
    return null;
  }
}

interface HistoryPredictionRecord {
  id: string;
  match: string;
  league: string;
  kickoffAt?: string;
  pick: string;
  pickCategory: PickCategory;
  engineScore: number;
  geminiScore: number | null;
  winProbability: number;
  confidence: 'standard' | 'elevee' | 'maximale';
  aiModel: AiModelId | null;
  status: 'upcoming' | 'won' | 'lost';
  homeScore: number | null;
  awayScore: number | null;
  recordedAt: number;
  settledAt?: number;
}

type DailyFreeStatus = 'available' | 'used' | 'none_today';

interface DailyFreeState {
  dayKey: string;
  predictionId: string | null;
  kickoffAt?: string;
  pickedAt: string;
}

let dailyFreeState: DailyFreeState | null = null;

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(CRESTS_DIR)) {
      fs.mkdirSync(CRESTS_DIR, { recursive: true });
    }
  } catch {
    // ignore mkdir errors
  }
}
ensureDataDir();

const crestMemCache = new Map<string, { contentType: string; data: Buffer }>();

function toProxiedCrestUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('/api/crest?')) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' && parsed.hostname === 'crests.football-data.org') {
      return `/api/crest?url=${encodeURIComponent(rawUrl)}`;
    }
  } catch {
    // leave malformed URL untouched
  }
  return rawUrl;
}

interface GeminiEnrichmentEntry {
  fetchedAt: number;
  kickoffAt?: string;
  aiModel?: AiModelId;
  predictionType: string;
  pick: string;
  pickCategory: PickCategory;
  winProbability: number;
  engineScore?: number;
  geminiScore?: number;
  confidence: 'standard' | 'elevee' | 'maximale';
  rationale: string;
  keyFactors: string[];
  marketScores?: Partial<Record<PickCategory, number>>;
  rationalesByPick?: Partial<Record<PickCategory, string>>;
}

let cachedSlate: AutomatedPrediction[] = INITIAL_SLATE;
let cachedSlateTimestamp = 0;
let cachedSlateDayKey = '';
const geminiModelCooldownUntil = new Map<AiModelId, number>();
let geminiEnrichmentActive = false;
let h2hEnrichmentActive = false;
let liveFetchInFlight: Promise<{ predictions: AutomatedPrediction[]; source: 'live' | 'sample' }> | null =
  null;
const kickoffMsById = new Map<string, number>();
const standingsCache = new Map<string, { fetchedAt: number; bundle: StandingsBundle }>();
const h2hCache = new Map<string, { fetchedAt: number; summaryLine: string }>();
const geminiCache = new Map<string, GeminiEnrichmentEntry>();
const predictionHistory = new Map<string, HistoryPredictionRecord>();
const lastStandingsSummaryByMatchId = new Map<string, { homeSummary: string; awaySummary: string }>();
const engineMarketScoresByMatchId = new Map<
  string,
  {
    scores: Record<PickCategory, number>;
    probHome: number;
    probAway: number;
    totalXg: number;
    defaultCategory: PickCategory;
  }
>();

function getNextAvailableGeminiModel(nowMs = Date.now()): AiModelId | null {
  for (const candidate of GEMINI_MODEL_CHAIN) {
    const until = geminiModelCooldownUntil.get(candidate.id) ?? 0;
    if (nowMs >= until) return candidate.id;
  }
  return null;
}

function getGeminiChainStatus(slate: AutomatedPrediction[]) {
  const nowMs = Date.now();
  const counts = new Map<AiModelId, number>();
  for (const pred of slate) {
    if (pred.aiModel) {
      counts.set(pred.aiModel, (counts.get(pred.aiModel) ?? 0) + 1);
    }
  }
  return GEMINI_MODEL_CHAIN.map((model, idx) => {
    const until = geminiModelCooldownUntil.get(model.id) ?? 0;
    const available = nowMs >= until;
    return {
      id: model.id,
      label: model.label,
      priority: idx + 1,
      available,
      cooldownUntil: available ? null : until,
      matchCount: counts.get(model.id) ?? 0,
    };
  });
}

function savePredictionHistory() {
  try {
    const nowMs = Date.now();
    const obj: Record<string, HistoryPredictionRecord> = {};
    for (const [k, rec] of predictionHistory.entries()) {
      if (nowMs - rec.recordedAt > HISTORY_RETENTION_MS) {
        predictionHistory.delete(k);
        continue;
      }
      obj[k] = rec;
    }
    fs.writeFileSync(HISTORY_CACHE_PATH, JSON.stringify(obj));
  } catch {
    // ignore history write error
  }
}

function recordUpcomingPredictionsToHistory(slate: AutomatedPrediction[]) {
  const nowMs = Date.now();
  let changed = false;
  for (const p of slate) {
    if (p.dataSource !== 'live' || !p.pickCategory) continue;
    const kickoffMs = p.kickoffAt ? new Date(p.kickoffAt).getTime() : NaN;
    if (!Number.isNaN(kickoffMs) && kickoffMs <= nowMs) continue;

    const existing = predictionHistory.get(p.id);
    if (existing && existing.status !== 'upcoming') continue;
    // Update pre-kickoff snapshot if new or if AI enrichment updated pre-kickoff fields
    const nextRec: HistoryPredictionRecord = {
      id: p.id,
      match: `${p.homeTeam} vs ${p.awayTeam}`,
      league: p.league,
      kickoffAt: p.kickoffAt,
      pick: p.pick,
      pickCategory: p.pickCategory,
      engineScore: p.engineScore ?? p.winProbability,
      geminiScore: p.geminiScore ?? null,
      winProbability: p.winProbability,
      confidence: p.confidence,
      aiModel: p.aiModel ?? null,
      status: 'upcoming',
      homeScore: null,
      awayScore: null,
      recordedAt: existing?.recordedAt ?? nowMs,
    };
    if (
      !existing ||
      existing.pick !== nextRec.pick ||
      existing.winProbability !== nextRec.winProbability ||
      existing.aiModel !== nextRec.aiModel
    ) {
      predictionHistory.set(p.id, nextRec);
      changed = true;
    }
  }
  if (changed) savePredictionHistory();
}

function reconcileHistoryWithFinishedMatches(finishedMatches: FDMatch[]) {
  if (predictionHistory.size === 0 || finishedMatches.length === 0) return;
  let changed = false;
  const nowMs = Date.now();
  const byId = new Map<string, FDMatch>();
  for (const m of finishedMatches) {
    byId.set(sanitizeId(`fd_${m.id}`), m);
  }

  for (const [id, rec] of predictionHistory.entries()) {
    if (rec.status !== 'upcoming') continue;
    const finished = byId.get(id);
    const homeScore = finished?.score?.fullTime?.home;
    const awayScore = finished?.score?.fullTime?.away;
    if (
      !finished ||
      finished.status !== 'FINISHED' ||
      homeScore === null ||
      homeScore === undefined ||
      awayScore === null ||
      awayScore === undefined
    ) {
      continue;
    }
    const evaluated = evaluatePickStatus(rec.pickCategory, homeScore, awayScore, 'finished');
    if (evaluated === 'won' || evaluated === 'lost') {
      predictionHistory.set(id, {
        ...rec,
        status: evaluated,
        homeScore,
        awayScore,
        settledAt: nowMs,
      });
      changed = true;
    }
  }
  if (changed) savePredictionHistory();
}

function getMarketGroupKey(cat: PickCategory): 'result_1x2' | 'double_chance' | 'goals' {
  if (cat === 'home_win' || cat === 'away_win' || cat === 'draw') return 'result_1x2';
  if (cat === 'home_or_draw' || cat === 'away_or_draw') return 'double_chance';
  return 'goals';
}

function getCalibrationStats() {
  let trackedPendingCount = 0;
  let wonCount = 0;
  let lostCount = 0;
  const buckets = {
    maximale: { evaluated: 0, won: 0 },
    elevee: { evaluated: 0, won: 0 },
    standard: { evaluated: 0, won: 0 },
  };
  const marketBuckets = {
    result_1x2: { label: 'Victoire sèche (1X2)', evaluated: 0, won: 0 },
    double_chance: { label: 'Double chance', evaluated: 0, won: 0 },
    goals: { label: 'Buts & combinés', evaluated: 0, won: 0 },
  };
  const modelBuckets: Record<AiModelId | 'statistical', { label: string; evaluated: number; won: number }> = {
    'gemini-helium': { label: 'Gemini Helium', evaluated: 0, won: 0 },
    'gemini-4-hydrogen': { label: 'Gemini 4 Hydrogen', evaluated: 0, won: 0 },
    'gemini-3.5-flash-lite': { label: 'Gemini 3.5 Flash-Lite', evaluated: 0, won: 0 },
    statistical: { label: 'Moteur seul', evaluated: 0, won: 0 },
  };
  const settled: HistoryPredictionRecord[] = [];

  for (const rec of predictionHistory.values()) {
    if (rec.status === 'upcoming') {
      trackedPendingCount += 1;
      continue;
    }
    if (rec.status === 'won' || rec.status === 'lost') {
      const isWin = rec.status === 'won';
      if (isWin) wonCount += 1;
      else lostCount += 1;
      const b = buckets[rec.confidence];
      b.evaluated += 1;
      if (isWin) b.won += 1;

      const mKey = getMarketGroupKey(rec.pickCategory);
      marketBuckets[mKey].evaluated += 1;
      if (isWin) marketBuckets[mKey].won += 1;

      const aiKey: AiModelId | 'statistical' = rec.aiModel ?? 'statistical';
      modelBuckets[aiKey].evaluated += 1;
      if (isWin) modelBuckets[aiKey].won += 1;

      settled.push(rec);
    }
  }

  const evaluatedCount = wonCount + lostCount;
  const pct = (w: number, t: number) => (t > 0 ? Math.round((w / t) * 100) : null);

  settled.sort((a, b) => (b.settledAt ?? b.recordedAt) - (a.settledAt ?? a.recordedAt));

  return {
    trackedPendingCount,
    evaluatedCount,
    wonCount,
    lostCount,
    winRatePct: pct(wonCount, evaluatedCount),
    byInterval: {
      maximale: {
        evaluated: buckets.maximale.evaluated,
        won: buckets.maximale.won,
        winRatePct: pct(buckets.maximale.won, buckets.maximale.evaluated),
      },
      elevee: {
        evaluated: buckets.elevee.evaluated,
        won: buckets.elevee.won,
        winRatePct: pct(buckets.elevee.won, buckets.elevee.evaluated),
      },
      standard: {
        evaluated: buckets.standard.evaluated,
        won: buckets.standard.won,
        winRatePct: pct(buckets.standard.won, buckets.standard.evaluated),
      },
    },
    byMarket: (['result_1x2', 'double_chance', 'goals'] as const).map((key) => ({
      key,
      label: marketBuckets[key].label,
      evaluated: marketBuckets[key].evaluated,
      won: marketBuckets[key].won,
      winRatePct: pct(marketBuckets[key].won, marketBuckets[key].evaluated),
    })),
    byModel: (
      ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'statistical'] as const
    ).map((key) => ({
      key,
      label: modelBuckets[key].label,
      evaluated: modelBuckets[key].evaluated,
      won: modelBuckets[key].won,
      winRatePct: pct(modelBuckets[key].won, modelBuckets[key].evaluated),
    })),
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

function loadDiskCache() {
  try {
    if (fs.existsSync(DAILY_FREE_PATH)) {
      const dfRaw = JSON.parse(fs.readFileSync(DAILY_FREE_PATH, 'utf8')) as DailyFreeState;
      if (dfRaw?.dayKey === parisDateKey(new Date()) && dfRaw.pickedAt) {
        dailyFreeState = dfRaw;
      }
    }
  } catch {
    // ignore corrupt daily free file
  }

  try {
    if (fs.existsSync(DISK_CACHE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(DISK_CACHE_PATH, 'utf8')) as {
        engineVersion?: number;
        timestamp?: number;
        dayKey?: string;
        kickoffs?: Record<string, number>;
        slate?: AutomatedPrediction[];
      };
      if (
        raw.engineVersion === ENGINE_VERSION &&
        raw.timestamp &&
        raw.dayKey === parisDateKey(new Date()) &&
        Date.now() - raw.timestamp < SLATE_CACHE_TTL_MS &&
        Array.isArray(raw.slate) &&
        raw.slate.length > 0 &&
        raw.slate[0]?.dataSource === 'live'
      ) {
        if (raw.kickoffs) {
          for (const [k, v] of Object.entries(raw.kickoffs)) {
            if (typeof v === 'number') kickoffMsById.set(k, v);
          }
        }
        cachedSlate = raw.slate;
        cachedSlateTimestamp = raw.timestamp;
        cachedSlateDayKey = raw.dayKey;
      }
    }
  } catch {
    // ignore corrupt disk cache
  }

  try {
    const h2hSource = fs.existsSync(H2H_CACHE_PATH)
      ? H2H_CACHE_PATH
      : fs.existsSync(LEGACY_TMP_H2H_PATH)
      ? LEGACY_TMP_H2H_PATH
      : null;
    if (h2hSource) {
      const h2hRaw = JSON.parse(fs.readFileSync(h2hSource, 'utf8')) as Record<
        string,
        { fetchedAt: number; summaryLine: string }
      >;
      for (const [k, v] of Object.entries(h2hRaw)) {
        if (v?.fetchedAt && Date.now() - v.fetchedAt < H2H_CACHE_TTL_MS && v.summaryLine) {
          h2hCache.set(k, v);
        }
      }
      if (h2hSource === LEGACY_TMP_H2H_PATH && h2hCache.size > 0) {
        saveH2HDiskCache();
      }
    }
  } catch {
    // ignore corrupt h2h cache
  }

  try {
    const gemSource = fs.existsSync(GEMINI_CACHE_PATH)
      ? GEMINI_CACHE_PATH
      : fs.existsSync(LEGACY_TMP_GEMINI_PATH)
      ? LEGACY_TMP_GEMINI_PATH
      : null;
    if (gemSource) {
      const gemRaw = JSON.parse(fs.readFileSync(gemSource, 'utf8')) as Record<
        string,
        GeminiEnrichmentEntry
      >;
      const nowMs = Date.now();
      for (const [k, v] of Object.entries(gemRaw)) {
        if (!v?.rationale) continue;
        // Keep entry permanently until its match kicks off (prune only past matches)
        if (v.kickoffAt) {
          const kickoffMs = new Date(v.kickoffAt).getTime();
          if (!Number.isNaN(kickoffMs) && kickoffMs <= nowMs) continue;
        }
        geminiCache.set(k, {
          ...v,
          aiModel: v.aiModel ?? 'gemini-helium',
        });
      }
      if (gemSource === LEGACY_TMP_GEMINI_PATH && geminiCache.size > 0) {
        saveGeminiDiskCache();
      }
    }
  } catch {
    // ignore corrupt gemini cache
  }

  try {
    if (fs.existsSync(HISTORY_CACHE_PATH)) {
      const histRaw = JSON.parse(fs.readFileSync(HISTORY_CACHE_PATH, 'utf8')) as Record<
        string,
        HistoryPredictionRecord
      >;
      const nowMs = Date.now();
      for (const [k, rec] of Object.entries(histRaw)) {
        if (!rec?.id || !rec.pick || !rec.pickCategory) continue;
        if (nowMs - (rec.recordedAt || 0) > HISTORY_RETENTION_MS) continue;
        predictionHistory.set(k, rec);
      }
    }
  } catch {
    // ignore corrupt prediction history cache
  }
}

function saveDiskCache(slate: AutomatedPrediction[], timestamp: number) {
  try {
    const kickoffs: Record<string, number> = {};
    for (const [k, v] of kickoffMsById.entries()) {
      kickoffs[k] = v;
    }
    fs.writeFileSync(
      DISK_CACHE_PATH,
      JSON.stringify({
        engineVersion: ENGINE_VERSION,
        timestamp,
        dayKey: cachedSlateDayKey,
        kickoffs,
        slate,
      }),
    );
  } catch {
    // ignore disk cache write failure
  }
}

function saveH2HDiskCache() {
  try {
    const obj: Record<string, { fetchedAt: number; summaryLine: string }> = {};
    for (const [k, v] of h2hCache.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(H2H_CACHE_PATH, JSON.stringify(obj));
  } catch {
    // ignore h2h write error
  }
}

function isGeminiEntryStillLocked(
  entry: GeminiEnrichmentEntry | undefined,
  fallbackKickoffAt?: string,
): boolean {
  if (!entry || !entry.rationale) return false;
  const iso = entry.kickoffAt || fallbackKickoffAt;
  if (!iso) return true;
  const kickoffMs = new Date(iso).getTime();
  return Number.isNaN(kickoffMs) || kickoffMs > Date.now();
}

function saveGeminiDiskCache() {
  try {
    const nowMs = Date.now();
    const obj: Record<string, GeminiEnrichmentEntry> = {};
    for (const [k, v] of geminiCache.entries()) {
      if (v.kickoffAt) {
        const kickoffMs = new Date(v.kickoffAt).getTime();
        if (!Number.isNaN(kickoffMs) && kickoffMs <= nowMs) {
          geminiCache.delete(k);
          continue;
        }
      }
      obj[k] = v;
    }
    fs.writeFileSync(GEMINI_CACHE_PATH, JSON.stringify(obj));
  } catch {
    // ignore gemini cache write error
  }
}

function isH2HFactor(text: string): boolean {
  return /confrontation|face-à-face|dernières rencontres|derniers duels|sur leurs \d+ derniers/i.test(
    text,
  );
}

function isStandingsFactor(text: string): boolean {
  return /^au classement,/i.test(text.trim());
}

function formatCanonicalPredictionType(cat: PickCategory | undefined): string {
  switch (cat) {
    case 'home_win':
    case 'away_win':
    case 'draw':
      return 'Résultat du match';
    case 'home_or_draw':
    case 'away_or_draw':
      return 'Double chance';
    case 'home_or_draw_over_1_5':
    case 'away_or_draw_over_1_5':
      return 'Double chance & buts';
    case 'home_over_1_5':
    case 'away_over_1_5':
      return 'Buts équipe';
    case 'btts':
      return 'Les deux équipes marquent';
    case 'over_1_5':
    case 'over_2_5':
    case 'under_2_5':
    case 'under_3_5':
      return 'Nombre de buts';
    default:
      return 'Résultat du match';
  }
}

function formatCanonicalPick(
  cat: PickCategory | undefined,
  homeTeam: string,
  awayTeam: string,
  fallback?: string,
): string {
  switch (cat) {
    case 'home_win':
      return `Victoire ${homeTeam}`;
    case 'away_win':
      return `Victoire ${awayTeam}`;
    case 'draw':
      return 'Match nul';
    case 'home_or_draw':
      return `${homeTeam} ou nul`;
    case 'away_or_draw':
      return `${awayTeam} ou nul`;
    case 'home_or_draw_over_1_5':
      return `${homeTeam} ou nul & +1,5 buts`;
    case 'away_or_draw_over_1_5':
      return `${awayTeam} ou nul & +1,5 buts`;
    case 'home_over_1_5':
      return `${homeTeam} : +1,5 buts`;
    case 'away_over_1_5':
      return `${awayTeam} : +1,5 buts`;
    case 'btts':
      return 'Les deux équipes marquent';
    case 'over_1_5':
      return 'Plus de 1,5 buts';
    case 'over_2_5':
      return 'Plus de 2,5 buts';
    case 'under_2_5':
      return 'Moins de 2,5 buts';
    case 'under_3_5':
      return 'Moins de 3,5 buts';
    default:
      return (fallback || '').slice(0, 120);
  }
}

function normalizeAiSentence(raw: string | undefined, fallback: string, maxLen: number): string {
  const cleaned = String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\b\d+\s*%/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
  if (cleaned.length < 25) return fallback.slice(0, maxLen);
  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  const punctuated = /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
  if (punctuated.length <= maxLen) return punctuated;
  const sliced = punctuated.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,;:\s]+$/, '')}.`;
}

function clampFusionScore(val: number): number {
  return Math.min(84, Math.max(50, Math.round(val)));
}

function logitProb(pct: number): number {
  const c = Math.min(0.96, Math.max(0.04, pct / 100));
  return Math.log(c / (1 - c));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

let cachedBaselineMarketProbs: Record<PickCategory, number> | null = null;
function getBaselineMarketProbs(): Record<PickCategory, number> {
  if (cachedBaselineMarketProbs) return cachedBaselineMarketProbs;
  const base = computePoissonDixonColesMarkets(1.35 * 1.11, 1.35 * 0.91, -0.11);
  cachedBaselineMarketProbs = {
    home_win: base.probHome,
    away_win: base.probAway,
    draw: base.probDraw,
    home_or_draw: base.probHomeOrDraw,
    away_or_draw: base.probAwayOrDraw,
    btts: base.probBtts,
    over_2_5: base.probOver25,
    over_1_5: base.probOver15,
    under_2_5: base.probUnder25,
    under_3_5: base.probUnder35,
    home_or_draw_over_1_5: base.probHomeOrDrawOver15,
    away_or_draw_over_1_5: base.probAwayOrDrawOver15,
    home_over_1_5: base.probHomeOver15,
    away_over_1_5: base.probAwayOver15,
  };
  return cachedBaselineMarketProbs;
}

// Pure probabilistic Top-5 selector:
// Ranks all 14 markets strictly by calibrated probability (p >= 50%) combined with
// Bayesian log-odds lift relative to a neutral European baseline match (no arbitrary order).
function buildBalancedCandidates(
  scores: Record<PickCategory, number>,
  _probHome: number,
  _probAway: number,
  _totalXg: number,
  defaultCategory: PickCategory,
): PickCategory[] {
  const baseline = getBaselineMarketProbs();
  const ranked = (Object.entries(scores) as Array<[PickCategory, number]>)
    .map(([cat, p]) => {
      const baseP = baseline[cat] ?? 50;
      const logOddsLift = logitProb(p) - logitProb(baseP);
      const probScore = 0.5 * (p / 100) + 0.5 * sigmoid(logOddsLift);
      return { cat, p, probScore };
    })
    .filter((item) => item.p >= 50)
    .sort((a, b) => b.probScore - a.probScore);

  const top5 = ranked.slice(0, 5).map((item) => item.cat);
  if (top5.length === 0) return [defaultCategory];
  return top5;
}

function selectFusedMarketPick(
  fusedMap: Partial<Record<PickCategory, number>>,
  probHome: number,
  probAway: number,
  totalXg: number,
  fallbackCategory: PickCategory,
): PickCategory {
  const has = (cat: PickCategory): cat is PickCategory =>
    typeof fusedMap[cat] === 'number' && Number.isFinite(fusedMap[cat]);
  const val = (cat: PickCategory) => fusedMap[cat] ?? 0;

  if (has('home_win') && val('home_win') >= 55 && probHome >= probAway + 3) return 'home_win';
  if (has('away_win') && val('away_win') >= 52 && probAway >= probHome + 3) return 'away_win';
  if (
    has('home_or_draw_over_1_5') &&
    val('home_or_draw_over_1_5') >= 65 &&
    probHome >= probAway + 5 &&
    val('home_or_draw_over_1_5') <= 82
  ) {
    return 'home_or_draw_over_1_5';
  }
  if (
    has('away_or_draw_over_1_5') &&
    val('away_or_draw_over_1_5') >= 63 &&
    probAway >= probHome + 5 &&
    val('away_or_draw_over_1_5') <= 82
  ) {
    return 'away_or_draw_over_1_5';
  }
  if (has('home_over_1_5') && val('home_over_1_5') >= 62 && probHome >= 44) return 'home_over_1_5';
  if (has('away_over_1_5') && val('away_over_1_5') >= 60 && probAway >= 42) return 'away_over_1_5';
  if (has('over_2_5') && val('over_2_5') >= 60) return 'over_2_5';
  if (has('btts') && val('btts') >= 59) return 'btts';
  if (has('under_2_5') && val('under_2_5') >= 61 && totalXg <= 2.3) return 'under_2_5';
  if (has('under_3_5') && val('under_3_5') >= 74 && totalXg <= 2.5) return 'under_3_5';
  if (has('over_1_5') && val('over_1_5') >= 74 && totalXg >= 2.55) return 'over_1_5';

  // Fallback to the strongest fused double chance, else highest fused candidate
  if (has('home_or_draw') && has('away_or_draw')) {
    return val('home_or_draw') >= val('away_or_draw') ? 'home_or_draw' : 'away_or_draw';
  }
  if (has('home_or_draw')) return 'home_or_draw';
  if (has('away_or_draw')) return 'away_or_draw';

  let bestCat: PickCategory = fallbackCategory;
  let bestScore = -1;
  for (const [cat, score] of Object.entries(fusedMap) as Array<[PickCategory, number | undefined]>) {
    if (typeof score === 'number' && score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }
  return bestCat;
}

function applyGeminiEntry(
  pred: AutomatedPrediction,
  entry: GeminiEnrichmentEntry,
): AutomatedPrediction {
  const engineBundle = engineMarketScoresByMatchId.get(pred.id);
  const geminiMatrix = entry.marketScores;

  let pickCategory: PickCategory = entry.pickCategory || pred.pickCategory || 'home_or_draw';
  let engineScore = clampFusionScore(Number(entry.engineScore ?? pred.engineScore ?? pred.winProbability) || 60);
  let geminiScore = clampFusionScore(Number(entry.geminiScore ?? entry.winProbability) || engineScore);
  let chosenRationale = entry.rationale;

  // Two-matrix fusion: average engine and Gemini ONLY on shared candidate decisions
  if (engineBundle && geminiMatrix && Object.keys(geminiMatrix).length > 0) {
    const fusedMap: Partial<Record<PickCategory, number>> = {};
    for (const [rawCat, gVal] of Object.entries(geminiMatrix) as Array<[PickCategory, number | undefined]>) {
      const eVal = engineBundle.scores[rawCat];
      if (typeof eVal === 'number' && typeof gVal === 'number' && Number.isFinite(gVal)) {
        const clampedE = clampFusionScore(eVal);
        const clampedG = clampFusionScore(gVal);
        fusedMap[rawCat] = Math.round((clampedE + clampedG) / 2);
      }
    }

    if (Object.keys(fusedMap).length > 0) {
      pickCategory = selectFusedMarketPick(
        fusedMap,
        engineBundle.probHome,
        engineBundle.probAway,
        engineBundle.totalXg,
        entry.pickCategory || engineBundle.defaultCategory,
      );
      engineScore = clampFusionScore(engineBundle.scores[pickCategory]);
      geminiScore = clampFusionScore(geminiMatrix[pickCategory] ?? entry.winProbability);
      const specificRationale = entry.rationalesByPick?.[pickCategory];
      if (specificRationale && specificRationale.trim().length > 15) {
        chosenRationale = specificRationale;
      }
    }
  }

  // Final score = exact average of the statistical engine and Gemini ON THE SAME DECISION
  const winProbability = Math.round((engineScore + geminiScore) / 2);
  const confidence: 'standard' | 'elevee' | 'maximale' =
    winProbability >= 68 ? 'maximale' : winProbability >= 58 ? 'elevee' : 'standard';

  const aiFactors = Array.isArray(entry.keyFactors)
    ? entry.keyFactors
        .filter((f) => typeof f === 'string' && f.trim().length > 0)
        .slice(0, 3)
        .map((f, idx) => normalizeAiSentence(f, pred.keyFactors[idx] ?? pred.keyFactors[0] ?? f, 150))
    : [];

  // Preserve real head-to-head bullet (#3) and exact real standings bullet (#4)
  const existingH2H = pred.keyFactors.find((f) => isH2HFactor(f));
  const existingStandings = pred.keyFactors.find((f) => isStandingsFactor(f));
  let mergedFactors =
    aiFactors.length > 0
      ? aiFactors.filter((f) => !isStandingsFactor(f)).slice(0, 3)
      : pred.keyFactors.filter((f) => !isStandingsFactor(f)).slice(0, 3);
  if (existingH2H && !mergedFactors.some((f) => isH2HFactor(f))) {
    mergedFactors = [...mergedFactors.slice(0, 2), existingH2H];
  }
  if (existingStandings && !mergedFactors.some((f) => isStandingsFactor(f))) {
    mergedFactors = [...mergedFactors, existingStandings];
  }

  return {
    ...pred,
    predictionType: formatCanonicalPredictionType(pickCategory).slice(0, 80),
    pick: formatCanonicalPick(pickCategory, pred.homeTeam, pred.awayTeam, entry.pick || pred.pick).slice(0, 120),
    pickCategory,
    winProbability,
    engineScore,
    geminiScore,
    aiModel: entry.aiModel ?? pred.aiModel ?? 'gemini-helium',
    confidence,
    rationale: normalizeAiSentence(chosenRationale, pred.rationale, 210),
    keyFactors: mergedFactors,
    status: evaluatePickStatus(
      pickCategory,
      pred.homeScore ?? null,
      pred.awayScore ?? null,
      pred.matchStatus ?? 'upcoming',
    ),
  };
}

loadDiskCache();

function h2hPairKey(teamA: number, teamB: number): string {
  return teamA < teamB ? `${teamA}_${teamB}` : `${teamB}_${teamA}`;
}

let fdRequestsRemaining: number | null = null;
let fdResetAtMs = 0;
let fdLastCallMs = 0;
let fdQueue: Promise<unknown> = Promise.resolve();

function updateFdRateLimitHeaders(headers: Headers): void {
  const remainingHeader = headers.get('x-requests-available-minute');
  const resetHeader = headers.get('x-requestcounter-reset');
  if (remainingHeader !== null) {
    const parsed = Number.parseInt(remainingHeader, 10);
    if (!Number.isNaN(parsed)) {
      fdRequestsRemaining = parsed;
    }
  }
  if (resetHeader !== null) {
    const resetSeconds = Number.parseInt(resetHeader, 10);
    if (!Number.isNaN(resetSeconds) && resetSeconds >= 0) {
      fdResetAtMs = Date.now() + resetSeconds * 1000;
    }
  }
}

async function waitForFdSlot(): Promise<void> {
  const now = Date.now();
  // Keep a small safe buffer between requests so bursts never trigger 429
  if (fdRequestsRemaining !== null && fdRequestsRemaining <= 1 && fdResetAtMs > now) {
    const waitMs = Math.min(65_000, fdResetAtMs - now + 300);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    fdRequestsRemaining = null;
    return;
  }
  const minGapMs = 600;
  const elapsed = now - fdLastCallMs;
  if (elapsed < minGapMs) {
    await new Promise((resolve) => setTimeout(resolve, minGapMs - elapsed));
  }
}

async function fdGetOnce<T>(endpoint: string, token: string, attempt = 0): Promise<T> {
  await waitForFdSlot();
  fdLastCallMs = Date.now();
  const res = await fetch(`https://api.football-data.org/v4${endpoint}`, {
    headers: { 'X-Auth-Token': token },
  });
  updateFdRateLimitHeaders(res.headers);

  if (res.status === 429 && attempt < 1) {
    const resetHeader = res.headers.get('x-requestcounter-reset');
    const resetSeconds = resetHeader ? Number.parseInt(resetHeader, 10) : 15;
    const waitMs = Math.min(65_000, Math.max(5_000, (Number.isNaN(resetSeconds) ? 15 : resetSeconds) * 1000 + 300));
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    return fdGetOnce<T>(endpoint, token, attempt + 1);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Football-Data ${res.status}: ${body.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

function fdGet<T>(endpoint: string, token: string): Promise<T> {
  const task = fdQueue.then(
    () => fdGetOnce<T>(endpoint, token),
    () => fdGetOnce<T>(endpoint, token),
  );
  fdQueue = task.catch(() => {});
  return task;
}

function toStandingMap(rows: FDStandingRow[] | undefined): Map<number, FDStandingRow> {
  const map = new Map<number, FDStandingRow>();
  for (const row of rows || []) {
    if (row.team?.id) map.set(row.team.id, row);
  }
  return map;
}

async function getStandingsForCode(code: string, token: string): Promise<StandingsBundle> {
  const cached = standingsCache.get(code);
  if (cached && Date.now() - cached.fetchedAt < STANDING_CACHE_TTL_MS) {
    return cached.bundle;
  }

  try {
    const data = await fdGet<{
      standings?: Array<{ type?: string; table?: FDStandingRow[] }>;
    }>(`/competitions/${code}/standings`, token);

    const totalRows =
      data.standings?.find((s) => s.type === 'TOTAL')?.table ??
      data.standings?.[0]?.table ??
      [];
    const homeRows = data.standings?.find((s) => s.type === 'HOME')?.table ?? [];
    const awayRows = data.standings?.find((s) => s.type === 'AWAY')?.table ?? [];

    const bundle: StandingsBundle = {
      total: toStandingMap(totalRows),
      home: toStandingMap(homeRows),
      away: toStandingMap(awayRows),
    };
    standingsCache.set(code, { fetchedAt: Date.now(), bundle });
    return bundle;
  } catch (err) {
    console.warn(`Unable to load standings for ${code}:`, err);
    return cached?.bundle ?? { total: new Map(), home: new Map(), away: new Map() };
  }
}

function formatH2HLine(
  data: FDHeadToHeadResponse,
  homeTeamId: number,
  homeName: string,
  awayName: string,
): string | null {
  const recentFinished = (data.matches || [])
    .filter((m) => m.status === 'FINISHED' && m.score?.fullTime?.home != null && m.score?.fullTime?.away != null)
    .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
    .slice(0, 5);

  if (recentFinished.length === 0) return null;

  let homeWins = 0;
  let awayWins = 0;
  let draws = 0;

  for (const m of recentFinished) {
    const hScore = m.score!.fullTime!.home!;
    const aScore = m.score!.fullTime!.away!;
    if (hScore === aScore) {
      draws++;
    } else {
      const winnerId = hScore > aScore ? m.homeTeam.id : m.awayTeam.id;
      if (winnerId === homeTeamId) homeWins++;
      else awayWins++;
    }
  }

  const n = recentFinished.length;
  const duelWord = n > 1 ? `sur leurs ${n} derniers duels` : 'lors de leur dernier duel';

  return `Face à face (${duelWord}) : ${homeName} compte ${homeWins} victoire${homeWins > 1 ? 's' : ''}, ${draws} nul${draws > 1 ? 's' : ''} et ${awayWins} victoire${awayWins > 1 ? 's' : ''} pour ${awayName}.`;
}

async function fetchH2HLineForMatch(match: FDMatch, token: string): Promise<string | null> {
  const key = h2hPairKey(match.homeTeam.id, match.awayTeam.id);
  const existing = h2hCache.get(key);
  if (existing && Date.now() - existing.fetchedAt < H2H_CACHE_TTL_MS) {
    return existing.summaryLine;
  }

  try {
    const h2h = await fdGet<FDHeadToHeadResponse>(`/matches/${match.id}/head2head?limit=5`, token);
    const homeName = match.homeTeam.shortName || match.homeTeam.name;
    const awayName = match.awayTeam.shortName || match.awayTeam.name;
    const line = formatH2HLine(h2h, match.homeTeam.id, homeName, awayName);
    if (line) {
      h2hCache.set(key, { fetchedAt: Date.now(), summaryLine: line });
      saveH2HDiskCache();
    }
    return line;
  } catch {
    return null;
  }
}

function computeWeightedFormRate(form: FormResult[]): number {
  if (!form || form.length === 0) return 0.45;
  // Chronological oldest -> newest; latest matches weigh more heavily
  const baseWeights = [0.12, 0.16, 0.2, 0.24, 0.28];
  const slice = form.slice(-5);
  const startIdx = baseWeights.length - slice.length;
  let weightedPts = 0;
  let weightSum = 0;
  for (let i = 0; i < slice.length; i++) {
    const w = baseWeights[startIdx + i] ?? 0.2;
    const pts = slice[i] === 'V' ? 1 : slice[i] === 'N' ? 0.34 : 0;
    weightedPts += pts * w;
    weightSum += w;
  }
  return weightSum > 0 ? weightedPts / weightSum : 0.45;
}

interface PoissonMatrixMarkets {
  probHome: number;
  probDraw: number;
  probAway: number;
  probHomeOrDraw: number;
  probAwayOrDraw: number;
  probOver15: number;
  probOver25: number;
  probUnder25: number;
  probUnder35: number;
  probBtts: number;
  probHomeOrDrawOver15: number;
  probAwayOrDrawOver15: number;
  probHomeOver15: number;
  probAwayOver15: number;
}

function computePoissonDixonColesMarkets(
  lambdaHome: number,
  lambdaAway: number,
  rho = -0.11,
): PoissonMatrixMarkets {
  const maxGoals = 7;
  const poissonProbs = (lambda: number): number[] => {
    const probs: number[] = [];
    const expNeg = Math.exp(-lambda);
    let fact = 1;
    let pow = 1;
    for (let k = 0; k <= maxGoals; k++) {
      if (k > 0) {
        fact *= k;
        pow *= lambda;
      }
      probs.push((expNeg * pow) / fact);
    }
    return probs;
  };

  const pH = poissonProbs(lambdaHome);
  const pA = poissonProbs(lambdaAway);

  const grid: number[][] = [];
  let sumAll = 0;

  for (let h = 0; h <= maxGoals; h++) {
    const row: number[] = [];
    for (let a = 0; a <= maxGoals; a++) {
      let tau = 1;
      if (h === 0 && a === 0) tau = 1 - lambdaHome * lambdaAway * rho;
      else if (h === 1 && a === 0) tau = 1 + lambdaAway * rho;
      else if (h === 0 && a === 1) tau = 1 + lambdaHome * rho;
      else if (h === 1 && a === 1) tau = 1 - rho;
      const cell = Math.max(0.0001, pH[h] * pA[a] * Math.max(0.05, tau));
      row.push(cell);
      sumAll += cell;
    }
    grid.push(row);
  }

  let rawHome = 0;
  let rawDraw = 0;
  let rawAway = 0;
  let rawOver15 = 0;
  let rawOver25 = 0;
  let rawUnder25 = 0;
  let rawUnder35 = 0;
  let rawBtts = 0;
  let rawHomeOrDrawOver15 = 0;
  let rawAwayOrDrawOver15 = 0;
  let rawHomeOver15 = 0;
  let rawAwayOver15 = 0;

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const p = grid[h][a] / sumAll;
      const total = h + a;
      if (h > a) rawHome += p;
      else if (h === a) rawDraw += p;
      else rawAway += p;

      if (total >= 2) rawOver15 += p;
      if (total >= 3) rawOver25 += p;
      if (total <= 2) rawUnder25 += p;
      if (total <= 3) rawUnder35 += p;
      if (h >= 1 && a >= 1) rawBtts += p;
      if (h >= a && total >= 2) rawHomeOrDrawOver15 += p;
      if (a >= h && total >= 2) rawAwayOrDrawOver15 += p;
      if (h >= 2) rawHomeOver15 += p;
      if (a >= 2) rawAwayOver15 += p;
    }
  }

  const [probHome, probDraw, probAway] = normalize1X2(
    rawHome * 100,
    rawDraw * 100,
    rawAway * 100,
  );
  const toPct = (v: number) => Math.min(96, Math.max(4, Math.round(v * 100)));

  return {
    probHome,
    probDraw,
    probAway,
    probHomeOrDraw: Math.min(94, probHome + probDraw),
    probAwayOrDraw: Math.min(94, probAway + probDraw),
    probOver15: toPct(rawOver15),
    probOver25: toPct(rawOver25),
    probUnder25: toPct(rawUnder25),
    probUnder35: toPct(rawUnder35),
    probBtts: toPct(rawBtts),
    probHomeOrDrawOver15: toPct(rawHomeOrDrawOver15),
    probAwayOrDrawOver15: toPct(rawAwayOrDrawOver15),
    probHomeOver15: toPct(rawHomeOver15),
    probAwayOver15: toPct(rawAwayOver15),
  };
}

function buildStatisticalPrediction(
  match: FDMatch,
  leagueKey: LeagueKey,
  homeRow: FDStandingRow | undefined,
  awayRow: FDStandingRow | undefined,
  homeVenueRow: FDStandingRow | undefined,
  awayVenueRow: FDStandingRow | undefined,
  h2hLine: string | null,
  computedFormMap: Map<number, FormResult[]>,
): AutomatedPrediction {
  const homeName = match.homeTeam.shortName || match.homeTeam.name;
  const awayName = match.awayTeam.shortName || match.awayTeam.name;
  const homeCode = (match.homeTeam.tla || homeName.slice(0, 3)).toUpperCase().slice(0, 3);
  const awayCode = (match.awayTeam.tla || awayName.slice(0, 3)).toUpperCase().slice(0, 3);

  const homeGames = Math.max(1, homeRow?.playedGames ?? 10);
  const awayGames = Math.max(1, awayRow?.playedGames ?? 10);
  const homePpg = (homeRow?.points ?? 16) / homeGames;
  const awayPpg = (awayRow?.points ?? 15) / awayGames;
  const homeGf = (homeRow?.goalsFor ?? 16) / homeGames;
  const homeGa = (homeRow?.goalsAgainst ?? 11) / homeGames;
  const awayGf = (awayRow?.goalsFor ?? 14) / awayGames;
  const awayGa = (awayRow?.goalsAgainst ?? 13) / awayGames;

  const homeForm =
    normalizeForm(homeRow?.form) ??
    buildFormFromStandings(homeRow, computedFormMap.get(match.homeTeam.id), match.homeTeam.id);
  const awayForm =
    normalizeForm(awayRow?.form) ??
    buildFormFromStandings(awayRow, computedFormMap.get(match.awayTeam.id), match.awayTeam.id);

  // Bayesian venue shrinkage blend (weighted Home-only / Away-only standings + Overall standings)
  const homeVenueGames = homeVenueRow?.playedGames ?? 0;
  const awayVenueGames = awayVenueRow?.playedGames ?? 0;
  const wHomeVenue = homeVenueGames > 0 ? Math.min(0.65, homeVenueGames / (homeVenueGames + 5)) : 0;
  const wAwayVenue = awayVenueGames > 0 ? Math.min(0.65, awayVenueGames / (awayVenueGames + 5)) : 0;

  const homeGfBlend =
    wHomeVenue * (homeVenueRow ? homeVenueRow.goalsFor / Math.max(1, homeVenueGames) : homeGf) +
    (1 - wHomeVenue) * homeGf;
  const homeGaBlend =
    wHomeVenue * (homeVenueRow ? homeVenueRow.goalsAgainst / Math.max(1, homeVenueGames) : homeGa) +
    (1 - wHomeVenue) * homeGa;
  const awayGfBlend =
    wAwayVenue * (awayVenueRow ? awayVenueRow.goalsFor / Math.max(1, awayVenueGames) : awayGf) +
    (1 - wAwayVenue) * awayGf;
  const awayGaBlend =
    wAwayVenue * (awayVenueRow ? awayVenueRow.goalsAgainst / Math.max(1, awayVenueGames) : awayGa) +
    (1 - wAwayVenue) * awayGa;

  // Exponentially weighted 5-match momentum relative to full-season baseline
  const homeFormRate = computeWeightedFormRate(homeForm);
  const awayFormRate = computeWeightedFormRate(awayForm);
  const homeSeasonRate = Math.min(1, Math.max(0, homePpg / 3));
  const awaySeasonRate = Math.min(1, Math.max(0, awayPpg / 3));

  const homeFormAttackMod = Math.min(1.16, Math.max(0.86, 1 + (homeFormRate - homeSeasonRate) * 0.24));
  const homeFormDefenseMod = Math.min(1.14, Math.max(0.88, 1 - (homeFormRate - homeSeasonRate) * 0.16));
  const awayFormAttackMod = Math.min(1.16, Math.max(0.86, 1 + (awayFormRate - awaySeasonRate) * 0.24));
  const awayFormDefenseMod = Math.min(1.14, Math.max(0.88, 1 - (awayFormRate - awaySeasonRate) * 0.16));

  // Multiplicative Poisson offensive * defensive strength normalized by European baseline (1.35 goals/side)
  const LEAGUE_BASELINE_GOALS = 1.35;
  const homeAttackIdx = (homeGfBlend / LEAGUE_BASELINE_GOALS) * homeFormAttackMod;
  const homeDefenseIdx = (homeGaBlend / LEAGUE_BASELINE_GOALS) * homeFormDefenseMod;
  const awayAttackIdx = (awayGfBlend / LEAGUE_BASELINE_GOALS) * awayFormAttackMod;
  const awayDefenseIdx = (awayGaBlend / LEAGUE_BASELINE_GOALS) * awayFormDefenseMod;

  const homeVenuePpg = homeVenueRow ? homeVenueRow.points / Math.max(1, homeVenueGames) : homePpg;
  const awayVenuePpg = awayVenueRow ? awayVenueRow.points / Math.max(1, awayVenueGames) : awayPpg;
  const homeStrength = (wHomeVenue * homeVenuePpg + (1 - wHomeVenue) * homePpg) * 0.76 + homeFormRate * 3 * 0.24;
  const awayStrength = (wAwayVenue * awayVenuePpg + (1 - wAwayVenue) * awayPpg) * 0.76 + awayFormRate * 3 * 0.24;
  const strengthGap = Math.max(-2.2, Math.min(2.2, homeStrength - awayStrength));
  const strengthFactor = Math.exp(strengthGap * 0.14);

  const rawLambdaHome = LEAGUE_BASELINE_GOALS * 1.11 * homeAttackIdx * awayDefenseIdx * Math.pow(strengthFactor, 0.35);
  const rawLambdaAway = LEAGUE_BASELINE_GOALS * 0.91 * awayAttackIdx * homeDefenseIdx / Math.pow(strengthFactor, 0.35);

  const homeXg = round1(Math.min(3.3, Math.max(0.45, rawLambdaHome)));
  const awayXg = round1(Math.min(2.9, Math.max(0.4, rawLambdaAway)));
  const totalXg = homeXg + awayXg;

  const markets = computePoissonDixonColesMarkets(homeXg, awayXg, -0.11);
  const { probHome, probDraw, probAway } = markets;

  let pickCategory: PickCategory = 'home_or_draw';
  let predictionType = 'Double chance';
  let pick = `${homeName} ou nul`;
  let rawPickProb = markets.probHomeOrDraw;

  if (probHome >= 54) {
    pickCategory = 'home_win';
    predictionType = 'Résultat du match';
    pick = `Victoire ${homeName}`;
    rawPickProb = probHome;
  } else if (probAway >= 50) {
    pickCategory = 'away_win';
    predictionType = 'Résultat du match';
    pick = `Victoire ${awayName}`;
    rawPickProb = probAway;
  } else if (markets.probHomeOrDrawOver15 >= 65 && probHome >= probAway + 6 && markets.probHomeOrDrawOver15 <= 82) {
    pickCategory = 'home_or_draw_over_1_5';
    predictionType = 'Double chance & buts';
    pick = `${homeName} ou nul & +1,5 buts`;
    rawPickProb = markets.probHomeOrDrawOver15;
  } else if (markets.probAwayOrDrawOver15 >= 63 && probAway >= probHome + 6 && markets.probAwayOrDrawOver15 <= 82) {
    pickCategory = 'away_or_draw_over_1_5';
    predictionType = 'Double chance & buts';
    pick = `${awayName} ou nul & +1,5 buts`;
    rawPickProb = markets.probAwayOrDrawOver15;
  } else if (markets.probHomeOver15 >= 62 && probHome >= 45) {
    pickCategory = 'home_over_1_5';
    predictionType = 'Buts équipe';
    pick = `${homeName} : +1,5 buts`;
    rawPickProb = markets.probHomeOver15;
  } else if (markets.probAwayOver15 >= 60 && probAway >= 43) {
    pickCategory = 'away_over_1_5';
    predictionType = 'Buts équipe';
    pick = `${awayName} : +1,5 buts`;
    rawPickProb = markets.probAwayOver15;
  } else if (markets.probOver25 >= 60) {
    pickCategory = 'over_2_5';
    predictionType = 'Nombre de buts';
    pick = 'Plus de 2,5 buts';
    rawPickProb = markets.probOver25;
  } else if (markets.probBtts >= 59) {
    pickCategory = 'btts';
    predictionType = 'Les deux équipes marquent';
    pick = 'Les deux équipes marquent';
    rawPickProb = markets.probBtts;
  } else if (markets.probUnder25 >= 62 && totalXg <= 2.15) {
    pickCategory = 'under_2_5';
    predictionType = 'Nombre de buts';
    pick = 'Moins de 2,5 buts';
    rawPickProb = markets.probUnder25;
  } else if (markets.probUnder35 >= 75 && totalXg <= 2.4) {
    pickCategory = 'under_3_5';
    predictionType = 'Nombre de buts';
    pick = 'Moins de 3,5 buts';
    rawPickProb = markets.probUnder35;
  } else if (markets.probOver15 >= 74 && totalXg >= 2.55) {
    pickCategory = 'over_1_5';
    predictionType = 'Nombre de buts';
    pick = 'Plus de 1,5 buts';
    rawPickProb = markets.probOver15;
  } else if (probAway > probHome) {
    pickCategory = 'away_or_draw';
    predictionType = 'Double chance';
    pick = `${awayName} ou nul`;
    rawPickProb = markets.probAwayOrDraw;
  }

  const winProbability = Math.min(84, Math.max(50, Math.round(rawPickProb)));
  const confidence: 'standard' | 'elevee' | 'maximale' =
    winProbability >= 68 ? 'maximale' : winProbability >= 58 ? 'elevee' : 'standard';

  const matchStatus: MatchStatus =
    match.status === 'FINISHED'
      ? 'finished'
      : match.status === 'IN_PLAY' || match.status === 'PAUSED'
      ? 'live'
      : 'upcoming';

  const homeScore = match.score?.fullTime?.home ?? null;
  const awayScore = match.score?.fullTime?.away ?? null;

  const homeRankShort = homeRow ? `${formatOrdinalFr(homeRow.position)} avec ${homeRow.points} points` : 'solide à domicile';
  const awayRankShort = awayRow ? `${formatOrdinalFr(awayRow.position)} avec ${awayRow.points} points` : 'solide en déplacement';
  const fmtAvg = (val: number) => {
    const rounded = round1(val);
    return `${rounded.toFixed(1).replace('.', ',')} ${rounded < 2 ? 'but' : 'buts'}`;
  };
  const homeAvgGf = fmtAvg(homeGfBlend);
  const awayAvgGf = fmtAvg(awayGfBlend);
  const awayAvgGa = fmtAvg(awayGaBlend);
  const variant = match.id % 2;

  let rationale = '';
  if (pickCategory === 'home_win') {
    rationale =
      variant === 0
        ? `${homeName} s’appuie sur un solide bilan chez lui (${homeRankShort}) face à ${awayName} (${awayRankShort}).`
        : `${homeName} affiche une belle dynamique récente (${homeAvgGf} par match chez lui) et part favori face à ${awayName}.`;
  } else if (pickCategory === 'away_win') {
    rationale = `${awayName} (${awayRankShort}) voyage avec efficacité et présente de meilleures garanties que ${homeName} (${homeRankShort}).`;
  } else if (pickCategory === 'home_or_draw_over_1_5') {
    rationale = `${homeName} tient la corde à domicile (${homeRankShort}) dans une affiche qui devrait voir au moins deux réalisations.`;
  } else if (pickCategory === 'away_or_draw_over_1_5') {
    rationale = `${awayName} a les armes pour éviter la défaite en déplacement dans un duel où les occasions ne devraient pas manquer.`;
  } else if (pickCategory === 'home_over_1_5') {
    rationale = `Avec ${homeAvgGf} inscrits en moyenne à la maison, l’attaque de ${homeName} a de sérieux arguments face à la défense de ${awayName}.`;
  } else if (pickCategory === 'away_over_1_5') {
    rationale = `${awayName} se montre percutant hors de ses bases (${awayAvgGf} par match) et peut trouver la faille à deux reprises.`;
  } else if (pickCategory === 'over_2_5') {
    rationale =
      variant === 0
        ? `${homeName} (${homeAvgGf} par match) et ${awayName} (${awayAvgGf} par match) jouent tous les deux vers l’avant, ce qui promet des buts.`
        : `Les deux équipes jouent vers l’avant, ce qui favorise un match ouvert et riche en buts.`;
  } else if (pickCategory === 'over_1_5') {
    rationale = `Les profils offensifs de ${homeName} et ${awayName} laissent prévoir une rencontre animée avec au moins deux buts.`;
  } else if (pickCategory === 'under_2_5') {
    rationale = `Duel serré entre deux blocs bien organisés : la solidité défensive laisse attendre moins de trois buts dans cette affiche.`;
  } else if (pickCategory === 'under_3_5') {
    rationale = `Rencontre équilibrée où aucune des deux équipes ne prend de risques excessifs, ce qui limite l’ampleur attendue du score.`;
  } else if (pickCategory === 'btts') {
    rationale = `${homeName} et ${awayName} marquent régulièrement mais encaissent aussi souvent au moins un but par rencontre.`;
  } else if (pickCategory === 'away_or_draw') {
    rationale = `${awayName} (${awayRankShort}) a assez de solidité pour ramener au moins un match nul de son déplacement chez ${homeName}.`;
  } else {
    rationale = `Devant son public, ${homeName} (${homeRankShort}) a les atouts pour éviter la défaite contre ${awayName}.`;
  }

  const countWins = (form: FormResult[]) => form.filter((r) => r === 'V').length;
  const homeWins5 = countWins(homeForm);

  const awayWins5 = countWins(awayForm);

  const factor1 = homeVenueRow
    ? `${homeName} reste solide et difficile à manœuvrer devant son public.`
    : homeRow && awayRow
    ? `${homeName} joue à domicile face à un adversaire bien identifié au classement.`
    : `${homeName} profite de l’avantage du terrain devant son public.`;

  const factor2 = awayVenueRow
    ? `${awayName} affiche un profil clair entre attaque et défense à l’extérieur.`
    : `Les deux équipes présentent des styles de jeu bien marqués cette saison.`;

  const factor3 =
    h2hLine ??
    (homeWins5 > awayWins5
      ? `${homeName} arrive avec une meilleure dynamique sur ses derniers matchs.`
      : awayWins5 > homeWins5
      ? `${awayName} affiche une forme récente plus régulière avant ce rendez-vous.`
      : `Les deux équipes restent sur des séries récentes très équilibrées.`);

  const factor4 =
    homeRow && awayRow
      ? `Au classement, ${homeName} est ${formatOrdinalFr(homeRow.position)} (${homeRow.points} pts) face à ${awayName}, ${formatOrdinalFr(awayRow.position)} (${awayRow.points} pts).`
      : homeRow
      ? `Au classement, ${homeName} occupe la ${formatOrdinalFr(homeRow.position)} place (${homeRow.points} pts).`
      : awayRow
      ? `Au classement, ${awayName} occupe la ${formatOrdinalFr(awayRow.position)} place (${awayRow.points} pts).`
      : `Au classement, les deux équipes se situent sur des dynamiques proches cette saison.`;

  const keyFactors: string[] = [factor1, factor2, factor3, factor4];
  const predId = sanitizeId(`fd_${match.id}`);

  // Store engine's per-market probability vector in memory (never exposed to Gemini)
  engineMarketScoresByMatchId.set(predId, {
    scores: {
      home_win: probHome,
      away_win: probAway,
      draw: probDraw,
      home_or_draw: markets.probHomeOrDraw,
      away_or_draw: markets.probAwayOrDraw,
      btts: markets.probBtts,
      over_2_5: markets.probOver25,
      over_1_5: markets.probOver15,
      under_2_5: markets.probUnder25,
      under_3_5: markets.probUnder35,
      home_or_draw_over_1_5: markets.probHomeOrDrawOver15,
      away_or_draw_over_1_5: markets.probAwayOrDrawOver15,
      home_over_1_5: markets.probHomeOver15,
      away_over_1_5: markets.probAwayOver15,
    },
    probHome,
    probAway,
    totalXg,
    defaultCategory: pickCategory,
  });

  return {
    id: predId,
    sport: 'football',
    leagueKey,
    league: LEAGUE_NAME_MAP[leagueKey],
    stadium: match.venue || undefined,
    homeTeam: homeName,
    awayTeam: awayName,
    homeCode,
    awayCode,
    homeCrest: match.homeTeam.crest,
    awayCrest: match.awayTeam.crest,
    homeColor: '#10B981',
    awayColor: '#38BDF8',
    homeForm,
    awayForm,
    homeExpectedGoals: homeXg,
    awayExpectedGoals: awayXg,
    probHome,
    probDraw,
    probAway,
    kickoffLabel: formatFrenchKickoff(match.utcDate),
    kickoffAt: match.utcDate,
    predictionType,
    pick,
    pickCategory,
    winProbability: Math.min(84, Math.max(50, Math.round(winProbability))),
    engineScore: Math.min(84, Math.max(50, Math.round(winProbability))),
    geminiScore: null,
    aiModel: null,
    confidence,
    tier: 'pro',
    rationale,
    keyFactors,
    status: 'upcoming',
    matchStatus: 'upcoming',
    homeScore: null,
    awayScore: null,
    dataSource: 'live',
    generatedAt: new Date().toISOString(),
  };
}

type BatchEnrichOutcome = 'ok' | 'rate_limited' | 'error' | 'unavailable';

async function enrichGeminiBatch(
  batch: AutomatedPrediction[],
  standingsByMatchId: Map<string, { homeSummary: string; awaySummary: string }>,
  modelId: AiModelId,
): Promise<BatchEnrichOutcome> {
  if (
    !process.env.GEMINI_API_KEY ||
    batch.length === 0 ||
    Date.now() < (geminiModelCooldownUntil.get(modelId) ?? 0)
  ) {
    return 'unavailable';
  }

  const matchBriefs = batch.map((p) => {
    const info = standingsByMatchId.get(p.id);
    const h2hLine = p.keyFactors.find((f) => isH2HFactor(f));
    const engineBundle = engineMarketScoresByMatchId.get(p.id);
    const candidates = engineBundle
      ? buildBalancedCandidates(
          engineBundle.scores,
          engineBundle.probHome,
          engineBundle.probAway,
          engineBundle.totalXg,
          engineBundle.defaultCategory,
        )
      : ([p.pickCategory || 'home_or_draw', 'over_2_5', 'btts'] as PickCategory[]);
    const candidateDesc = candidates
      .map((c) => `${c} ("${formatCanonicalPick(c, p.homeTeam, p.awayTeam, c)}")`)
      .join(', ');
    const statsText = info
      ? `${p.homeTeam} (${info.homeSummary}) vs ${p.awayTeam} (${info.awaySummary})`
      : `${p.homeTeam} (forme ${p.homeForm.join('-')}) vs ${p.awayTeam} (forme ${p.awayForm.join('-')})`;
    return `- id: "${p.id}" | ${p.league} | ${statsText}${h2hLine ? ` | Face-à-face: ${h2hLine}` : ''} | Options à évaluer (sans chiffre): [${candidateDesc}]`;
  });

  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: modelId,
        store: false,
        generation_config: { thinking_level: 'low' },
        system_instruction:
          'Tu es un analyste football francophone pour CoteMaître. Pour chaque match, on te fournit les statistiques réelles et les 5 meilleures options de pari candidates (sans note chiffrée). Évalue INDÉPENDAMMENT la probabilité réaliste (entier entre 35 et 85) de chaque option exacte, avec pour chacune 1 phrase courte et directe (120 caractères max, sans chiffre de pourcentage, sans cote, sans jargon). Rédige aussi "keyFactors" : exactement 3 points courts et lisibles (1 seule phrase concise de 60 à 120 caractères par point), centrés sur le jeu, la dynamique et les forces/faiblesses des équipes, SANS aligner de chiffres ni de statistiques lourdes.',
        input: `Voici les matchs, leur contexte et les 5 options candidates à noter indépendamment :\n${matchBriefs.join('\n')}\n\nPour chaque id exact ci-dessus, renvoie :\n- optionScores : un tableau couvrant TOUTES les options listées, avec { pickCategory, probability (entier entre 35 et 85), rationale (1 phrase courte et claire de 120 caractères max justifiant cette option, sans pourcentage ni jargon) }\n- keyFactors : 3 points courts d’une seule phrase chacun (1er sur l’équipe à domicile, 2e sur l’équipe à l’extérieur, 3e sur la dynamique ou l’historique récent), sans surcharge numérique.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              analyses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    optionScores: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          pickCategory: {
                            type: 'string',
                            enum: [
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
                            ],
                          },
                          probability: { type: 'number' },
                          rationale: { type: 'string' },
                        },
                        required: ['pickCategory', 'probability', 'rationale'],
                      },
                    },
                    keyFactors: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['id', 'optionScores', 'keyFactors'],
                },
              },
            },
            required: ['analyses'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini timeout')), GEMINI_TIMEOUT_MS),
      ),
    ]);

    const parsed = JSON.parse(interaction.output_text || '{"analyses":[]}') as {
      analyses?: Array<{
        id?: string;
        optionScores?: Array<{
          pickCategory?: PickCategory;
          probability?: number;
          rationale?: string;
        }>;
        keyFactors?: string[];
      }>;
    };
    const allowedPickCategories = new Set<PickCategory>([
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
    const matchById = new Map(batch.map((p) => [p.id, p]));
    const validEntries = new Map<string, GeminiEnrichmentEntry>();
    const fetchedAt = Date.now();
    for (const item of parsed.analyses || []) {
      if (!item.id || !Array.isArray(item.optionScores) || item.optionScores.length === 0) continue;
      const existing = geminiCache.get(item.id);
      const sourceMatch = matchById.get(item.id);
      const itemKickoff = sourceMatch?.kickoffAt;
      if (isGeminiEntryStillLocked(existing, itemKickoff)) continue;

      const marketScores: Partial<Record<PickCategory, number>> = {};
      const rationalesByPick: Partial<Record<PickCategory, string>> = {};
      for (const opt of item.optionScores) {
        if (!opt.pickCategory || !allowedPickCategories.has(opt.pickCategory)) continue;
        const pNum = Number(opt.probability);
        if (!Number.isFinite(pNum)) continue;
        marketScores[opt.pickCategory] = Math.min(90, Math.max(25, Math.round(pNum)));
        if (opt.rationale && opt.rationale.trim().length > 0) {
          rationalesByPick[opt.pickCategory] = normalizeAiSentence(
            opt.rationale,
            sourceMatch?.rationale || String(opt.rationale),
            210,
          );
        }
      }

      if (Object.keys(marketScores).length === 0) continue;

      // Determine winning fused pick immediately using engine + Gemini matrices
      const engineBundle = engineMarketScoresByMatchId.get(item.id);
      let pickCat: PickCategory =
        (Object.keys(marketScores)[0] as PickCategory) ||
        sourceMatch?.pickCategory ||
        'home_or_draw';
      let winProb = clampFusionScore(marketScores[pickCat] ?? 60);
      let engineScoreVal = clampFusionScore(sourceMatch?.engineScore ?? winProb);
      let geminiScoreVal = winProb;

      if (engineBundle) {
        const fusedMap: Partial<Record<PickCategory, number>> = {};
        for (const [catKey, gVal] of Object.entries(marketScores) as Array<[PickCategory, number | undefined]>) {
          const eVal = engineBundle.scores[catKey];
          if (typeof eVal === 'number' && typeof gVal === 'number') {
            fusedMap[catKey] = Math.round((clampFusionScore(eVal) + clampFusionScore(gVal)) / 2);
          }
        }
        if (Object.keys(fusedMap).length > 0) {
          pickCat = selectFusedMarketPick(
            fusedMap,
            engineBundle.probHome,
            engineBundle.probAway,
            engineBundle.totalXg,
            engineBundle.defaultCategory,
          );
          engineScoreVal = clampFusionScore(engineBundle.scores[pickCat]);
          geminiScoreVal = clampFusionScore(marketScores[pickCat] ?? engineScoreVal);
          winProb = Math.round((engineScoreVal + geminiScoreVal) / 2);
        }
      }

      const bestRationale =
        rationalesByPick[pickCat] ||
        Object.values(rationalesByPick)[0] ||
        sourceMatch?.rationale ||
        'Analyse fondée sur les statistiques officielles et la dynamique récente des deux équipes.';

      const entry: GeminiEnrichmentEntry = {
        fetchedAt,
        kickoffAt: itemKickoff,
        aiModel: modelId,
        predictionType: formatCanonicalPredictionType(pickCat).slice(0, 80),
        pick: sourceMatch
          ? formatCanonicalPick(pickCat, sourceMatch.homeTeam, sourceMatch.awayTeam, '').slice(0, 120)
          : formatCanonicalPredictionType(pickCat).slice(0, 120),
        pickCategory: pickCat,
        winProbability: winProb,
        engineScore: engineScoreVal,
        geminiScore: geminiScoreVal,
        confidence: winProb >= 68 ? 'maximale' : winProb >= 58 ? 'elevee' : 'standard',
        rationale: normalizeAiSentence(bestRationale, sourceMatch?.rationale || bestRationale, 210),
        keyFactors: Array.isArray(item.keyFactors)
          ? item.keyFactors
              .filter((f) => typeof f === 'string' && f.trim().length > 0)
              .slice(0, 3)
              .map((f, idx) =>
                normalizeAiSentence(f, sourceMatch?.keyFactors[idx] ?? f, 150),
              )
          : [],
        marketScores,
        rationalesByPick,
      };
      geminiCache.set(item.id, entry);
      validEntries.set(item.id, entry);
    }

    if (validEntries.size === 0) {
      geminiModelCooldownUntil.set(modelId, Date.now() + GEMINI_ERROR_COOLDOWN_MS);
      return 'error';
    }
    saveGeminiDiskCache();

    // Merge into the latest cachedSlate (only for newly enriched matches; already locked entries stay untouched)
    cachedSlate = enforceSingleFreeMostProbable(
      cachedSlate.map((pred) => {
        const entry = validEntries.get(pred.id);
        return entry ? applyGeminiEntry(pred, entry) : pred;
      }),
    );
    recordUpcomingPredictionsToHistory(cachedSlate);
    saveDiskCache(cachedSlate, cachedSlateTimestamp);
    return 'ok';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('Rate limit') ||
      msg.toLowerCase().includes('quota')
    ) {
      geminiModelCooldownUntil.set(modelId, Date.now() + GEMINI_COOLDOWN_MS);
      console.warn(`${modelId} rate-limited; falling back to next priority Gemini model.`);
      return 'rate_limited';
    }
    geminiModelCooldownUntil.set(modelId, Date.now() + GEMINI_ERROR_COOLDOWN_MS);
    console.warn(`${modelId} batch enrichment skipped (${msg}); trying next priority model.`);
    return 'error';
  }
}

function scheduleGeminiEnrichment(
  standingsByMatchId: Map<string, { homeSummary: string; awaySummary: string }>,
): void {
  if (
    geminiEnrichmentActive ||
    !process.env.GEMINI_API_KEY ||
    getNextAvailableGeminiModel() === null
  ) {
    return;
  }

  const pending = [...cachedSlate]
    .filter((p) => {
      if (p.dataSource !== 'live') return false;
      const cached = geminiCache.get(p.id);
      return !isGeminiEntryStillLocked(cached, p.kickoffAt);
    })
    .sort((a, b) => {
      if (a.tier === 'free' && b.tier !== 'free') return -1;
      if (a.tier !== 'free' && b.tier === 'free') return 1;
      return b.winProbability - a.winProbability;
    });

  if (pending.length === 0) return;

  geminiEnrichmentActive = true;
  void (async () => {
    try {
      for (let batchIdx = 0; batchIdx < GEMINI_MAX_BATCHES_PER_RUN; batchIdx++) {
        // Always slice strictly from matches not yet handled by any earlier model
        const unenriched = pending.filter(
          (p) => !isGeminiEntryStillLocked(geminiCache.get(p.id), p.kickoffAt),
        );
        const batch = unenriched.slice(0, GEMINI_BATCH_SIZE);
        if (batch.length === 0) break;

        let batchSucceeded = false;
        let modelId = getNextAvailableGeminiModel();
        while (modelId !== null) {
          const outcome = await enrichGeminiBatch(batch, standingsByMatchId, modelId);
          if (outcome === 'ok') {
            batchSucceeded = true;
            break;
          }
          modelId = getNextAvailableGeminiModel();
        }

        if (!batchSucceeded) break;
        // Gentle pause between batches
        if (unenriched.length > GEMINI_BATCH_SIZE) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    } finally {
      geminiEnrichmentActive = false;
    }
  })();
}

async function fetchLiveFootballDataSlate(): Promise<{
  predictions: AutomatedPrediction[];
  source: 'live' | 'sample';
}> {
  const token = process.env.FOOTBALL_DATA_API_KEY?.trim();
  if (!token) {
    return { predictions: enforceSingleFreeMostProbable(INITIAL_SLATE), source: 'sample' };
  }

  const now = new Date();
  const dateFrom = new Date(now);
  const dateTo = new Date(now);
  dateTo.setUTCDate(now.getUTCDate() + 7);
  // Football-Data v4 enforces <= 10-day window per /matches request
  const historyFrom = new Date(now);
  historyFrom.setUTCDate(now.getUTCDate() - 9);
  const historyTo = new Date(now);

  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const codes = Object.values(LEAGUE_TO_FD_CODE).join(',');

  let matchesData: { matches?: FDMatch[] };
  try {
    matchesData = await fdGet<{ matches?: FDMatch[] }>(
      `/matches?competitions=${codes}&dateFrom=${fmt(dateFrom)}&dateTo=${fmt(dateTo)}`,
      token,
    );
  } catch (err) {
    console.error('Football-Data matches fetch failed:', err);
    return { predictions: cachedSlate, source: cachedSlate[0]?.dataSource === 'live' ? 'live' : 'sample' };
  }

  // Strictly keep upcoming fixtures inside the next 7 days (168h rolling window)
  const nowMs = Date.now();
  const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const selected = (matchesData.matches || [])
    .filter((m) => {
      if (!FD_CODE_TO_LEAGUE[m.competition?.code] || !m.homeTeam?.id || !m.awayTeam?.id) return false;
      if (m.status !== 'SCHEDULED' && m.status !== 'TIMED') return false;
      const t = new Date(m.utcDate).getTime();
      return t > nowMs && t <= sevenDaysMs;
    })
    .sort((a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime());

  if (selected.length === 0) {
    return { predictions: cachedSlate, source: cachedSlate[0]?.dataSource === 'live' ? 'live' : 'sample' };
  }

  // Fetch recent finished matches (last 9 days) solely to build the 5-match form strip
  let recentFinished: FDMatch[] = [];
  try {
    const historyData = await fdGet<{ matches?: FDMatch[] }>(
      `/matches?competitions=${codes}&status=FINISHED&dateFrom=${fmt(historyFrom)}&dateTo=${fmt(historyTo)}`,
      token,
    );
    recentFinished = historyData.matches || [];
  } catch (err) {
    console.warn('Recent form history fetch skipped:', err);
  }
  const computedFormMap = buildTeamFormMap(recentFinished);
  reconcileHistoryWithFinishedMatches(recentFinished);

  const neededCodes = Array.from(new Set(selected.map((m) => m.competition.code)));
  const standingsByCode = new Map<string, StandingsBundle>();
  for (let i = 0; i < neededCodes.length; i++) {
    const code = neededCodes[i];
    if (i > 0) await new Promise((r) => setTimeout(r, 220));
    standingsByCode.set(code, await getStandingsForCode(code, token));
  }

  const standingsSummaryMap = new Map<string, { homeSummary: string; awaySummary: string }>();
  const basePredictions = selected.map((m) => {
    const leagueKey = FD_CODE_TO_LEAGUE[m.competition.code];
    const bundle = standingsByCode.get(m.competition.code);
    const homeRow = bundle?.total.get(m.homeTeam.id);
    const awayRow = bundle?.total.get(m.awayTeam.id);
    const homeVenueRow = bundle?.home.get(m.homeTeam.id);
    const awayVenueRow = bundle?.away.get(m.awayTeam.id);
    const cachedH2H = h2hCache.get(h2hPairKey(m.homeTeam.id, m.awayTeam.id))?.summaryLine ?? null;
    const pred = buildStatisticalPrediction(
      m,
      leagueKey,
      homeRow,
      awayRow,
      homeVenueRow,
      awayVenueRow,
      cachedH2H,
      computedFormMap,
    );
    kickoffMsById.set(pred.id, new Date(m.utcDate).getTime());
    const homeVenueDesc = homeVenueRow
      ? `domicile ${homeVenueRow.won}V-${homeVenueRow.draw}N-${homeVenueRow.lost}D (${homeVenueRow.goalsFor}:${homeVenueRow.goalsAgainst})`
      : '';
    const awayVenueDesc = awayVenueRow
      ? `extérieur ${awayVenueRow.won}V-${awayVenueRow.draw}N-${awayVenueRow.lost}D (${awayVenueRow.goalsFor}:${awayVenueRow.goalsAgainst})`
      : '';
    standingsSummaryMap.set(pred.id, {
      homeSummary: homeRow
        ? `${formatOrdinalFr(homeRow.position)}, ${homeRow.points} pts, ${homeRow.goalsFor}:${homeRow.goalsAgainst} buts${homeVenueDesc ? `, ${homeVenueDesc}` : ''}, forme ${pred.homeForm.join('-')}${cachedH2H ? ` | ${cachedH2H}` : ''}`
        : `forme ${pred.homeForm.join('-')}`,
      awaySummary: awayRow
        ? `${formatOrdinalFr(awayRow.position)}, ${awayRow.points} pts, ${awayRow.goalsFor}:${awayRow.goalsAgainst} buts${awayVenueDesc ? `, ${awayVenueDesc}` : ''}, forme ${pred.awayForm.join('-')}`
        : `forme ${pred.awayForm.join('-')}`,
    });
    lastStandingsSummaryByMatchId.set(pred.id, standingsSummaryMap.get(pred.id)!);

    // Apply locked Gemini prediction immediately and keep it frozen until kickoff
    const cachedGemini = geminiCache.get(pred.id);
    if (isGeminiEntryStillLocked(cachedGemini, pred.kickoffAt) && cachedGemini) {
      if (!cachedGemini.kickoffAt && pred.kickoffAt) {
        cachedGemini.kickoffAt = pred.kickoffAt;
        saveGeminiDiskCache();
      }
      return applyGeminiEntry(pred, cachedGemini);
    }
    return pred;
  });

  await recoverDailyFreeFromFirestore();
  const finalized = enforceSingleFreeMostProbable(basePredictions);
  cachedSlate = finalized;
  cachedSlateTimestamp = Date.now();
  cachedSlateDayKey = parisDateKey(new Date());
  recordUpcomingPredictionsToHistory(cachedSlate);
  saveDiskCache(cachedSlate, cachedSlateTimestamp);

  // Enrich head-to-head match history gently for top featured fixtures (1 call every 7s)
  if (!h2hEnrichmentActive) {
    h2hEnrichmentActive = true;
    void (async () => {
      try {
        const freeId = cachedSlate.find((p) => p.tier === 'free')?.id;
        const ordered = [...selected]
          .sort((a, b) => (sanitizeId(`fd_${b.id}`) === freeId ? 1 : 0) - (sanitizeId(`fd_${a.id}`) === freeId ? 1 : 0))
          .slice(0, 12);
        for (const m of ordered) {
          const pairKey = h2hPairKey(m.homeTeam.id, m.awayTeam.id);
          const existing = h2hCache.get(pairKey);
          if (existing && Date.now() - existing.fetchedAt < H2H_CACHE_TTL_MS) continue;
          await new Promise((r) => setTimeout(r, 7000));
          const line = await fetchH2HLineForMatch(m, token);
          if (line) {
            const predId = sanitizeId(`fd_${m.id}`);
            cachedSlate = cachedSlate.map((p) => {
              if (p.id !== predId) return p;
              const standingsBullet = p.keyFactors.find((f) => isStandingsFactor(f));
              const core = p.keyFactors.filter((f) => !isStandingsFactor(f)).slice(0, 2);
              const nextFactors = standingsBullet ? [...core, line, standingsBullet] : [...core, line];
              return { ...p, keyFactors: nextFactors };
            });
            // Persist real H2H line into the cached Gemini record without dropping standings
            const lockedEntry = geminiCache.get(predId);
            if (lockedEntry && !lockedEntry.keyFactors.some((f) => isH2HFactor(f))) {
              const standingsBullet = lockedEntry.keyFactors.find((f) => isStandingsFactor(f));
              const core = lockedEntry.keyFactors.filter((f) => !isStandingsFactor(f)).slice(0, 2);
              lockedEntry.keyFactors = standingsBullet
                ? [...core, line, standingsBullet]
                : [...core, line];
              geminiCache.set(predId, lockedEntry);
              saveGeminiDiskCache();
            }
            saveDiskCache(cachedSlate, cachedSlateTimestamp);
          }
        }
      } finally {
        h2hEnrichmentActive = false;
      }
    })();
  }

  // Enrich all un-cached upcoming matches in batches (persisted per match ID to protect quota)
  scheduleGeminiEnrichment(lastStandingsSummaryByMatchId);

  return { predictions: finalized, source: 'live' };
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasFootballDataKey: Boolean(process.env.FOOTBALL_DATA_API_KEY?.trim()),
    hasTelegramBotToken: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  });
});

app.post('/api/telegram/verify', (req, res) => {
  const initData = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  if (!initData) {
    res.status(400).json({ ok: false, verified: false, error: 'Missing initData' });
    return;
  }

  const check = verifyTelegramInitData(initData);
  if (check.status === 'unconfigured') {
    res.json({ ok: true, verified: false, configured: false, user: check.parsedUser });
    return;
  }
  if (check.status === 'invalid') {
    res.status(401).json({ ok: false, verified: false, configured: true });
    return;
  }
  res.json({
    ok: true,
    verified: true,
    configured: true,
    user: {
      id: check.user.id,
      first_name: check.user.firstName,
      last_name: check.user.lastName,
      username: check.user.username,
    },
  });
});

function parseReferralCode(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^ref_([1-9][0-9]{1,19})$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildTelegramReferralStatus(record: TelegramUserRecord, botUsername: string | null) {
  const referrals = Array.from(telegramUsers.values())
    .filter((u) => u.referredByUid === record.uid)
    .sort((a, b) => {
      const ta = new Date(a.referralJoinedAt || a.createdAt).getTime() || 0;
      const tb = new Date(b.referralJoinedAt || b.createdAt).getTime() || 0;
      return tb - ta;
    })
    .slice(0, 50)
    .map((u) => ({
      uid: u.uid,
      displayName: u.displayName,
      telegramUsername: u.telegramUsername,
      joinedAt: u.referralJoinedAt || u.createdAt,
      paid: Boolean(u.referralPaidCounted),
      paidAt: u.referralPaidAt || null,
    }));

  return {
    referralCode: `ref_${record.telegramId}`,
    botUsername,
    cycleCount: Math.max(0, Math.min(TELEGRAM_REFERRAL_TARGET - 1, record.referralCyclePaidCount ?? 0)),
    cycleTarget: TELEGRAM_REFERRAL_TARGET,
    totalInvited: referrals.length,
    totalPaidReferrals: record.totalPaidReferrals ?? 0,
    availableProRewards: record.availableProRewards ?? 0,
    claimedProRewards: record.claimedProRewards ?? 0,
    referrals,
  };
}

function creditReferrerForPaidSubscription(invitee: TelegramUserRecord, nowIso: string): boolean {
  if (!invitee.referredByUid || invitee.referralPaidCounted) return false;
  if (invitee.referredByUid === invitee.uid) return false;
  const rawReferrer = telegramUsers.get(invitee.referredByUid);
  if (!rawReferrer) return false;

  const { record: referrer, proExpiredNow } = normalizeTelegramUserRecord(rawReferrer);
  if (proExpiredNow) {
    notifyTelegramProExpired(referrer);
  }
  const nextCycleTotal = (referrer.referralCyclePaidCount ?? 0) + 1;
  const earnedPasses = Math.floor(nextCycleTotal / TELEGRAM_REFERRAL_TARGET);
  const remainder = nextCycleTotal % TELEGRAM_REFERRAL_TARGET;

  const updatedReferrer: TelegramUserRecord = {
    ...referrer,
    referralCyclePaidCount: remainder,
    totalPaidReferrals: (referrer.totalPaidReferrals ?? 0) + 1,
    availableProRewards: (referrer.availableProRewards ?? 0) + earnedPasses,
    updatedAt: nowIso,
  };
  telegramUsers.set(updatedReferrer.uid, updatedReferrer);

  invitee.referralPaidCounted = true;
  invitee.referralPaidAt = nowIso;

  if (earnedPasses > 0) {
    const text =
      `🏆 Félicitations ! ${invitee.displayName} vient de s’abonner.\n\n` +
      'Tu viens d’atteindre 5/5 filleuls abonnés et de débloquer 1 mois Pro gratuit !\n\n' +
      'Active-le quand tu veux depuis ton espace Parrainage :';
    void sendTelegramBotMessage(
      updatedReferrer.telegramId,
      text,
      'Activer mon mois Pro',
      'tab_parrainage',
    );
  } else {
    const remaining = TELEGRAM_REFERRAL_TARGET - remainder;
    const text =
      `✅ ${invitee.displayName} vient de prendre un abonnement CoteMaître !\n\n` +
      `Progression de ton cycle : ${remainder}/${TELEGRAM_REFERRAL_TARGET}.\n` +
      `Encore ${remaining} abonné${remaining > 1 ? 's' : ''} pour débloquer ton mois Pro offert.`;
    void sendTelegramBotMessage(
      updatedReferrer.telegramId,
      text,
      'Voir mon parrainage',
      'tab_parrainage',
    );
  }

  return true;
}

app.post('/api/telegram/auth', (req, res) => {
  getPreferredPublicOrigin(req);
  const initData = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  if (!initData) {
    res.status(400).json({ error: 'Données Telegram manquantes.' });
    return;
  }

  const check = verifyTelegramInitData(initData);
  if (check.status === 'unconfigured') {
    res.status(503).json({
      code: 'telegram_bot_unconfigured',
      error: 'Le jeton du bot Telegram (TELEGRAM_BOT_TOKEN) n’est pas encore configuré sur le serveur.',
    });
    return;
  }
  if (check.status === 'invalid') {
    res.status(401).json({
      code: 'telegram_invalid_init_data',
      error: 'Session Telegram invalide ou expirée. Fermez puis rouvrez la Mini App.',
    });
    return;
  }

  const uid = `tg_${check.user.id}`;
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const existing = telegramUsers.get(uid);

  const referrerTgId =
    parseReferralCode(check.startParam) ?? parseReferralCode(req.body?.startParam);
  const candidateReferrerUid =
    referrerTgId && referrerTgId !== check.user.id && telegramUsers.has(`tg_${referrerTgId}`)
      ? `tg_${referrerTgId}`
      : null;

  let newlyAttributedReferrerUid: string | null = null;
  let record: TelegramUserRecord;
  if (existing) {
    const canAttachReferrer =
      !existing.referredByUid &&
      !existing.referralPaidCounted &&
      !existing.hasUsedIntroOffer &&
      Boolean(candidateReferrerUid);
    if (canAttachReferrer && candidateReferrerUid) {
      newlyAttributedReferrerUid = candidateReferrerUid;
    }
    const normalized = normalizeTelegramUserRecord({
      ...existing,
      displayName: check.user.displayName,
      telegramUsername: check.user.username,
      referredByUid: existing.referredByUid ?? (canAttachReferrer ? candidateReferrerUid : null),
      referralJoinedAt:
        existing.referralJoinedAt ?? (canAttachReferrer ? nowIso : null),
      updatedAt: nowIso,
    });
    record = normalized.record;
    if (normalized.proExpiredNow) {
      notifyTelegramProExpired(record);
    }
  } else {
    newlyAttributedReferrerUid = candidateReferrerUid;
    record = {
      uid,
      telegramId: check.user.id,
      telegramUsername: check.user.username,
      displayName: check.user.displayName,
      email: '',
      plan: 'free',
      dailyAiCount: 0,
      lastAiResetDay: today,
      bankroll: 500,
      unitSize: 10,
      authProvider: 'telegram',
      hasUsedIntroOffer: false,
      subscriptionEndsAt: null,
      referredByUid: candidateReferrerUid,
      referralJoinedAt: candidateReferrerUid ? nowIso : null,
      referralPaidCounted: false,
      referralPaidAt: null,
      referralCyclePaidCount: 0,
      totalPaidReferrals: 0,
      availableProRewards: 0,
      claimedProRewards: 0,
      notificationsEnabled: true,
      lastDailyNotifiedDay: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  telegramUsers.set(uid, record);
  saveTelegramUsersToDisk();

  if (newlyAttributedReferrerUid) {
    const referrer = telegramUsers.get(newlyAttributedReferrerUid);
    if (referrer) {
      const text =
        `🎉 ${record.displayName} vient de rejoindre CoteMaître via ton lien !\n\n` +
        'Dès qu’il passe au Pass Pro, ton compteur de parrainage avance (+1 vers ton mois Pro gratuit).';
      void sendTelegramBotMessage(
        referrer.telegramId,
        text,
        'Voir mon parrainage',
        'tab_parrainage',
      );
    }
  }

  const token = issueTelegramSessionToken(uid, check.user.id);
  res.json({ token, profile: record });
});

app.get('/api/telegram/me', (req, res) => {
  getPreferredPublicOrigin(req);
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }
  res.json({ profile: record });
});

app.post('/api/telegram/plan', (req, res) => {
  getPreferredPublicOrigin(req);
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }
  const requestedPlan = req.body?.plan;
  if (requestedPlan !== 'free' && requestedPlan !== 'pro' && requestedPlan !== 'elite') {
    res.status(400).json({ error: 'Offre invalide.' });
    return;
  }

  const nextPlan: 'free' | 'pro' = requestedPlan === 'free' ? 'free' : 'pro';
  const nowIso = new Date().toISOString();
  const nextEndsAt =
    nextPlan === 'pro'
      ? new Date(Date.now() + TELEGRAM_SUBSCRIPTION_PERIOD_MS).toISOString()
      : null;

  const updated: TelegramUserRecord = {
    ...record,
    plan: nextPlan,
    hasUsedIntroOffer: record.hasUsedIntroOffer || nextPlan === 'pro',
    subscriptionEndsAt: nextEndsAt,
    updatedAt: nowIso,
  };
  if (nextPlan === 'pro') {
    creditReferrerForPaidSubscription(updated, nowIso);
  }
  telegramUsers.set(updated.uid, updated);
  saveTelegramUsersToDisk();

  if (nextPlan === 'pro' && nextEndsAt) {
    const expiryStr = formatParisDateFr(nextEndsAt);
    const text =
      `⚡ Ton Pass Pro CoteMaître est activé jusqu’au ${expiryStr} !\n\n` +
      'Tous les pronostics, scores exacts et analyses IA sont désormais débloqués.';
    void sendTelegramBotMessage(updated.telegramId, text, 'Ouvrir CoteMaître');
  }

  res.json({ profile: updated });
});

app.get('/api/telegram/referral', async (req, res) => {
  getPreferredPublicOrigin(req);
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }
  const botUsername = await resolveTelegramBotUsername();
  res.json(buildTelegramReferralStatus(record, botUsername));
});

app.post('/api/telegram/referral/activate', async (req, res) => {
  getPreferredPublicOrigin(req);
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }

  const available = record.availableProRewards ?? 0;
  if (available <= 0) {
    res.status(400).json({
      error: 'Aucun mois Pro gratuit disponible pour le moment. Invitez 5 abonnés payants pour en débloquer un.',
    });
    return;
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const currentEndsMs =
    record.plan === 'pro' && record.subscriptionEndsAt
      ? new Date(record.subscriptionEndsAt).getTime()
      : 0;
  const baseMs = Number.isFinite(currentEndsMs) && currentEndsMs > nowMs ? currentEndsMs : nowMs;
  const nextEndsAt = new Date(baseMs + TELEGRAM_SUBSCRIPTION_PERIOD_MS).toISOString();

  const updated: TelegramUserRecord = {
    ...record,
    plan: 'pro',
    hasUsedIntroOffer: true,
    subscriptionEndsAt: nextEndsAt,
    availableProRewards: available - 1,
    claimedProRewards: (record.claimedProRewards ?? 0) + 1,
    updatedAt: nowIso,
  };
  telegramUsers.set(updated.uid, updated);
  saveTelegramUsersToDisk();

  const expiryStr = formatParisDateFr(nextEndsAt);
  const text =
    `🎁 Ton mois Pro gratuit est activé jusqu’au ${expiryStr} !\n\n` +
    'Profite de tous les pronostics et analyses IA CoteMaître en illimité.';
  void sendTelegramBotMessage(updated.telegramId, text, 'Ouvrir CoteMaître');

  const botUsername = await resolveTelegramBotUsername();
  res.json({
    profile: updated,
    referral: buildTelegramReferralStatus(updated, botUsername),
  });
});

app.post('/api/telegram/bankroll', (req, res) => {
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }
  const rawBankroll = Number(req.body?.bankroll);
  const rawUnit = Number(req.body?.unitSize);
  if (!Number.isFinite(rawBankroll) || !Number.isFinite(rawUnit)) {
    res.status(400).json({ error: 'Paramètres invalides.' });
    return;
  }

  const updated: TelegramUserRecord = {
    ...record,
    bankroll: Math.min(10_000_000, Math.max(0, Math.round(rawBankroll * 100) / 100)),
    unitSize: Math.min(100_000, Math.max(1, Math.round(rawUnit * 100) / 100)),
    updatedAt: new Date().toISOString(),
  };
  telegramUsers.set(updated.uid, updated);
  saveTelegramUsersToDisk();
  res.json({ profile: updated });
});

app.post('/api/telegram/webhook', async (req, res) => {
  getPreferredPublicOrigin(req);
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const expectedSecret = getTelegramWebhookSecret();
  if (!botToken || !expectedSecret) {
    res.status(503).json({ error: 'Telegram bot non configuré.' });
    return;
  }

  const headerRaw = req.headers['x-telegram-bot-api-secret-token'];
  const incomingSecret = typeof headerRaw === 'string' ? headerRaw.trim() : '';
  const a = Buffer.from(incomingSecret, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (!incomingSecret || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const message = req.body?.message as
    | {
        text?: unknown;
        chat?: { id?: unknown; type?: unknown };
        from?: { first_name?: unknown };
      }
    | undefined;

  const chatId = message?.chat?.id;
  const chatType = message?.chat?.type;
  const rawText = typeof message?.text === 'string' ? message.text.trim() : '';

  if (typeof chatId !== 'number' || !Number.isSafeInteger(chatId) || chatType !== 'private' || !rawText) {
    res.json({ ok: true });
    return;
  }

  const commandToken = rawText.startsWith('/')
    ? rawText.split(/\s+/)[0].toLowerCase().split('@')[0]
    : '';
  const isStart = commandToken === '/start';
  const isStop = commandToken === '/stop';
  const isNotif = commandToken === '/notif' || commandToken === '/alertes';
  const isPlainMessage = !rawText.startsWith('/');

  if (isStop) {
    const uid = `tg_${chatId}`;
    const existing = telegramUsers.get(uid);
    if (existing) {
      telegramUsers.set(uid, {
        ...existing,
        notificationsEnabled: false,
        updatedAt: new Date().toISOString(),
      });
      saveTelegramUsersToDisk();
    }
    await sendTelegramBotMessage(
      chatId,
      '🔕 Les alertes quotidiennes sont désactivées.\n\nEnvoie /notif à tout moment pour les réactiver, ou ouvre directement l’application :',
      'Ouvrir CoteMaître',
    );
    res.json({ ok: true });
    return;
  }

  if (isNotif) {
    const uid = `tg_${chatId}`;
    const existing = telegramUsers.get(uid);
    if (existing) {
      telegramUsers.set(uid, {
        ...existing,
        notificationsEnabled: true,
        updatedAt: new Date().toISOString(),
      });
      saveTelegramUsersToDisk();
    }
    await sendTelegramBotMessage(
      chatId,
      '🔔 Les alertes quotidiennes sont activées !\n\nTu recevras chaque jour le pronostic gratuit et tes infos de parrainage directement ici :',
      'Ouvrir CoteMaître',
    );
    res.json({ ok: true });
    return;
  }

  if (isStart || isPlainMessage) {
    const startArg = isStart ? rawText.split(/\s+/).slice(1).join(' ').trim() : '';
    const validStartRef = /^ref_[1-9][0-9]{1,19}$/.test(startArg) ? startArg : undefined;

    const firstName =
      typeof message?.from?.first_name === 'string' ? message.from.first_name.trim().slice(0, 40) : '';
    const greeting = firstName ? `Bienvenue ${firstName} sur CoteMaître !` : 'Bienvenue sur CoteMaître !';
    const welcomeText = `${greeting}\n\nRetrouve chaque jour 1 pronostic foot offert et nos meilleures analyses sur les 6 plus grands championnats européens.\n\nAppuie sur le bouton ci-dessous pour ouvrir l’application :`;

    await sendTelegramBotMessage(chatId, welcomeText, 'Ouvrir CoteMaître', validStartRef);
  }

  res.json({ ok: true });
});

app.post('/api/telegram/quota', (req, res) => {
  const record = verifyTelegramBearerToken(req.headers.authorization);
  if (!record) {
    res.status(401).json({ error: 'Session Telegram expirée.' });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const currentCount = record.lastAiResetDay === today ? record.dailyAiCount : 0;
  if (record.plan === 'free' && currentCount >= 3) {
    res.json({ allowed: false, profile: record });
    return;
  }
  const updated: TelegramUserRecord = {
    ...record,
    dailyAiCount: currentCount + 1,
    lastAiResetDay: today,
    updatedAt: new Date().toISOString(),
  };
  telegramUsers.set(updated.uid, updated);
  saveTelegramUsersToDisk();
  res.json({ allowed: true, profile: updated });
});

app.get('/api/crest', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).end();
    return;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'crests.football-data.org') {
    res.status(403).end();
    return;
  }

  const mem = crestMemCache.get(rawUrl);
  if (mem) {
    res.setHeader('Content-Type', mem.contentType);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.send(mem.data);
    return;
  }

  const safeKey = parsed.pathname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const diskPath = path.join(CRESTS_DIR, safeKey);
  const ext = path.extname(parsed.pathname).toLowerCase();
  const fallbackType = ext === '.svg' ? 'image/svg+xml' : 'image/png';

  try {
    if (safeKey && fs.existsSync(diskPath)) {
      const buf = fs.readFileSync(diskPath);
      if (buf.byteLength > 0) {
        crestMemCache.set(rawUrl, { contentType: fallbackType, data: buf });
        res.setHeader('Content-Type', fallbackType);
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        res.send(buf);
        return;
      }
    }
  } catch {
    // fallback to upstream fetch
  }

  try {
    const upstream = await fetch(rawUrl);
    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }
    const contentType = upstream.headers.get('content-type') || fallbackType;
    const data = Buffer.from(await upstream.arrayBuffer());
    if (data.byteLength === 0) {
      res.status(404).end();
      return;
    }
    crestMemCache.set(rawUrl, { contentType, data });
    if (safeKey) {
      try {
        fs.writeFileSync(diskPath, data);
      } catch {
        // ignore disk cache write failure
      }
    }
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.send(data);
  } catch {
    res.status(502).end();
  }
});

function isSlateStale(): boolean {
  if (cachedSlateTimestamp === 0) return true;
  if (cachedSlateDayKey !== parisDateKey(new Date())) return true;
  return Date.now() - cachedSlateTimestamp > SLATE_CACHE_TTL_MS;
}

async function ensureFreshLiveSlate(): Promise<'live' | 'sample'> {
  const hasLiveKey = Boolean(process.env.FOOTBALL_DATA_API_KEY?.trim());
  const hasLiveCached = cachedSlate.some((item) => item.dataSource === 'live');
  let source: 'live' | 'sample' = hasLiveCached ? 'live' : 'sample';

  await recoverDailyFreeFromFirestore();

  if (hasLiveKey && isSlateStale()) {
    if (!liveFetchInFlight) {
      liveFetchInFlight = fetchLiveFootballDataSlate().finally(() => {
        liveFetchInFlight = null;
      });
    }
    // Only return cached slate immediately when it already holds real live data; never flash sample fallback
    if (!hasLiveCached) {
      const result = await liveFetchInFlight;
      source = result.source;
    }
  } else if (source === 'live' && process.env.GEMINI_API_KEY) {
    // Resume any unfinished Gemini enrichment for un-cached matches (e.g. after server restart)
    scheduleGeminiEnrichment(lastStandingsSummaryByMatchId);
  }
  return source;
}

app.get('/api/predictions/slate', async (req, res) => {
  getPreferredPublicOrigin(req);
  const source = await ensureFreshLiveSlate();

  const nowMs = Date.now();
  const stillUpcoming = cachedSlate.filter((item) => {
    const t = item.kickoffAt ? new Date(item.kickoffAt).getTime() : kickoffMsById.get(item.id);
    return t === undefined || Number.isNaN(t) || t > nowMs;
  });
  const isLive = cachedSlate.some((item) => item.dataSource === 'live');
  const normalized = enforceSingleFreeMostProbable(
    isLive ? stillUpcoming : stillUpcoming.length > 0 ? stillUpcoming : cachedSlate,
  ).map((item) => ({
    ...item,
    predictionType: item.pickCategory
      ? formatCanonicalPredictionType(item.pickCategory).slice(0, 80)
      : item.predictionType,
    pick: item.pickCategory
      ? formatCanonicalPick(item.pickCategory, item.homeTeam, item.awayTeam, item.pick).slice(0, 120)
      : item.pick,
    engineScore: item.engineScore ?? item.winProbability,
    geminiScore: item.geminiScore ?? null,
    aiModel: item.aiModel ?? null,
    homeCrest: toProxiedCrestUrl(item.homeCrest),
    awayCrest: toProxiedCrestUrl(item.awayCrest),
  }));
  const league = typeof req.query.league === 'string' ? req.query.league : 'all';
  const items =
    league !== 'all' && ALLOWED_LEAGUES.includes(league as LeagueKey)
      ? normalized.filter((item) => item.leagueKey === league)
      : normalized;

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    predictions: items,
    source,
    dailyFreeStatus: getDailyFreeStatus(normalized),
    enriching: geminiEnrichmentActive,
    h2hEnriching: h2hEnrichmentActive,
    aiChainStatus: getGeminiChainStatus(normalized),
    calibrationStats: getCalibrationStats(),
    historyRecords: Array.from(predictionHistory.values()).map((rec) => {
      const matched = normalized.find((p) => p.id === rec.id);
      return matched
        ? {
            ...rec,
            pick: formatCanonicalPick(rec.pickCategory, matched.homeTeam, matched.awayTeam, rec.pick),
          }
        : rec;
    }),
  });
});

app.get('/referral-share.jpg', (_req, res) => {
  const candidates = [
    path.resolve(__dirname, 'public', 'referral-share.jpg'),
    path.resolve(__dirname, 'dist', 'referral-share.jpg'),
    path.resolve(__dirname, 'src', 'assets', 'images', 'miniapp_banner_logo_1797859111148.jpg'),
    path.resolve(__dirname, 'src', 'assets', 'images', 'referral_share_card_1797856750755.jpg'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(filePath);
      return;
    }
  }
  res.status(404).end();
});

app.get('/r/:code', async (req, res) => {
  const code = typeof req.params.code === 'string' ? req.params.code.trim() : '';
  if (!/^ref_[1-9][0-9]{1,19}$/.test(code)) {
    res.redirect(302, '/');
    return;
  }

  const host = req.get('host') || 'localhost:3000';
  const proto = req.protocol === 'https' || host.includes('onrender.com') || host.includes('.run.app') ? 'https' : req.protocol;
  const origin = `${proto}://${host}`;
  const ogImageUrl = `${origin}/referral-share.jpg`;
  const botUsername = await resolveTelegramBotUsername();
  const targetUrl = botUsername
    ? `https://t.me/${botUsername}?startapp=${encodeURIComponent(code)}`
    : `${origin}/?startapp=${encodeURIComponent(code)}`;

  const ua = req.get('user-agent') || '';
  const isPreviewBot = /TelegramBot|Twitterbot|facebookexternalhit|WhatsApp/i.test(ua);
  if (botUsername && !isPreviewBot) {
    res.redirect(302, targetUrl);
    return;
  }

  const title = 'CoteMaître · Pronostics Football par IA sur Telegram';
  const description =
    'Rejoins CoteMaître sur Telegram : 1 pronostic IA gratuit chaque jour, probabilités calculées sur les grands championnats et accès Pass Pro.';

  const safeImage = escapeHtmlAttr(ogImageUrl);
  const safeTarget = escapeHtmlAttr(targetUrl);
  const safeShareUrl = escapeHtmlAttr(`${origin}/r/${code}`);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(`<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(title)}</title>
  <meta name="description" content="${escapeHtmlAttr(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${safeShareUrl}" />
  <meta property="og:title" content="${escapeHtmlAttr(title)}" />
  <meta property="og:description" content="${escapeHtmlAttr(description)}" />
  <meta property="og:image" content="${safeImage}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="675" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
  <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
  <meta name="twitter:image" content="${safeImage}" />
  <meta http-equiv="refresh" content="0;url=${safeTarget}" />
</head>
<body style="margin:0;background:#050810;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;">
  <div style="max-width:420px;width:100%;background:#0A101D;border:1px solid #1e293b;border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
    <img src="${safeImage}" alt="CoteMaître" style="display:block;width:100%;height:auto;" />
    <div style="padding:20px;">
      <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#ffffff;">Cote<span style="color:#34d399;">Maître</span></h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#cbd5e1;">${escapeHtmlAttr(description)}</p>
      <a href="${safeTarget}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#34d399;color:#020617;font-size:14px;font-weight:700;text-decoration:none;">Ouvrir dans Telegram</a>
    </div>
  </div>
</body>
</html>`);
});

async function startServer() {
  const distPath = path.resolve(__dirname, 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.RENDER === 'true' && fs.existsSync(path.join(distPath, 'index.html')));

  if (isProduction) {
    app.use(
      express.static(distPath, {
        maxAge: '7d',
        etag: true,
        index: false,
      }),
    );
    app.get('*', (req, res) => {
      const reqOrigin = getPreferredPublicOrigin(req);
      if (reqOrigin) {
        void ensureTelegramWebhookRegistered(reqOrigin);
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build assets not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Keep cache warm in background so visitors always get instant responses
  setInterval(() => {
    if (process.env.FOOTBALL_DATA_API_KEY?.trim() && isSlateStale()) {
      void ensureFreshLiveSlate();
    }
  }, 10 * 60 * 1000);

  // Check Telegram Pass Pro expirations every hour so expired members get notified promptly
  setInterval(() => {
    if (!process.env.TELEGRAM_BOT_TOKEN?.trim() || telegramUsers.size === 0) return;
    let changedAny = false;
    for (const raw of Array.from(telegramUsers.values())) {
      const { record, changed, proExpiredNow } = normalizeTelegramUserRecord(raw);
      if (changed) {
        telegramUsers.set(record.uid, record);
        changedAny = true;
      }
      if (proExpiredNow) {
        notifyTelegramProExpired(record);
      }
    }
    if (changedAny) {
      saveTelegramUsersToDisk();
    }
  }, 60 * 60 * 1000);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CoteMaître Football server listening on http://0.0.0.0:${PORT}`);
    const bootOrigin = getPreferredPublicOrigin();
    if (bootOrigin) {
      void ensureTelegramWebhookRegistered(bootOrigin);
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
