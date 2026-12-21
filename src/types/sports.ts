export type SportKey = 'football';

export type LeagueKey =
  | 'ligue1'
  | 'premier_league'
  | 'ucl'
  | 'laliga'
  | 'serie_a'
  | 'bundesliga';

export type FormResult = 'V' | 'N' | 'D';

export type PlanTier = 'free' | 'pro' | 'elite';

export type ConfidenceLevel = 'standard' | 'elevee' | 'maximale';

export type PredictionStatus = 'upcoming' | 'won' | 'lost' | 'void';

export type MatchStatus = 'upcoming' | 'live' | 'finished';

export type AiModelId =
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-3.5-flash-lite';

export const AI_MODEL_LABELS: Record<AiModelId, string> = {
  'gemini-helium': 'Gemini Helium',
  'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
};

export interface AiModelStatusItem {
  id: AiModelId;
  label: string;
  priority: number;
  available: boolean;
  cooldownUntil: number | null;
  matchCount: number;
}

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

export interface CalibrationIntervalBucket {
  evaluated: number;
  won: number;
  winRatePct: number | null;
}

export type CalibrationMarketKey = 'result_1x2' | 'double_chance' | 'goals';

export interface CalibrationMarketBucket {
  key: CalibrationMarketKey;
  label: string;
  evaluated: number;
  won: number;
  winRatePct: number | null;
}

export type CalibrationModelKey = AiModelId | 'statistical';

export interface CalibrationModelBucket {
  key: CalibrationModelKey;
  label: string;
  evaluated: number;
  won: number;
  winRatePct: number | null;
}

export interface CalibrationRecentResult {
  id: string;
  match: string;
  league: string;
  pick: string;
  scoreLabel: string;
  winProbability: number;
  confidence: ConfidenceLevel;
  status: 'won' | 'lost';
}

export interface HistoryPredictionRecordClient {
  id: string;
  match: string;
  league: string;
  kickoffAt?: string;
  pick: string;
  pickCategory: PickCategory;
  engineScore: number;
  geminiScore: number | null;
  winProbability: number;
  confidence: ConfidenceLevel;
  aiModel: AiModelId | null;
  status: 'upcoming' | 'won' | 'lost';
  homeScore: number | null;
  awayScore: number | null;
  recordedAt: number;
  settledAt?: number;
}

export interface CalibrationStats {
  trackedPendingCount: number;
  evaluatedCount: number;
  wonCount: number;
  lostCount: number;
  winRatePct: number | null;
  byInterval: {
    maximale: CalibrationIntervalBucket;
    elevee: CalibrationIntervalBucket;
    standard: CalibrationIntervalBucket;
  };
  byMarket?: CalibrationMarketBucket[];
  byModel?: CalibrationModelBucket[];
  recentResults: CalibrationRecentResult[];
}

export interface SiteSettings {
  facebookUrl: string;
  instagramUrl: string;
  xUrl: string;
  youtubeUrl: string;
  telegramUrl: string;
  whatsappUrl: string;
  contactEmail: string;
}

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
  confidence: ConfidenceLevel;
  tier: 'free' | 'pro';
  rationale: string;
  keyFactors: string[];
  status: PredictionStatus;
  matchStatus?: MatchStatus;
  homeScore?: number | null;
  awayScore?: number | null;
  dataSource?: 'live' | 'sample';
  generatedAt: string;
}

export interface TelegramReferralItem {
  uid: string;
  displayName: string;
  telegramUsername?: string;
  joinedAt: string;
  paid: boolean;
  paidAt?: string | null;
}

export interface TelegramReferralStatus {
  referralCode: string;
  botUsername: string | null;
  cycleCount: number;
  cycleTarget: number;
  totalInvited: number;
  totalPaidReferrals: number;
  availableProRewards: number;
  claimedProRewards: number;
  referrals: TelegramReferralItem[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  plan: PlanTier;
  dailyAiCount: number;
  lastAiResetDay: string;
  bankroll: number;
  unitSize: number;
  authProvider?: 'google' | 'telegram';
  telegramId?: number;
  telegramUsername?: string;
  referredByUid?: string | null;
  referralCyclePaidCount?: number;
  totalPaidReferrals?: number;
  availableProRewards?: number;
  claimedProRewards?: number;
  planUpdatedAt?: unknown;
  hasUsedIntroOffer?: boolean;
  subscriptionEndsAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const LEAGUE_LABELS: Record<LeagueKey, string> = {
  ligue1: 'Ligue 1',
  premier_league: 'Premier League',
  ucl: 'Ligue des Champions',
  laliga: 'La Liga',
  serie_a: 'Serie A',
  bundesliga: 'Bundesliga',
};

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  standard: 'Confiance correcte',
  elevee: 'Forte confiance',
  maximale: 'Très haute confiance',
};

export const PLAN_META: Record<
  PlanTier,
  {
    name: string;
    priceLabel: string;
    canUnlockProPicks: boolean;
  }
> = {
  free: {
    name: 'Gratuit',
    priceLabel: '0 FCFA / mois',
    canUnlockProPicks: false,
  },
  pro: {
    name: 'Abonnement Pro',
    priceLabel: '500 FCFA le 1er mois, puis 2 000 FCFA / mois',
    canUnlockProPicks: true,
  },
  elite: {
    name: 'Abonnement Pro',
    priceLabel: '500 FCFA le 1er mois, puis 2 000 FCFA / mois',
    canUnlockProPicks: true,
  },
};
