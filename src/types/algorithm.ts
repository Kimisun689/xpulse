export type Lang = 'zh' | 'en';

export type DataSourceMode = 'live-fxtwitter' | 'custom-proxy' | 'csv-import' | 'manual' | 'demo';

export type FollowerTierId = 'seed' | 'nano' | 'micro' | 'mid' | 'macro';

export type MediaType = 'text' | 'photo' | 'video' | 'link' | 'article';

export type WorkspaceView = 'learn' | 'score' | 'todos' | 'shadowban' | 'benchmarks' | 'draft';

export interface XPostSample {
  id: string;
  url?: string;
  text: string;
  createdAt: string;
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  bookmarks: number;
  profileClicks?: number;
  urlClicks?: number;
  mediaType: MediaType;
  hasExternalLink: boolean;
  externalUrls?: string[];
  hashtagCount: number;
  isReply?: boolean;
  isThread?: boolean;
  isNoteTweet?: boolean;
}

export interface XAccountProfile {
  handle: string;
  name: string;
  bio: string;
  avatarUrl?: string;
  followers: number;
  following: number;
  totalPosts: number;
  createdAt: string;
  verified: boolean;
  verificationTier: 'none' | 'blue' | 'business' | 'government';
  location?: string;
  posts: XPostSample[];
  source: DataSourceMode;
  fetchedAt: string;
  dataNote?: string;
}

export interface TierBenchmark {
  id: FollowerTierId;
  label: { zh: string; en: string };
  rangeLabel: string;
  minFollowers: number;
  maxFollowers: number | null;
  medianViews: number;
  top20Views: number;
  top5Views: number;
  medianErViews: number;
  goodErViews: number;
  top5ErViews: number;
  maxHealthyFollowingRatio: number;
  targetReplyToLike: number;
  targetRepostQuoteToLike: number;
  targetBookmarkToLike: number;
  idealPostsPerWeek: [number, number];
}

export interface AlgorithmActionWeight {
  id: string;
  paramKey: string;
  name: { zh: string; en: string };
  weight: number;
  legacy2023Weight?: string;
  relativeToLike: string;
  polarity: 'positive' | 'negative';
  category: 'share' | 'conversation' | 'amplification' | 'attention' | 'penalty';
  note: { zh: string; en: string };
}

export interface PostPhoenixBreakdown {
  rawWeightedSum: number;
  rawPerImpression: number;
  rawPer1kViews: number;
  likeContribution: number;
  repostContribution: number;
  quoteContribution: number;
  replyContribution: number;
  dwellBookmarkContribution: number;
  diversityPosition: number;
  diversityMultiplier: number;
  linkMultiplier: number;
  spamMultiplier: number;
  combinedMultiplier: number;
  finalPerImpression: number;
  finalPer1kViews: number;
  multiplierLossPer1k: number;
  formulaTrace: string;
}

export type TodoEffectSpec =
  | { kind: 'post_reply_live'; postId: string; addedWeight: number; mutualAddedWeight: number }
  | { kind: 'post_self_reply'; postId: string; addedWeight: number }
  | { kind: 'post_link_repost'; postId: string }
  | { kind: 'post_quote_amplify'; postId: string; addedWeight: number }
  | { kind: 'post_reply_quote'; postId: string; addedWeight: number }
  | { kind: 'habit_fix_links'; postIds: string[] }
  | { kind: 'habit_fix_spacing'; postIds: string[] }
  | { kind: 'habit_fix_hashtags'; postIds: string[] }
  | { kind: 'habit_visual_hook'; postIds: string[]; liftMultiplier: number }
  | { kind: 'acct_ratio'; tweepCredDelta: number; targetRatio: number }
  | { kind: 'acct_shadowban' }
  | { kind: 'acct_mutual_replies'; totalWeightGain: number }
  | { kind: 'acct_cadence' };

export interface FormulaComponentItem {
  id: string;
  label: { zh: string; en: string };
  algorithmBasis: string;
  valueText: string;
  subText: string;
  sharePct: number; // 0-100 bar width for visualization only
  status: 'strong' | 'ok' | 'weak';
  summary: { zh: string; en: string };
}

export interface ActionTodoItem {
  id: string;
  scope: 'post' | 'account';
  postId?: string;
  postUrl?: string;
  postExcerpt?: string;
  postAgeHours?: number;
  in48hWindow?: boolean;
  priority: 'P0' | 'P1' | 'P2';
  effect: TodoEffectSpec;
  rawWeightGain?: number;
  mutualUpsideWeightGain?: number;
  basePostDeltaPer1k?: number;
  baseAccountDeltaPer1k: number;
  formulaExpression: string;
  affectedPostCount?: number;
  action: { zh: string; en: string };
  detail: { zh: string; en: string };
  algorithmRule: string;
  whyPoints: { zh: string; en: string };
}

export interface PostAuditReport {
  post: XPostSample;
  postUrl: string;
  ageHours: number;
  in48hWindow: boolean;
  phoenix: PostPhoenixBreakdown;
  erViews: number;
  bookmarkToLikePct: number;
  replyToLikePct: number;
  clusteredWithNeighbor: boolean;
  strengths: Array<{ zh: string; en: string }>;
  issues: Array<{ zh: string; en: string }>;
  todos: ActionTodoItem[];
}

export interface TodoSimulationSummary {
  baseAccountPhoenixPer1k: number;
  simulatedAccountPhoenixPer1k: number;
  accountDeltaPer1k: number;
  baseTweepCred: number;
  simulatedTweepCred: number;
  tweepCredDelta: number;
  simulatedPosts: Record<string, PostPhoenixBreakdown>;
  marginalAccountDelta: Record<string, number>;
  marginalPostDelta: Record<string, number>;
  marginalMutualPostDelta: Record<string, number>;
}

export interface FormatPerformance {
  mediaType: MediaType;
  count: number;
  medianViews: number;
  avgEr: number;
  multiplierVsBaseline: number;
}

export type SignalSeverity = 'pass' | 'warn' | 'risk';

export interface ShadowbanSignal {
  id: string;
  title: { zh: string; en: string };
  severity: SignalSeverity;
  metricValue: string;
  detail: { zh: string; en: string };
  algorithmSource: string;
}

export interface UnderTheHoodFinding {
  label: string;
  severity: 'clean' | 'medium' | 'high';
  category: 'spam' | 'amplification' | 'search' | 'reply' | 'legal' | 'other';
  explanation: { zh: string; en: string };
  action: { zh: string; en: string };
}

export interface UnderTheHoodAudit {
  rawValid: boolean;
  status: 'clean' | 'restricted' | 'unknown';
  findings: UnderTheHoodFinding[];
  affectedPostCount: number;
  countriesWithheld: string[];
  summary: { zh: string; en: string };
}

export interface BenchmarkMetricItem {
  id: string;
  label: { zh: string; en: string };
  unit: string;
  actual: number;
  tierMedian: number;
  top20: number;
  top5: number;
  higherIsBetter: boolean;
  status: 'elite' | 'good' | 'average' | 'below';
  percentileEstimate: number;
  hint: { zh: string; en: string };
}

export interface GrowthRecommendation {
  id: string;
  priority: 'P0' | 'P1' | 'P2';
  title: { zh: string; en: string };
  currentMetric: string;
  targetMetric: string;
  expectedImpact: { zh: string; en: string };
  algorithmRef: string;
  whyItMatters: { zh: string; en: string };
  steps: { zh: string[]; en: string[] };
}

export interface AccountAnalysisResult {
  profile: XAccountProfile;
  tier: TierBenchmark;
  accountPhoenixPer1k: number; // mean final Σ(w·P)×1000×M across loaded posts
  accountPhoenixPerImpression: number; // accountPhoenixPer1k / 1000
  accountRawPhoenixPer1k: number; // mean pre-multiplier Σ(w·P)×1000
  accountModifierProduct: number; // effective multiplier (final / raw)
  tierMedianPhoenixPer1k: number;
  tierGoodPhoenixPer1k: number;
  phoenixVsTierRatio: number;
  projectedPhoenixPer1k: number;
  maxPhoenixGainPer1k: number;
  tweepCredEstimate: number; // native 0-100 reputation scale (65 = anti-gaming threshold)
  formulaComponents: FormulaComponentItem[];
  postAudits: PostAuditReport[];
  accountTodos: ActionTodoItem[];
  allTodos: ActionTodoItem[];
  verdict: { zh: string; en: string };
  verdictTone: 'strong' | 'steady' | 'warning' | 'critical';
  coreReadings: {
    postsPerWeek: number;
    cadenceStatus: 'optimal' | 'low' | 'clustering';
    clusteredPairs: number;
    medianViews: number;
    viewsVsTierRatio: number;
    engagementRateViews: number;
    erGrade: 'elite' | 'good' | 'average' | 'below';
    trendDirection: 'rising' | 'steady' | 'declining';
    trendDeltaPct: number;
  };
  ratios: {
    followingToFollower: number;
    followerToFollowing: number;
    replyToLikePct: number;
    repostQuoteToLikePct: number;
    bookmarkToLikePct: number;
    viewToFollowerPct: number;
    externalLinkPostPct: number;
    multiHashtagPostPct: number;
    nativeMediaPct: number;
    avgCharLength: number;
    accountAgeDays: number;
  };
  formatBreakdown: FormatPerformance[];
  shadowbanSignals: ShadowbanSignal[];
  shadowbanRiskLevel: 'low' | 'elevated' | 'high';
  benchmarks: BenchmarkMetricItem[];
  recommendations: GrowthRecommendation[];
}

export interface DraftSimulationInput {
  text: string;
  mediaType: MediaType;
  isPremium: boolean;
  hoursSinceLastPost: number;
  linkInFirstReply: boolean;
  targetsMutualConversation: boolean;
}

export interface DraftSimulationResult {
  predictedPhoenixPer1k: number;
  predictedPerImpression: number;
  rawPositivePer1k: number;
  rawNegativePer1k: number;
  inNegativeBand: boolean;
  estimatedOonReachMultiplier: number;
  diversityMultiplier: number;
  linkMultiplier: number;
  spamMultiplier: number;
  combinedMultiplier: number;
  dwellPotential: number;
  negativeRiskScore: number;
  signalBreakdown: Array<{
    key: string;
    label: { zh: string; en: string };
    contribution: number; // predicted w × P × 1000
    polarity: 'positive' | 'negative';
    note: { zh: string; en: string };
  }>;
  warnings: Array<{ zh: string; en: string }>;
  optimizations: Array<{ zh: string; en: string }>;
}

export interface PhoenixFormulaInput {
  like: number;
  repost: number;
  follow: number;
  quote: number;
  reply: number;
  mutualReply: number;
  copyLink: number;
  dwell10s: number;
  notInterested: number;
  mute: number;
  report: number;
}

export interface PhoenixFormulaBreakdownItem {
  key: keyof PhoenixFormulaInput;
  label: { zh: string; en: string };
  paramKey: string;
  weight: number;
  probability: number;
  contribution: number;
  polarity: 'positive' | 'negative';
}

export interface PhoenixFormulaResult {
  positiveSum: number;
  negativeSum: number;
  netScore: number;
  inNegativeBand: boolean;
  breakdown: PhoenixFormulaBreakdownItem[];
}
