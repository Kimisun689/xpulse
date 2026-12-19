import { TIER_BENCHMARKS } from '../data/algorithmData';
import type {
  AccountAnalysisResult,
  ActionTodoItem,
  BenchmarkMetricItem,
  DraftSimulationInput,
  DraftSimulationResult,
  FormatPerformance,
  FormulaComponentItem,
  GrowthRecommendation,
  MediaType,
  PhoenixFormulaBreakdownItem,
  PhoenixFormulaInput,
  PhoenixFormulaResult,
  PostAuditReport,
  PostPhoenixBreakdown,
  ShadowbanSignal,
  TierBenchmark,
  TodoSimulationSummary,
  UnderTheHoodAudit,
  UnderTheHoodFinding,
  XAccountProfile,
  XPostSample,
} from '../types/algorithm';

/**
 * Exact public weights from xai-org/x-algorithm (xai-value-model/scoring.rs & param.rs)
 */
export const PHOENIX_WEIGHTS = {
  like: 0.708,
  repost: 1.0,
  quote: 5.0,
  reply: 5.0,
  mutualReplyBoost: 15.0,
  shareCopyLink: 20.0,
  followAuthor: 4.0,
  dwell10s: 0.385,
  notInterested: -55.72,
  muteAuthor: -58.8,
  report: -234.0,
} as const;

export function computeTierPhoenixBenchmark(tier: TierBenchmark): {
  medianPer1k: number;
  goodPer1k: number;
} {
  const r = tier.targetReplyToLike / 100;
  const rq = tier.targetRepostQuoteToLike / 100;
  const b = tier.targetBookmarkToLike / 100;
  const totalUnits = Math.max(0.01, 1 + r + rq + b);
  const avgWeightedPerEngagement =
    (PHOENIX_WEIGHTS.like +
      r * PHOENIX_WEIGHTS.reply +
      rq * (0.65 * PHOENIX_WEIGHTS.repost + 0.35 * PHOENIX_WEIGHTS.quote) +
      b * PHOENIX_WEIGHTS.dwell10s) /
    totalUnits;

  return {
    medianPer1k: Number(((tier.medianErViews / 100) * 1000 * avgWeightedPerEngagement).toFixed(2)),
    goodPer1k: Number(((tier.goodErViews / 100) * 1000 * avgWeightedPerEngagement).toFixed(2)),
  };
}

export interface PostPhoenixOverrides {
  addedWeight?: number;
  removeLinkPenalty?: boolean;
  removeDiversityPenalty?: boolean;
  removeSpamPenalty?: boolean;
  visualLiftMultiplier?: number;
}

/**
 * Computes a post's native Phoenix ranking score normalized per 1K impressions:
 * Score(/1K) = 1000 × (Σ(w_a × count_a) + addedWeight) / views × (diversity × link × spam × visualLift)
 */
export function computePostPhoenixScore(
  post: XPostSample,
  isPremium: boolean,
  diversityPosition: number,
  overrides?: PostPhoenixOverrides,
): PostPhoenixBreakdown {
  const safeViews = Math.max(1, post.views);
  const likeContribution = post.likes * PHOENIX_WEIGHTS.like;
  const repostContribution = post.reposts * PHOENIX_WEIGHTS.repost;
  const quoteContribution = post.quotes * PHOENIX_WEIGHTS.quote;
  const replyContribution = post.replies * PHOENIX_WEIGHTS.reply;
  const dwellBookmarkContribution = post.bookmarks * PHOENIX_WEIGHTS.dwell10s;

  const addedWeight = overrides?.addedWeight ?? 0;
  const rawWeightedSum = Number(
    (
      likeContribution +
      repostContribution +
      quoteContribution +
      replyContribution +
      dwellBookmarkContribution +
      addedWeight
    ).toFixed(3),
  );
  const rawPerImpression = rawWeightedSum / safeViews;
  const rawPer1kViews = rawPerImpression * 1000;

  const diversityMultiplier = overrides?.removeDiversityPenalty
    ? 1.0
    : authorDiversityMultiplier(diversityPosition, 0.5, 0.25);
  const linkMultiplier =
    post.hasExternalLink && !overrides?.removeLinkPenalty ? (isPremium ? 0.7 : 0.35) : 1.0;
  const spamMultiplier = post.hashtagCount >= 3 && !overrides?.removeSpamPenalty ? 0.75 : 1.0;
  const visualLift = overrides?.visualLiftMultiplier ?? 1.0;
  const combinedMultiplier = diversityMultiplier * linkMultiplier * spamMultiplier * visualLift;

  const finalPer1kViews = rawPer1kViews * combinedMultiplier;
  const finalPerImpression = finalPer1kViews / 1000;
  const multiplierLossPer1k = Math.max(0, rawPer1kViews - finalPer1kViews);

  const terms: string[] = [];
  if (post.likes > 0) terms.push(`${post.likes}×0.708`);
  if (post.reposts > 0) terms.push(`${post.reposts}×1`);
  if (post.quotes > 0) terms.push(`${post.quotes}×5`);
  if (post.replies > 0) terms.push(`${post.replies}×5`);
  if (post.bookmarks > 0) terms.push(`${post.bookmarks}×0.385`);
  if (addedWeight > 0) terms.push(`+${addedWeight.toFixed(1)}`);
  const sumExpr = terms.length > 0 ? terms.join(' + ') : '0';
  const multExpr =
    Math.abs(combinedMultiplier - 1) > 0.001 ? ` × ${combinedMultiplier.toFixed(2)}×` : '';
  const formulaTrace = `(${sumExpr}) ÷ ${safeViews.toLocaleString()} × 1000${multExpr} = ${finalPer1kViews.toFixed(2)} / 1K`;

  return {
    rawWeightedSum,
    rawPerImpression: Number(rawPerImpression.toFixed(5)),
    rawPer1kViews: Number(rawPer1kViews.toFixed(2)),
    likeContribution: Number(likeContribution.toFixed(3)),
    repostContribution: Number(repostContribution.toFixed(3)),
    quoteContribution: Number(quoteContribution.toFixed(3)),
    replyContribution: Number(replyContribution.toFixed(3)),
    dwellBookmarkContribution: Number(dwellBookmarkContribution.toFixed(3)),
    diversityPosition,
    diversityMultiplier: Number(diversityMultiplier.toFixed(3)),
    linkMultiplier: Number(linkMultiplier.toFixed(2)),
    spamMultiplier: Number(spamMultiplier.toFixed(2)),
    combinedMultiplier: Number(combinedMultiplier.toFixed(3)),
    finalPerImpression: Number(finalPerImpression.toFixed(5)),
    finalPer1kViews: Number(finalPer1kViews.toFixed(2)),
    multiplierLossPer1k: Number(multiplierLossPer1k.toFixed(2)),
    formulaTrace,
  };
}

export function getTierForFollowers(followers: number): TierBenchmark {
  const safe = Math.max(0, followers);
  for (const tier of TIER_BENCHMARKS) {
    if (tier.maxFollowers === null || safe <= tier.maxFollowers) {
      return tier;
    }
  }
  return TIER_BENCHMARKS[TIER_BENCHMARKS.length - 1];
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function postEngagements(post: XPostSample): number {
  return post.likes + post.replies + post.reposts + post.quotes + post.bookmarks;
}

export function postEngagementRateViews(post: XPostSample): number {
  if (post.views <= 0) return 0;
  return (postEngagements(post) / post.views) * 100;
}

/**
 * Author Diversity Scorer formula from xai-org/x-algorithm/home-mixer/scorers/author_diversity_scorer.rs:
 * multiplier = (1 - floor) * decay^position + floor
 */
export function authorDiversityMultiplier(position: number, decay = 0.5, floor = 0.25): number {
  const pos = Math.max(0, position);
  return (1 - floor) * Math.pow(decay, pos) + floor;
}

/**
 * Interactive Phoenix Formula Lab grounded in xai-org/x-algorithm scoring.rs & param.rs
 */
export function computePhoenixFormulaDemo(probs: PhoenixFormulaInput): PhoenixFormulaResult {
  const specs: Array<{
    key: keyof PhoenixFormulaInput;
    label: { zh: string; en: string };
    paramKey: string;
    weight: number;
    polarity: 'positive' | 'negative';
  }> = [
    {
      key: 'copyLink',
      label: { zh: '复制链接分享', en: 'Share via copy link' },
      paramKey: 'ShareViaCopyLinkWeight',
      weight: 20.0,
      polarity: 'positive',
    },
    {
      key: 'mutualReply',
      label: { zh: '互关原帖回复 (5+15)', en: 'Mutual original reply (5+15)' },
      paramKey: 'BidirectionalFollowReplyWeightBoost',
      weight: 20.0,
      polarity: 'positive',
    },
    {
      key: 'quote',
      label: { zh: '引用转发', en: 'Quote post' },
      paramKey: 'QuoteWeight',
      weight: 5.0,
      polarity: 'positive',
    },
    {
      key: 'reply',
      label: { zh: '普通评论回复', en: 'Reply' },
      paramKey: 'ReplyWeight',
      weight: 5.0,
      polarity: 'positive',
    },
    {
      key: 'follow',
      label: { zh: '阅读后关注作者', en: 'Follow author' },
      paramKey: 'FollowAuthorWeight',
      weight: 4.0,
      polarity: 'positive',
    },
    {
      key: 'repost',
      label: { zh: '普通转发', en: 'Repost' },
      paramKey: 'RetweetWeight',
      weight: 1.0,
      polarity: 'positive',
    },
    {
      key: 'like',
      label: { zh: '点赞', en: 'Like' },
      paramKey: 'FavoriteWeight',
      weight: 0.708,
      polarity: 'positive',
    },
    {
      key: 'dwell10s',
      label: { zh: '停留 10 秒以上', en: 'Dwell time (10s+)' },
      paramKey: 'ContClickDwellTimeWeight',
      weight: 0.385,
      polarity: 'positive',
    },
    {
      key: 'notInterested',
      label: { zh: '不感兴趣', en: 'Not interested' },
      paramKey: 'NotInterestedWeight',
      weight: -55.72,
      polarity: 'negative',
    },
    {
      key: 'mute',
      label: { zh: '静音作者', en: 'Mute author' },
      paramKey: 'MuteAuthorWeight',
      weight: -58.8,
      polarity: 'negative',
    },
    {
      key: 'report',
      label: { zh: '举报', en: 'Report' },
      paramKey: 'ReportWeight',
      weight: -234.0,
      polarity: 'negative',
    },
  ];

  let positiveSum = 0;
  let negativeSum = 0;

  const breakdown: PhoenixFormulaBreakdownItem[] = specs.map((spec) => {
    const probability = clamp(probs[spec.key] ?? 0, 0, 1);
    const contribution = Number((spec.weight * probability).toFixed(3));
    if (spec.polarity === 'positive') positiveSum += contribution;
    else negativeSum += contribution;
    return {
      ...spec,
      probability,
      contribution,
    };
  });

  const posRounded = Number(positiveSum.toFixed(3));
  const negRounded = Number(negativeSum.toFixed(3));
  const netScore = Number((positiveSum + negativeSum).toFixed(3));

  return {
    positiveSum: posRounded,
    negativeSum: negRounded,
    netScore,
    inNegativeBand: netScore < 0,
    breakdown,
  };
}

/**
 * TweepCred estimate (0-100; 65 is the anti-gaming visibility threshold in open-source code)
 */
export function computeTweepCredEstimate(params: {
  verified: boolean;
  accountAgeDays: number;
  followingToFollower: number;
  maxHealthyFollowingRatio: number;
  followers: number;
  hasPosts: boolean;
  multiHashtagPostPct: number;
  externalLinkPostPct: number;
}): number {
  let tweepCred = 48;
  if (params.verified) tweepCred += 14;
  if (params.accountAgeDays >= 365) tweepCred += 10;
  else if (params.accountAgeDays >= 180) tweepCred += 5;
  else if (params.accountAgeDays < 90) tweepCred -= 10;

  if (params.followingToFollower <= params.maxHealthyFollowingRatio * 0.6) tweepCred += 14;
  else if (params.followingToFollower <= params.maxHealthyFollowingRatio) tweepCred += 8;
  else if (params.followingToFollower > Math.max(1.5, params.maxHealthyFollowingRatio * 1.4)) tweepCred -= 16;
  else tweepCred -= 8;

  if (params.followers >= 1000) tweepCred += 8;
  else if (params.followers >= 200) tweepCred += 4;

  if (params.hasPosts && params.multiHashtagPostPct >= 45) tweepCred -= 12;
  if (params.hasPosts && !params.verified && params.externalLinkPostPct >= 45) tweepCred -= 10;

  return Math.round(clamp(tweepCred, 15, 96));
}

function estimatePercentile(
  actual: number,
  medianVal: number,
  top20: number,
  top5: number,
  higherIsBetter: boolean,
): { status: BenchmarkMetricItem['status']; percentile: number } {
  if (!higherIsBetter) {
    if (actual <= top5) return { status: 'elite', percentile: 95 };
    if (actual <= top20) return { status: 'good', percentile: 80 };
    if (actual <= medianVal) return { status: 'average', percentile: 55 };
    const ratio = actual / Math.max(medianVal, 0.01);
    return { status: 'below', percentile: Math.round(clamp(45 - (ratio - 1) * 20, 5, 45)) };
  }

  if (actual >= top5) {
    return { status: 'elite', percentile: Math.round(clamp(95 + ((actual - top5) / Math.max(top5, 1)) * 4, 95, 99)) };
  }
  if (actual >= top20) {
    const pct = 80 + ((actual - top20) / Math.max(top5 - top20, 0.001)) * 15;
    return { status: 'good', percentile: Math.round(clamp(pct, 80, 94)) };
  }
  if (actual >= medianVal) {
    const pct = 50 + ((actual - medianVal) / Math.max(top20 - medianVal, 0.001)) * 30;
    return { status: 'average', percentile: Math.round(clamp(pct, 50, 79)) };
  }
  const pct = (actual / Math.max(medianVal, 0.001)) * 50;
  return { status: 'below', percentile: Math.round(clamp(pct, 4, 49)) };
}

function countDuplicateOpenings(posts: XPostSample[]): number {
  const prefixes = new Map<string, number>();
  for (const post of posts) {
    const cleaned = post.text
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, '')
      .replace(/#\w+/g, '')
      .trim()
      .slice(0, 26);
    if (cleaned.length < 10) continue;
    prefixes.set(cleaned, (prefixes.get(cleaned) ?? 0) + 1);
  }
  let dupes = 0;
  for (const count of prefixes.values()) {
    if (count >= 2) dupes += count - 1;
  }
  return dupes;
}

function buildPostUrl(handle: string, post: XPostSample): string {
  if (post.url && /^https?:\/\//i.test(post.url)) return post.url;
  if (/^\d{8,}$/.test(post.id)) return `https://x.com/${handle}/status/${post.id}`;
  return `https://x.com/${handle}`;
}

function auditSinglePost(
  post: XPostSample,
  handle: string,
  tier: TierBenchmark,
  isPremium: boolean,
  nowMs: number,
  diversityPosition: number,
): PostAuditReport {
  const createdMs = new Date(post.createdAt).getTime();
  const ageHours = Number.isFinite(createdMs)
    ? Math.max(0.1, Number(((nowMs - createdMs) / 3600_000).toFixed(1)))
    : 72;
  const in48hWindow = ageHours <= 48;
  const postUrl = buildPostUrl(handle, post);
  const erViews = Number(postEngagementRateViews(post).toFixed(2));
  const safeLikes = Math.max(1, post.likes);
  const replyToLikePct = Number(((post.replies / safeLikes) * 100).toFixed(1));
  const bookmarkToLikePct = Number(((post.bookmarks / safeLikes) * 100).toFixed(1));
  const textLen = post.text.trim().length;
  const hasQuestion = /[?？]/.test(post.text);
  const excerpt = post.text.replace(/\s+/g, ' ').trim().slice(0, 88);
  const clusteredWithNeighbor = diversityPosition > 0;

  const phoenix = computePostPhoenixScore(post, isPremium, diversityPosition);
  const tierBench = computeTierPhoenixBenchmark(tier);

  const strengths: Array<{ zh: string; en: string }> = [];
  const issues: Array<{ zh: string; en: string }> = [];
  const todos: ActionTodoItem[] = [];

  if (phoenix.finalPer1kViews >= tierBench.goodPer1k) {
    strengths.push({
      zh: `Phoenix 排序分 ${phoenix.finalPer1kViews.toFixed(2)} / 1K，达到同量级前 20% 基准（${tierBench.goodPer1k} / 1K）`,
      en: `Phoenix score ${phoenix.finalPer1kViews.toFixed(2)} / 1K beats the top-20% tier target (${tierBench.goodPer1k} / 1K)`,
    });
  } else if (phoenix.finalPer1kViews >= tierBench.medianPer1k) {
    strengths.push({
      zh: `Phoenix 排序分 ${phoenix.finalPer1kViews.toFixed(2)} / 1K，高于同量级中位数（${tierBench.medianPer1k} / 1K）`,
      en: `Phoenix score ${phoenix.finalPer1kViews.toFixed(2)} / 1K sits above the tier median (${tierBench.medianPer1k} / 1K)`,
    });
  }

  if (post.bookmarks >= 3 && bookmarkToLikePct >= 25) {
    strengths.push({
      zh: `收藏/点赞比达 ${bookmarkToLikePct}%（${post.bookmarks} 收藏），具备高停留与复制分享潜力`,
      en: `${bookmarkToLikePct}% bookmark-to-like ratio (${post.bookmarks} saves) indicates strong utility`,
    });
  }

  if (post.hasExternalLink) {
    const linkLoss = (phoenix.rawPer1kViews * (1 - phoenix.linkMultiplier)).toFixed(2);
    issues.push({
      zh: `正文外链触发 ${phoenix.linkMultiplier.toFixed(2)}× 乘数（${isPremium ? 'Premium' : '非认证'}），直接折损约 −${linkLoss} / 1K`,
      en: `Body URL applies a ${phoenix.linkMultiplier.toFixed(2)}× multiplier (${isPremium ? 'Premium' : 'free'}), losing ~−${linkLoss} / 1K`,
    });
  }

  if (post.hashtagCount >= 3) {
    const spamLoss = (phoenix.rawPer1kViews * (1 - phoenix.spamMultiplier)).toFixed(2);
    issues.push({
      zh: `${post.hashtagCount} 个标签触发 ${phoenix.spamMultiplier.toFixed(2)}× 垃圾特征折损（约 −${spamLoss} / 1K）`,
      en: `${post.hashtagCount} hashtags apply a ${phoenix.spamMultiplier.toFixed(2)}× spam multiplier (~−${spamLoss} / 1K)`,
    });
  }

  if (clusteredWithNeighbor) {
    const divLoss = (phoenix.rawPer1kViews * (1 - phoenix.diversityMultiplier)).toFixed(2);
    issues.push({
      zh: `距上一帖 <2h（序列位置 ${diversityPosition}），Author Diversity 衰减至 ${phoenix.diversityMultiplier.toFixed(3)}×（约 −${divLoss} / 1K）`,
      en: `Within 2h of previous post (pos ${diversityPosition}), Author Diversity applies ${phoenix.diversityMultiplier.toFixed(3)}× (~−${divLoss} / 1K)`,
    });
  }

  if (textLen < 40 && !hasQuestion && post.replies === 0) {
    issues.push({
      zh: `正文仅 ${textLen} 字且无提问，停留与回复触发概率偏低`,
      en: `Only ${textLen} chars with no question prompt, limiting dwell and replies`,
    });
  }

  // Strictly per-post actionable To-Dos (zero duplicate habit penalties across old posts)
  if (post.replies > 0 && in48hWindow) {
    todos.push({
      id: `todo-reply-live-${post.id}`,
      scope: 'post',
      postId: post.id,
      postUrl,
      postExcerpt: excerpt,
      postAgeHours: ageHours,
      in48hWindow,
      priority: 'P0',
      effect: {
        kind: 'post_reply_live',
        postId: post.id,
        addedWeight: PHOENIX_WEIGHTS.reply,
        mutualAddedWeight: PHOENIX_WEIGHTS.reply + PHOENIX_WEIGHTS.mutualReplyBoost,
      },
      rawWeightGain: PHOENIX_WEIGHTS.reply,
      mutualUpsideWeightGain: PHOENIX_WEIGHTS.reply + PHOENIX_WEIGHTS.mutualReplyBoost,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `+5.0 ÷ ${Math.max(1, post.views).toLocaleString()} × 1000 × ${phoenix.combinedMultiplier.toFixed(2)}×`,
      action: {
        zh: `立刻回复这条帖下的 ${post.replies} 条评论（≥10 字并附带追问）`,
        en: `Reply to the ${post.replies} comment(s) on this post (10+ words with a follow-up question)`,
      },
      detail: {
        zh: `该帖发布于 ${ageHours} 小时前，仍在 48h For You 活跃窗内。再撬动 1 条普通回复加 +5.0 权重；若对方互关且为原帖则触发 +15.0（合计 +20.0）。`,
        en: `Published ${ageHours}h ago — inside the 48h For You window. Each extra reply adds +5.0 weight (up to +20.0 if mutual on an original post).`,
      },
      algorithmRule: 'ReplyWeight (5.0) · BidirectionalFollowReplyWeightBoost (+15.0)',
      whyPoints: {
        zh: '按你的真实曝光与当前乘数折算，若先修掉外链/连发折损，这一条回复的收益会被同步放大。',
        en: 'Scaled by your exact impressions and active multiplier — fixing link/burst penalties amplifies this gain live.',
      },
    });
  } else if (post.replies >= 2 && !in48hWindow) {
    todos.push({
      id: `todo-reply-quote-${post.id}`,
      scope: 'post',
      postId: post.id,
      postUrl,
      postExcerpt: excerpt,
      postAgeHours: ageHours,
      in48hWindow,
      priority: 'P1',
      effect: {
        kind: 'post_reply_quote',
        postId: post.id,
        addedWeight: PHOENIX_WEIGHTS.quote,
      },
      rawWeightGain: PHOENIX_WEIGHTS.quote,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `QuoteWeight +5.0 ÷ ${Math.max(1, post.views).toLocaleString()} × 1000 × ${phoenix.combinedMultiplier.toFixed(2)}×`,
      action: {
        zh: `整理这条帖下 ${post.replies} 条评论的亮点，发 1 条 Quote 做二次总结`,
        en: `Summarize the best insight from the ${post.replies} replies in a fresh Quote post`,
      },
      detail: {
        zh: '原帖已过 48 小时截断线，直接评论不会重回 For You；新 Quote 以全新时间戳重新进池并捕获 QuoteWeight (5.0)。',
        en: 'Past the 48h cutoff, a fresh Quote re-enters the active pool while capturing QuoteWeight (5.0).',
      },
      algorithmRule: '48h Cutoff Filter · QuoteWeight (5.0)',
      whyPoints: {
        zh: '把历史高讨论帖转成新 Quote，是在不重新消耗素材的前提下重启分发的直接手段。',
        en: 'Quoting proven high-discussion posts restarts distribution with fresh 48h eligibility.',
      },
    });
  }

  if (in48hWindow && post.replies === 0 && (textLen < 80 || !hasQuestion)) {
    todos.push({
      id: `todo-self-reply-${post.id}`,
      scope: 'post',
      postId: post.id,
      postUrl,
      postExcerpt: excerpt,
      postAgeHours: ageHours,
      in48hWindow,
      priority: 'P0',
      effect: {
        kind: 'post_self_reply',
        postId: post.id,
        addedWeight: PHOENIX_WEIGHTS.reply,
      },
      rawWeightGain: PHOENIX_WEIGHTS.reply,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `ReplyWeight +5.0 ÷ ${Math.max(1, post.views).toLocaleString()} × 1000 × ${phoenix.combinedMultiplier.toFixed(2)}×`,
      action: {
        zh: '补发 1 条 ≥60 字自评补充上下文，并在结尾加一个具体问题',
        en: 'Add a 60+ char self-reply with concrete context and a specific closing question',
      },
      detail: {
        zh: `当前正文 ${textLen} 字且回复为 0。补上下文拉长停留，再用易回答的追问破除零评论僵局（预估撬动 +1 条回复 = +5.0 权重）。`,
        en: `Currently ${textLen} chars with 0 replies. Context lifts dwell while a question unlocks the first +5.0 reply signal.`,
      },
      algorithmRule: 'ContClickDwellTimeWeight (0.385) · ReplyWeight (5.0)',
      whyPoints: {
        zh: '单条回复的权重相当于 7 次点赞（5.0 ÷ 0.708），是小曝光阶段最快抬升 Σ(w·P) 的杠杆。',
        en: 'One reply equals ~7 likes (5.0 / 0.708), the fastest lift to Σ(w·P) at early impression counts.',
      },
    });
  }

  if (in48hWindow && post.hasExternalLink && post.views < tier.medianViews) {
    todos.push({
      id: `todo-link-repost-${post.id}`,
      scope: 'post',
      postId: post.id,
      postUrl,
      postExcerpt: excerpt,
      postAgeHours: ageHours,
      in48hWindow,
      priority: !isPremium ? 'P0' : 'P1',
      effect: {
        kind: 'post_link_repost',
        postId: post.id,
      },
      baseAccountDeltaPer1k: 0,
      formulaExpression: `linkMult ${phoenix.linkMultiplier.toFixed(2)}× → 1.00×`,
      action: {
        zh: '48h 内改写一版无外链图文重发，把链接移到第一条评论',
        en: 'Repost a link-free visual summary and move the URL into the first reply',
      },
      detail: {
        zh: `检测到正文外链${post.externalUrls?.length ? `（${post.externalUrls[0]}）` : ''}且曝光低于同级中位。去掉正文外链即可解除 ${phoenix.linkMultiplier.toFixed(2)}× 乘数折损（与「习惯修复：外链移首评」自动去重，不重复计分）。`,
        en: `Body link${post.externalUrls?.length ? ` (${post.externalUrls[0]})` : ''} with below-median views. Removes the ${phoenix.linkMultiplier.toFixed(2)}× penalty (deduplicated against the account link habit).`,
      },
      algorithmRule: 'On-Platform Retention Bias · External Link Discount',
      whyPoints: {
        zh: '乘数修复直接作用在该帖的全部互动权重之上，并会放大后续评论/引用的边际收益。',
        en: 'Restoring the multiplier scales every existing and future signal on this post.',
      },
    });
  }

  if (
    post.bookmarks >= 3 &&
    bookmarkToLikePct >= 25 &&
    post.reposts + post.quotes <= Math.max(2, Math.floor(post.likes * 0.1))
  ) {
    todos.push({
      id: `todo-bookmark-amplify-${post.id}`,
      scope: 'post',
      postId: post.id,
      postUrl,
      postExcerpt: excerpt,
      postAgeHours: ageHours,
      in48hWindow,
      priority: 'P1',
      effect: {
        kind: 'post_quote_amplify',
        postId: post.id,
        addedWeight: PHOENIX_WEIGHTS.quote,
      },
      rawWeightGain: PHOENIX_WEIGHTS.quote,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `QuoteWeight +5.0 ÷ ${Math.max(1, post.views).toLocaleString()} × 1000 × ${phoenix.combinedMultiplier.toFixed(2)}×`,
      action: {
        zh: `收藏/点赞比达 ${bookmarkToLikePct}%（${post.bookmarks} 藏），发 1 条带图 Quote 提炼核心清单`,
        en: `High ${bookmarkToLikePct}% save-to-like ratio (${post.bookmarks} saves) — Quote it with a crisp visual summary`,
      },
      detail: {
        zh: '高收藏低转发说明内容干货扎实但缺少传播钩子。二次 Quote 至少撬动 QuoteWeight (+5.0)，并有机会拉出 ShareViaCopyLink (+20.0)。',
        en: 'High saves with low reposts signal reference value. Quoting captures QuoteWeight (+5.0) and unlocks ShareViaCopyLink (+20.0) upside.',
      },
      algorithmRule: 'QuoteWeight (5.0) · ShareViaCopyLinkWeight (20.0)',
      whyPoints: {
        zh: '按保守估计只计 +1 次 Quote (+5.0)，若引发站外复制链接分享（+20.0）实际涨幅更高。',
        en: 'Conservatively models +1 Quote (+5.0); any resulting copy-link share (+20.0) adds further upside.',
      },
    });
  }

  return {
    post,
    postUrl,
    ageHours,
    in48hWindow,
    phoenix,
    erViews,
    bookmarkToLikePct,
    replyToLikePct,
    clusteredWithNeighbor,
    strengths,
    issues,
    todos,
  };
}

export function analyzeAccount(profile: XAccountProfile): AccountAnalysisResult {
  const tier = getTierForFollowers(profile.followers);
  const posts = [...profile.posts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const nowMs = new Date(profile.fetchedAt || Date.now()).getTime();
  const createdMs = new Date(profile.createdAt).getTime();
  const accountAgeDays = Number.isFinite(createdMs)
    ? Math.max(1, Math.round((nowMs - createdMs) / 86400_000))
    : 365;

  const hasPosts = posts.length > 0;

  let postsPerWeek = 0;
  let clusteredPairs = 0;
  let maxGapDays = 0;
  let recentBurstCount = 0;
  const clusteredPostIds = new Set<string>();
  const diversityPositionById = new Map<string, number>();

  if (posts.length >= 2) {
    const newest = new Date(posts[0].createdAt).getTime();
    const oldest = new Date(posts[posts.length - 1].createdAt).getTime();
    const spanDays = Math.max(1, (newest - oldest) / 86400_000);
    postsPerWeek = Number(((posts.length / spanDays) * 7).toFixed(1));

    // Walk chronologically (oldest -> newest) so Author Diversity position increments per <2h burst
    let burstPos = 0;
    diversityPositionById.set(posts[posts.length - 1].id, 0);
    for (let i = posts.length - 2; i >= 0; i--) {
      const diffHours =
        (new Date(posts[i].createdAt).getTime() - new Date(posts[i + 1].createdAt).getTime()) /
        3600_000;
      if (diffHours >= 0 && diffHours < 2.0) {
        burstPos += 1;
        clusteredPairs++;
        clusteredPostIds.add(posts[i].id);
      } else {
        burstPos = 0;
      }
      diversityPositionById.set(posts[i].id, burstPos);
      if (diffHours / 24 > maxGapDays) maxGapDays = diffHours / 24;
    }

    const last24h = newest - 86400_000;
    recentBurstCount = posts.filter((p) => new Date(p.createdAt).getTime() >= last24h).length;
  } else if (posts.length === 1) {
    postsPerWeek = 1;
    diversityPositionById.set(posts[0].id, 0);
  }

  const cadenceStatus: AccountAnalysisResult['coreReadings']['cadenceStatus'] =
    clusteredPairs >= 2
      ? 'clustering'
      : postsPerWeek < tier.idealPostsPerWeek[0] * 0.5
        ? 'low'
        : 'optimal';

  const viewsList = posts.map((p) => p.views).filter((v) => v > 0);
  const medianViews = viewsList.length > 0 ? Math.round(median(viewsList)) : 0;
  const viewsVsTierRatio = tier.medianViews > 0 ? Number((medianViews / tier.medianViews).toFixed(2)) : 0;

  const erList = posts.filter((p) => p.views > 0).map(postEngagementRateViews);
  const engagementRateViews = erList.length > 0 ? Number(median(erList).toFixed(2)) : 0;

  const erGrade: AccountAnalysisResult['coreReadings']['erGrade'] =
    engagementRateViews >= tier.top5ErViews
      ? 'elite'
      : engagementRateViews >= tier.goodErViews
        ? 'good'
        : engagementRateViews >= tier.medianErViews
          ? 'average'
          : 'below';

  let trendDirection: AccountAnalysisResult['coreReadings']['trendDirection'] = 'steady';
  let trendDeltaPct = 0;
  if (posts.length >= 4) {
    const mid = Math.floor(posts.length / 2);
    const newerMedian = median(posts.slice(0, mid).map((p) => p.views));
    const olderMedian = median(posts.slice(mid).map((p) => p.views));
    if (olderMedian > 0) {
      trendDeltaPct = Math.round(((newerMedian - olderMedian) / olderMedian) * 100);
      if (trendDeltaPct >= 15) trendDirection = 'rising';
      else if (trendDeltaPct <= -18) trendDirection = 'declining';
    }
  }

  const safeFollowers = Math.max(1, profile.followers);
  const safeFollowing = Math.max(1, profile.following);
  const followingToFollower = Number((profile.following / safeFollowers).toFixed(2));
  const followerToFollowing = Number((profile.followers / safeFollowing).toFixed(2));

  const totalLikes = posts.reduce((acc, p) => acc + p.likes, 0);
  const totalReplies = posts.reduce((acc, p) => acc + p.replies, 0);
  const totalReposts = posts.reduce((acc, p) => acc + p.reposts, 0);
  const totalQuotes = posts.reduce((acc, p) => acc + p.quotes, 0);
  const totalBookmarks = posts.reduce((acc, p) => acc + p.bookmarks, 0);

  const safeLikes = Math.max(1, totalLikes);
  const replyToLikePct = hasPosts ? Number(((totalReplies / safeLikes) * 100).toFixed(1)) : 0;
  const repostQuoteToLikePct = hasPosts
    ? Number((((totalReposts + totalQuotes) / safeLikes) * 100).toFixed(1))
    : 0;
  const bookmarkToLikePct = hasPosts ? Number(((totalBookmarks / safeLikes) * 100).toFixed(1)) : 0;
  const viewToFollowerPct = Number(((medianViews / safeFollowers) * 100).toFixed(1));

  const externalLinkPostPct = hasPosts
    ? Math.round((posts.filter((p) => p.hasExternalLink).length / posts.length) * 100)
    : 0;
  const multiHashtagPostPct = hasPosts
    ? Math.round((posts.filter((p) => p.hashtagCount >= 3).length / posts.length) * 100)
    : 0;
  const nativeMediaPct = hasPosts
    ? Math.round(
        (posts.filter((p) => p.mediaType === 'photo' || p.mediaType === 'video' || p.mediaType === 'article')
          .length /
          posts.length) *
          100,
      )
    : 0;
  const avgCharLength = hasPosts
    ? Math.round(posts.reduce((acc, p) => acc + p.text.length, 0) / posts.length)
    : 0;

  const mediaBuckets = new Map<MediaType, XPostSample[]>();
  for (const post of posts) {
    const arr = mediaBuckets.get(post.mediaType) ?? [];
    arr.push(post);
    mediaBuckets.set(post.mediaType, arr);
  }
  const baselineViews = Math.max(1, medianViews);
  const formatBreakdown: FormatPerformance[] = Array.from(mediaBuckets.entries())
    .map(([mediaType, bucket]) => {
      const mViews = Math.round(median(bucket.map((p) => p.views)));
      const mEr = Number(median(bucket.map(postEngagementRateViews)).toFixed(2));
      return {
        mediaType,
        count: bucket.length,
        medianViews: mViews,
        avgEr: mEr,
        multiplierVsBaseline: Number((mViews / baselineViews).toFixed(2)),
      };
    })
    .sort((a, b) => b.multiplierVsBaseline - a.multiplierVsBaseline);

  const tweepCredEstimate = computeTweepCredEstimate({
    verified: profile.verified,
    accountAgeDays,
    followingToFollower,
    maxHealthyFollowingRatio: tier.maxHealthyFollowingRatio,
    followers: profile.followers,
    hasPosts,
    multiHashtagPostPct,
    externalLinkPostPct,
  });

  // Per-post audits & native Phoenix ranking scores
  const postAudits: PostAuditReport[] = posts.map((p) =>
    auditSinglePost(p, profile.handle, tier, profile.verified, nowMs, diversityPositionById.get(p.id) ?? 0),
  );

  const tierBench = computeTierPhoenixBenchmark(tier);
  const accountRawPhoenixPer1k = hasPosts
    ? Number((postAudits.reduce((s, a) => s + a.phoenix.rawPer1kViews, 0) / postAudits.length).toFixed(2))
    : 0;
  const accountPhoenixPer1k = hasPosts
    ? Number((postAudits.reduce((s, a) => s + a.phoenix.finalPer1kViews, 0) / postAudits.length).toFixed(2))
    : 0;
  const accountPhoenixPerImpression = Number((accountPhoenixPer1k / 1000).toFixed(5));
  const accountModifierProduct =
    accountRawPhoenixPer1k > 0
      ? Number(clamp(accountPhoenixPer1k / accountRawPhoenixPer1k, 0, 1.5).toFixed(3))
      : 1.0;
  const phoenixVsTierRatio =
    hasPosts && tierBench.medianPer1k > 0
      ? Number((accountPhoenixPer1k / tierBench.medianPer1k).toFixed(2))
      : 0;

  // Component breakdown strictly from exact Phoenix weights
  const meanReplyPer1k = hasPosts
    ? postAudits.reduce((s, a) => s + (a.phoenix.replyContribution / Math.max(1, a.post.views)) * 1000, 0) /
      postAudits.length
    : 0;
  const meanSharePer1k = hasPosts
    ? postAudits.reduce(
        (s, a) =>
          s +
          ((a.phoenix.repostContribution + a.phoenix.quoteContribution) / Math.max(1, a.post.views)) * 1000,
        0,
      ) / postAudits.length
    : 0;
  const meanLikeDwellPer1k = hasPosts
    ? postAudits.reduce(
        (s, a) =>
          s +
          ((a.phoenix.likeContribution + a.phoenix.dwellBookmarkContribution) / Math.max(1, a.post.views)) *
            1000,
        0,
      ) / postAudits.length
    : 0;
  const rawTotalSafe = Math.max(0.01, accountRawPhoenixPer1k);
  const avgMultiplierLossPer1k = Math.max(0, accountRawPhoenixPer1k - accountPhoenixPer1k);

  const formulaComponents: FormulaComponentItem[] = [
    {
      id: 'reply_term',
      label: { zh: '回复与对话项 (Reply)', en: 'Reply term' },
      algorithmBasis: 'ReplyWeight (5.0) · Mutual Boost (+15.0)',
      valueText: hasPosts ? `${meanReplyPer1k.toFixed(2)} / 1K` : '—',
      subText: hasPosts ? `Reply/Like ${replyToLikePct}%（共 ${totalReplies} 条）` : '需加载推文样本',
      sharePct: hasPosts ? Math.round(clamp((meanReplyPer1k / rawTotalSafe) * 100, 2, 100)) : 0,
      status: hasPosts ? (replyToLikePct >= tier.targetReplyToLike ? 'strong' : 'weak') : 'ok',
      summary: {
        zh: hasPosts
          ? `占原始 Σ(w·P) 的 ${Math.round((meanReplyPer1k / rawTotalSafe) * 100)}%。每多 1 条回复相当于 7 次点赞。`
          : '导入推文或粘贴单帖链接后直接按真实回复数计算。',
        en: hasPosts
          ? `${Math.round((meanReplyPer1k / rawTotalSafe) * 100)}% of raw Σ(w·P). Each reply equals ~7 likes.`
          : 'Import posts or paste a tweet URL to compute from real replies.',
      },
    },
    {
      id: 'share_term',
      label: { zh: '转发与引用项 (Repost + Quote)', en: 'Repost & Quote term' },
      algorithmBasis: 'Repost (1.0) · Quote (5.0)',
      valueText: hasPosts ? `${meanSharePer1k.toFixed(2)} / 1K` : '—',
      subText: hasPosts
        ? `转发 ${totalReposts} · 引用 ${totalQuotes}（转引/赞 ${repostQuoteToLikePct}%）`
        : '需加载推文样本',
      sharePct: hasPosts ? Math.round(clamp((meanSharePer1k / rawTotalSafe) * 100, 2, 100)) : 0,
      status: hasPosts ? (repostQuoteToLikePct >= tier.targetRepostQuoteToLike ? 'strong' : 'ok') : 'ok',
      summary: {
        zh: hasPosts
          ? `引用权重（5.0）是普通转发（1.0）的 5 倍，占原始 Σ(w·P) 的 ${Math.round((meanSharePer1k / rawTotalSafe) * 100)}%。`
          : '导入推文后显示转发与引用的精确加权贡献。',
        en: hasPosts
          ? `Quotes (5.0) weigh 5× plain reposts (1.0), driving ${Math.round((meanSharePer1k / rawTotalSafe) * 100)}% of raw Σ(w·P).`
          : 'Load posts to see exact repost and quote contributions.',
      },
    },
    {
      id: 'like_dwell_term',
      label: { zh: '点赞与停留/收藏代理项', en: 'Like & dwell/save proxy' },
      algorithmBasis: 'Favorite (0.708) · Dwell10s (0.385 proxy)',
      valueText: hasPosts ? `${meanLikeDwellPer1k.toFixed(2)} / 1K` : '—',
      subText: hasPosts
        ? `赞 ${totalLikes} · 藏 ${totalBookmarks}（藏/赞 ${bookmarkToLikePct}%）`
        : '需加载推文样本',
      sharePct: hasPosts ? Math.round(clamp((meanLikeDwellPer1k / rawTotalSafe) * 100, 2, 100)) : 0,
      status: 'ok',
      summary: {
        zh: hasPosts
          ? `占原始 Σ(w·P) 的 ${Math.round((meanLikeDwellPer1k / rawTotalSafe) * 100)}%。收藏数作为高停留时长（0.385）的公开代理项。`
          : '导入推文后按 0.708 / 0.385 精确折算。',
        en: hasPosts
          ? `${Math.round((meanLikeDwellPer1k / rawTotalSafe) * 100)}% of raw Σ(w·P). Bookmarks serve as the public dwell (0.385) proxy.`
          : 'Load posts to calculate exact like & dwell proxy weights.',
      },
    },
    {
      id: 'multipliers',
      label: { zh: '后排序有效乘数 (M_total)', en: 'Post-ranking multiplier' },
      algorithmBasis: 'Author Diversity · Link Discount · Spam Filter',
      valueText: hasPosts ? `${accountModifierProduct.toFixed(2)}×` : '—',
      subText: hasPosts
        ? `外链 ${externalLinkPostPct}% · 连发 ${clusteredPairs} 组 · ≥3# ${multiHashtagPostPct}%`
        : '需加载推文样本',
      sharePct: hasPosts ? Math.round(clamp(accountModifierProduct * 100, 5, 100)) : 100,
      status: !hasPosts
        ? 'ok'
        : accountModifierProduct < 0.78
          ? 'weak'
          : accountModifierProduct >= 0.95
            ? 'strong'
            : 'ok',
      summary: {
        zh: hasPosts
          ? avgMultiplierLossPer1k > 0.05
            ? `乘数折损平均每千次曝光损失 −${avgMultiplierLossPer1k.toFixed(2)} 分，修掉外链/连发/多标签可立即按比例放大全部已有互动。`
            : '当前样本无明显乘数折损（有效乘数 ≈ 1.00×）。'
          : '拉取帖子后检查正文外链、连发 <2h 与多标签折损乘数。',
        en: hasPosts
          ? avgMultiplierLossPer1k > 0.05
            ? `Multiplier penalties cost ~−${avgMultiplierLossPer1k.toFixed(2)} / 1K views on average.`
            : 'No multiplier penalties detected across current posts (~1.00×).'
          : 'Load posts to check link, spacing, and hashtag multipliers.',
      },
    },
    {
      id: 'tweepcred_term',
      label: { zh: '账号信誉基线 (TweepCred)', en: 'Account standing (TweepCred)' },
      algorithmBasis: 'maxTweepcredForAntiGaming = 65 · Premium · 关注比',
      valueText: `${tweepCredEstimate}`,
      subText: `关注比 ${followingToFollower}x（目标 ≤ ${tier.maxHealthyFollowingRatio}x）`,
      sharePct: Math.round(clamp(tweepCredEstimate, 10, 100)),
      status: tweepCredEstimate >= 65 ? 'strong' : 'weak',
      summary: {
        zh:
          tweepCredEstimate >= 65
            ? '跨过 65 分开源反作弊阈值，不压制 OON 站外召回。'
            : '低于 65 分阈值，主要影响候选召回与回复排序资格（独立于单帖 Phoenix 乘数）。',
        en:
          tweepCredEstimate >= 65
            ? 'Above the 65 anti-gaming baseline for OON eligibility.'
            : 'Below the 65 baseline; limits retrieval and reply eligibility separately from post score.',
      },
    },
  ];

  // Shadowban Telemetry Signals
  const shadowbanSignals: ShadowbanSignal[] = [];
  const expectedMinViewPct = tier.id === 'macro' ? 3.0 : tier.id === 'mid' ? 6.5 : 8.0;

  if (hasPosts) {
    const viewCollapseSeverity =
      viewToFollowerPct < expectedMinViewPct * 0.35
        ? 'risk'
        : viewToFollowerPct < expectedMinViewPct
          ? 'warn'
          : 'pass';
    shadowbanSignals.push({
      id: 'view_collapse',
      title: { zh: '曝光/粉丝比', en: 'Reach-to-follower ratio' },
      severity: viewCollapseSeverity,
      metricValue: `${viewToFollowerPct}%`,
      detail:
        viewCollapseSeverity === 'risk'
          ? {
              zh: `单帖中位曝光仅占粉丝数的 ${viewToFollowerPct}%，低于同量级参考下限（${expectedMinViewPct}%），疑似被限制搜索或 For You 分发。`,
              en: `Median views are ${viewToFollowerPct}% of followers (floor: ${expectedMinViewPct}%), suggesting search or For You suppression.`,
            }
          : viewCollapseSeverity === 'warn'
            ? {
                zh: `触达率为 ${viewToFollowerPct}%，略低于同级参考线（${expectedMinViewPct}%）。`,
                en: `Reach ratio (${viewToFollowerPct}%) sits slightly below the ${expectedMinViewPct}% tier floor.`,
              }
            : {
                zh: `曝光与粉丝规模匹配（${viewToFollowerPct}%），分发通道未见明显阻断。`,
                en: `Views match audience size (${viewToFollowerPct}%) with no reach collapse detected.`,
              },
      algorithmSource: 'visibility_filtering · oon_scorer.rs',
    });

    const linkSeverity =
      !profile.verified && externalLinkPostPct >= 45
        ? 'risk'
        : externalLinkPostPct >= 30
          ? 'warn'
          : 'pass';
    shadowbanSignals.push({
      id: 'external_links',
      title: { zh: '正文外链占比', en: 'Body external links' },
      severity: linkSeverity,
      metricValue: `${externalLinkPostPct}%`,
      detail:
        linkSeverity === 'risk'
          ? {
              zh: `非认证账号且 ${externalLinkPostPct}% 的帖子在正文直发外链，易触发外链限流与垃圾判定。`,
              en: `Unverified account with links in ${externalLinkPostPct}% of post bodies — high link-throttling risk.`,
            }
          : linkSeverity === 'warn'
            ? {
                zh: `${externalLinkPostPct}% 的帖子正文含外链，将外链移到第一条评论可减少流量损失。`,
                en: `${externalLinkPostPct}% of posts contain body links; moving URLs to the first reply reduces reach loss.`,
              }
            : {
                zh: `正文外链占比 ${externalLinkPostPct}%，处于较低水平。`,
                en: `Low body-link share (${externalLinkPostPct}%).`,
              },
      algorithmSource: 'home-mixer/filters',
    });

    const burstTrap = maxGapDays >= 10 && recentBurstCount >= 3;
    const burstSeverity = burstTrap || clusteredPairs >= 3 ? 'risk' : clusteredPairs >= 1 ? 'warn' : 'pass';
    shadowbanSignals.push({
      id: 'burst_clustering',
      title: { zh: '发帖间隔与突爆', en: 'Posting spacing & bursts' },
      severity: burstSeverity,
      metricValue: burstTrap
        ? `${Math.round(maxGapDays)}d -> ${recentBurstCount}/24h`
        : `${clusteredPairs} 组 <2h`,
      detail:
        burstSeverity === 'risk'
          ? {
              zh: burstTrap
                ? `休眠 ${Math.round(maxGapDays)} 天后在 24 小时内连发 ${recentBurstCount} 条，容易触发反垃圾风控，同时命中 Author Diversity 衰减。`
                : `检测到 ${clusteredPairs} 组间隔不足 2 小时的连发，后续帖会被 Author Diversity 指数衰减。`,
              en: burstTrap
                ? `${recentBurstCount} posts within 24h after ${Math.round(maxGapDays)}d of inactivity — a common automated anti-spam trigger.`
                : `${clusteredPairs} post pairs under 2h apart trigger Author Diversity exponential decay.`,
            }
          : burstSeverity === 'warn'
            ? {
                zh: `有 ${clusteredPairs} 组间隔不足 2 小时的发帖，建议拉开至 3 小时以上。`,
                en: `${clusteredPairs} post pair(s) under 2h apart; space main posts by 3+ hours.`,
              }
            : {
                zh: '发帖间隔均匀，未出现密集连发或休眠突爆。',
                en: 'Consistent spacing with no rapid bursts or dormancy spikes.',
              },
      algorithmSource: 'author_diversity_scorer.rs',
    });

    const duplicateOpenings = countDuplicateOpenings(posts);
    const spamPatternSeverity =
      multiHashtagPostPct >= 50 || duplicateOpenings >= 2
        ? 'risk'
        : multiHashtagPostPct >= 25 || duplicateOpenings === 1
          ? 'warn'
          : 'pass';
    shadowbanSignals.push({
      id: 'spam_fingerprint',
      title: { zh: '多标签与重复句式', en: 'Hashtags & repeated openings' },
      severity: spamPatternSeverity,
      metricValue: `≥3# ${multiHashtagPostPct}% · 重复 ${duplicateOpenings}`,
      detail:
        spamPatternSeverity === 'risk'
          ? {
              zh: `${multiHashtagPostPct}% 的帖子含 ≥3 个标签，且有 ${duplicateOpenings} 条开头高度重复，易命中 SPAM_HIGH_RECALL。`,
              en: `${multiHashtagPostPct}% of posts have ≥3 hashtags and ${duplicateOpenings} share near-identical openings.`,
            }
          : spamPatternSeverity === 'warn'
            ? {
                zh: '部分帖子标签偏多或开头句式雷同，建议将标签减至 0–1 个。',
                en: 'Some posts overuse hashtags or repeat openings; keep hashtags to 0–1.',
              }
            : {
                zh: '未发现标签堆砌或模板复制特征。',
                en: 'No hashtag stuffing or repetitive templates detected.',
              },
      algorithmSource: 'SPAM_HIGH_RECALL',
    });
  }

  const trustSeverity =
    followingToFollower > Math.max(1.3, tier.maxHealthyFollowingRatio * 1.8) ||
    (!profile.verified && accountAgeDays < 90)
      ? 'risk'
      : followingToFollower > tier.maxHealthyFollowingRatio || !profile.verified
        ? 'warn'
        : 'pass';

  shadowbanSignals.push({
    id: 'account_trust',
    title: { zh: '关注比与账号账龄', en: 'Following ratio & account age' },
    severity: trustSeverity,
    metricValue: `${followingToFollower.toFixed(2)}x · ${Math.round(accountAgeDays / 30)}mo`,
    detail:
      trustSeverity === 'risk'
        ? {
            zh: `关注/粉丝比偏高（${followingToFollower.toFixed(2)}x），且未认证或注册较新，会压低站外推荐权重。`,
            en: `High following/follower ratio (${followingToFollower.toFixed(2)}x) with unverified or newer status restricts OON reach.`,
          }
        : trustSeverity === 'warn'
          ? {
              zh: `关注比（${followingToFollower.toFixed(2)}x）或未开通 X Premium 略微限制回复排序与外圈分发。`,
              en: `Following ratio (${followingToFollower.toFixed(2)}x) or free tier limits reply priority and OON lift.`,
            }
          : {
              zh: `关注比正常（${followingToFollower.toFixed(2)}x），已认证且账龄稳定。`,
              en: `Healthy ratio (${followingToFollower.toFixed(2)}x) with verified status and established age.`,
            },
    algorithmSource: 'TweepCred · reputation',
  });

  const riskCount = shadowbanSignals.filter((s) => s.severity === 'risk').length;
  const warnCount = shadowbanSignals.filter((s) => s.severity === 'warn').length;
  const shadowbanRiskLevel: AccountAnalysisResult['shadowbanRiskLevel'] =
    riskCount >= 2 ? 'high' : riskCount === 1 || warnCount >= 2 ? 'elevated' : 'low';

  // Deduplicated habit-level & account-level To-Dos (zero double-counting across old posts)
  const accountTodos: ActionTodoItem[] = [];

  if (shadowbanRiskLevel === 'high') {
    accountTodos.push({
      id: 'todo-acct-shadowban',
      scope: 'account',
      priority: 'P0',
      effect: { kind: 'acct_shadowban' },
      baseAccountDeltaPer1k: 0,
      formulaExpression: 'VisibilityFilter → 1.00× (OON eligible)',
      action: {
        zh: '下载 x.com/i/jf/under_the_hood 检查限流标签，并执行 48–72 小时静默冷却',
        en: 'Decode x.com/i/jf/under_the_hood labels and run a 48–72h cooldown pause',
      },
      detail: {
        zh: `检测到 ${riskCount} 项限流高危信号。冷却期内不要强行发帖或刷回复，避免触发 Reset Rule 重置限制时长。`,
        en: `${riskCount} high-risk visibility signals detected. Avoid posting during cooldown so the Reset Rule does not restart the timer.`,
      },
      algorithmRule: 'Visibility Filtering · Reset Rule',
      whyPoints: {
        zh: '可见性过滤直接拦截 For You / 搜索候选池，属于排序公式之前的开关项。',
        en: 'Visibility filtering gates For You and Search eligibility upstream of ranking.',
      },
    });
  }

  const linkPostIds = postAudits.filter((a) => a.post.hasExternalLink).map((a) => a.post.id);
  if (linkPostIds.length > 0) {
    accountTodos.push({
      id: 'todo-habit-links',
      scope: 'account',
      priority: !profile.verified ? 'P0' : 'P1',
      effect: { kind: 'habit_fix_links', postIds: linkPostIds },
      affectedPostCount: linkPostIds.length,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `linkMult ${profile.verified ? '0.70×' : '0.35×'} → 1.00× (${linkPostIds.length} 帖)`,
      action: {
        zh: `外链习惯修复：涉及 ${linkPostIds.length} 条正文含外链的帖子，今后 URL 一律放第一条评论`,
        en: `Link habit fix: ${linkPostIds.length} post(s) carry body URLs — move future links to the first reply`,
      },
      detail: {
        zh: `当前正文外链按 ${profile.verified ? '0.70× (Premium)' : '0.35× (非认证)'} 折损。只计一次习惯修复（与单帖 48h 重发待办自动去重，不会重复累加）。`,
        en: `Body links apply ${profile.verified ? '0.70× (Premium)' : '0.35× (free)'}. Counted once as a habit fix (deduplicated against per-post 48h link reposts).`,
      },
      algorithmRule: 'On-Platform Retention Bias · External Link Discount',
      whyPoints: {
        zh: '取消外链折损会同时放大这些帖子已有和新增的所有互动权重。',
        en: 'Removing the link discount multiplicatively restores existing and new signal weights.',
      },
    });
  }

  const spacingPostIds = Array.from(clusteredPostIds);
  if (spacingPostIds.length > 0) {
    accountTodos.push({
      id: 'todo-habit-spacing',
      scope: 'account',
      priority: 'P1',
      effect: { kind: 'habit_fix_spacing', postIds: spacingPostIds },
      affectedPostCount: spacingPostIds.length,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `diversityMult → 1.00× (${spacingPostIds.length} 帖)`,
      action: {
        zh: `发帖节奏修复：${spacingPostIds.length} 条主帖与前帖间隔 <2h，改为间隔 ≥3h 或合并成 Thread`,
        en: `Spacing habit fix: ${spacingPostIds.length} post(s) within 2h of previous — wait 3+ hours or merge into a thread`,
      },
      detail: {
        zh: 'Author Diversity Scorer 会把连发的第 2、3 条主帖分别衰减至 0.625×、0.438×。',
        en: 'Author Diversity decays consecutive posts to 0.625× (2nd) and 0.438× (3rd).',
      },
      algorithmRule: 'author_diversity_scorer.rs ((1-0.25)*0.5^pos + 0.25)',
      whyPoints: {
        zh: '按你的真实连发位置逐帖恢复 1.00× 乘数，直接测算出篇均 Phoenix 回升值。',
        en: 'Restores 1.00× multiplier for each clustered position to compute exact mean Phoenix gain.',
      },
    });
  }

  const hashtagPostIds = postAudits.filter((a) => a.post.hashtagCount >= 3).map((a) => a.post.id);
  if (hashtagPostIds.length > 0) {
    accountTodos.push({
      id: 'todo-habit-hashtags',
      scope: 'account',
      priority: 'P1',
      effect: { kind: 'habit_fix_hashtags', postIds: hashtagPostIds },
      affectedPostCount: hashtagPostIds.length,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `spamMult 0.75× → 1.00× (${hashtagPostIds.length} 帖)`,
      action: {
        zh: `标签精简：${hashtagPostIds.length} 条帖使用 ≥3 个 #标签，后续控制在 0–1 个`,
        en: `Hashtag trim: ${hashtagPostIds.length} post(s) use ≥3 hashtags — keep future posts to 0–1`,
      },
      detail: {
        zh: 'Phoenix/Grok 直接理解正文语义，≥3 个标签触发垃圾特征折损（模拟 0.75× 乘数）。',
        en: 'Grok understands post semantics directly; ≥3 hashtags incur spam risk (0.75× penalty).',
      },
      algorithmRule: 'Phoenix Grok NLP · SPAM_HIGH_RECALL',
      whyPoints: {
        zh: '恢复 0.75× → 1.00× 乘数，消除无意义的标签惩罚。',
        en: 'Lifts the 0.75× spam penalty back to 1.00×.',
      },
    });
  }

  const textOnlyWeakIds = postAudits
    .filter(
      (a) =>
        a.post.mediaType === 'text' &&
        !/[?？]/.test(a.post.text) &&
        a.post.views < tier.top20Views,
    )
    .map((a) => a.post.id);
  if (textOnlyWeakIds.length > 0) {
    accountTodos.push({
      id: 'todo-habit-visual',
      scope: 'account',
      priority: 'P2',
      effect: { kind: 'habit_visual_hook', postIds: textOnlyWeakIds, liftMultiplier: 1.45 },
      affectedPostCount: textOnlyWeakIds.length,
      baseAccountDeltaPer1k: 0,
      formulaExpression: `formatLift 1.00× → 1.45× (${textOnlyWeakIds.length} 帖保守估计)`,
      action: {
        zh: `图文升级：${textOnlyWeakIds.length} 条纯文字无提问帖，后续配 1 张截图/图表并在末尾提问`,
        en: `Visual upgrade: ${textOnlyWeakIds.length} text-only post(s) without a question — add 1 visual & closing question`,
      },
      detail: {
        zh: '2025–2026 基准显示原生图片互动率（2.20%）约纯文本（1.12%）的 1.96×；此处按保守 1.45× 乘数估算出净增量。',
        en: 'Native images (2.20% ER) nearly double text-only (1.12%); modeled conservatively at 1.45×.',
      },
      algorithmRule: 'ContClickDwellTimeWeight · Media Format Lift',
      whyPoints: {
        zh: '仅计一次习惯修复，不会在每条纯文字旧帖下面重复加分。',
        en: 'Counted once as a single habit upgrade rather than repeating on every old text post.',
      },
    });
  }

  if (followingToFollower > tier.maxHealthyFollowingRatio) {
    const projectedTweepCred = computeTweepCredEstimate({
      verified: profile.verified,
      accountAgeDays,
      followingToFollower: tier.maxHealthyFollowingRatio,
      maxHealthyFollowingRatio: tier.maxHealthyFollowingRatio,
      followers: profile.followers,
      hasPosts,
      multiHashtagPostPct,
      externalLinkPostPct,
    });
    const tweepCredDelta = Math.max(1, projectedTweepCred - tweepCredEstimate);
    accountTodos.push({
      id: 'todo-acct-ratio',
      scope: 'account',
      priority: followingToFollower > tier.maxHealthyFollowingRatio * 1.5 ? 'P0' : 'P1',
      effect: {
        kind: 'acct_ratio',
        tweepCredDelta,
        targetRatio: tier.maxHealthyFollowingRatio,
      },
      baseAccountDeltaPer1k: 0,
      formulaExpression: `TweepCred ${tweepCredEstimate} → ${projectedTweepCred} (+${tweepCredDelta})`,
      action: {
        zh: `分 3–5 天清理不活跃关注，把关注/粉丝比从 ${followingToFollower}x 降到 ≤ ${tier.maxHealthyFollowingRatio}x`,
        en: `Trim inactive following over 3–5 days to lower ratio from ${followingToFollower}x to ≤ ${tier.maxHealthyFollowingRatio}x`,
      },
      detail: {
        zh: '每天取关不超过 40 个，保留同领域互评账号。TweepCred 独立于单帖 Phoenix 排序分，决定站外召回资格。',
        en: 'Stay under 40 unfollows/day. TweepCred is separate from post score and governs out-of-network eligibility.',
      },
      algorithmRule: 'TweepCred (maxTweepcredForAntiGaming = 65)',
      whyPoints: {
        zh: `按 TweepCred 公式重新代入关注比 ≤ ${tier.maxHealthyFollowingRatio}x 实算得出 +${tweepCredDelta}。`,
        en: `Exact delta computed by re-running the TweepCred estimate at ratio ≤ ${tier.maxHealthyFollowingRatio}x.`,
      },
    });
  }

  accountTodos.push({
    id: 'todo-acct-mutual-replies',
    scope: 'account',
    priority: 'P1',
    effect: { kind: 'acct_mutual_replies', totalWeightGain: 100 },
    rawWeightGain: 100,
    baseAccountDeltaPer1k: 0,
    formulaExpression: '5 × (Reply 5.0 + MutualBoost 15.0) = +100.0',
    action: {
      zh: '今天挑 5 位同领域互关创作者的最新原帖，各留一条 ≥15 字、带观点的回复',
      en: 'Leave 5 substantive (15+ word) replies on recent original posts by mutual niche peers today',
    },
    detail: {
      zh: '互关账号在原帖下的高质量互动触发 BidirectionalFollowReplyWeightBoost (+15.0)，单次合计权重 20.0。',
      en: 'Substantive replies to mutual originals trigger BidirectionalFollowReplyWeightBoost (+15.0), totaling 20.0 each.',
    },
    algorithmRule: 'BidirectionalFollowReplyWeightBoost (+15.0) · ReplyWeight (5.0)',
    whyPoints: {
      zh: '5 次互关原帖互动总信号权重 = 100.0（约等于 141 次点赞的权重等价）。',
      en: '5 mutual original interactions represent 100.0 raw weight (~141 likes equivalent).',
    },
  });

  if (!hasPosts || postsPerWeek < tier.idealPostsPerWeek[0] * 0.7) {
    accountTodos.push({
      id: 'todo-acct-cadence',
      scope: 'account',
      priority: 'P1',
      effect: { kind: 'acct_cadence' },
      baseAccountDeltaPer1k: 0,
      formulaExpression: '48h In-Network Recency · Thunder 活跃池',
      action: {
        zh: '未来 7 天保持每天 1 条原生原创帖（间隔 ≥3 小时），维持 48h 活跃基线',
        en: 'Publish 1 native original post per day for the next 7 days (spaced 3+ hours apart)',
      },
      detail: {
        zh: '超过 48h 的帖子会被移出 For You；持续日更（配 1 张图 + 提问）维持 Thunder 实时召回活跃度。',
        en: 'Posts exit For You after 48h; steady daily originals keep your account active in Thunder.',
      },
      algorithmRule: '48h Cutoff · Thunder In-Network Recency',
      whyPoints: {
        zh: '活跃基线保障分发机会，属于候选池资格动作（不虚标为单帖分数增量）。',
        en: 'Maintains candidate pool eligibility rather than artificially adding to past post scores.',
      },
    });
  }

  const postTodos = postAudits.flatMap((a) => a.todos);
  const unsortedTodos = [...postTodos, ...accountTodos];

  const baseSim = runTodoSimulation(postAudits, unsortedTodos, profile.verified, tweepCredEstimate, {});
  const allCheckedMap: Record<string, boolean> = {};
  for (const t of unsortedTodos) allCheckedMap[t.id] = true;
  const fullSim = runTodoSimulation(postAudits, unsortedTodos, profile.verified, tweepCredEstimate, allCheckedMap);

  const populatedTodos: ActionTodoItem[] = unsortedTodos.map((t) => ({
    ...t,
    baseAccountDeltaPer1k: baseSim.marginalAccountDelta[t.id] ?? 0,
    basePostDeltaPer1k: t.postId ? baseSim.marginalPostDelta[t.id] ?? 0 : undefined,
  }));

  const priorityRank = { P0: 0, P1: 1, P2: 2 };
  const allTodos = [...populatedTodos].sort(
    (a, b) =>
      priorityRank[a.priority] - priorityRank[b.priority] ||
      b.baseAccountDeltaPer1k - a.baseAccountDeltaPer1k ||
      (b.rawWeightGain ?? 0) - (a.rawWeightGain ?? 0),
  );
  const sortedAccountTodos = allTodos.filter((t) => t.scope === 'account');

  const projectedPhoenixPer1k = fullSim.simulatedAccountPhoenixPer1k;
  const maxPhoenixGainPer1k = Number(Math.max(0, projectedPhoenixPer1k - accountPhoenixPer1k).toFixed(2));

  // Benchmarks comparison
  const benchmarks: BenchmarkMetricItem[] = [];
  if (hasPosts) {
    const viewEst = estimatePercentile(medianViews, tier.medianViews, tier.top20Views, tier.top5Views, true);
    benchmarks.push({
      id: 'median_views',
      label: { zh: '单帖中位曝光', en: 'Median views per post' },
      unit: '',
      actual: medianViews,
      tierMedian: tier.medianViews,
      top20: tier.top20Views,
      top5: tier.top5Views,
      higherIsBetter: true,
      status: viewEst.status,
      percentileEstimate: viewEst.percentile,
      hint: {
        zh: `${tier.label.zh}（${tier.rangeLabel}）中位数约 ${tier.medianViews.toLocaleString()}，前 20% 达 ${tier.top20Views.toLocaleString()}。`,
        en: `${tier.label.en} (${tier.rangeLabel}) median is ${tier.medianViews.toLocaleString()}; top 20% reaches ${tier.top20Views.toLocaleString()}.`,
      },
    });

    const erEst = estimatePercentile(engagementRateViews, tier.medianErViews, tier.goodErViews, tier.top5ErViews, true);
    benchmarks.push({
      id: 'er_views',
      label: { zh: '曝光互动率', en: 'Engagement rate (by views)' },
      unit: '%',
      actual: engagementRateViews,
      tierMedian: tier.medianErViews,
      top20: tier.goodErViews,
      top5: tier.top5ErViews,
      higherIsBetter: true,
      status: erEst.status,
      percentileEstimate: erEst.percentile,
      hint: {
        zh: `(赞+评+转+引+藏) / 曝光；同级中位数 ${tier.medianErViews}%。`,
        en: `(Likes + Replies + Reposts + Quotes + Bookmarks) / Views; tier median ${tier.medianErViews}%.`,
      },
    });

    const replyEst = estimatePercentile(
      replyToLikePct,
      tier.targetReplyToLike * 0.65,
      tier.targetReplyToLike,
      tier.targetReplyToLike * 1.8,
      true,
    );
    benchmarks.push({
      id: 'reply_to_like',
      label: { zh: '回复 / 点赞比', en: 'Reply-to-like ratio' },
      unit: '%',
      actual: replyToLikePct,
      tierMedian: Number((tier.targetReplyToLike * 0.65).toFixed(1)),
      top20: tier.targetReplyToLike,
      top5: Number((tier.targetReplyToLike * 1.8).toFixed(1)),
      higherIsBetter: true,
      status: replyEst.status,
      percentileEstimate: replyEst.percentile,
      hint: {
        zh: `回复权重约 7× 点赞（互关原帖 28×），建议保持在 ${tier.targetReplyToLike}% 以上。`,
        en: `Replies weigh ~7× likes (28× for mutual originals); aim for ≥ ${tier.targetReplyToLike}%.`,
      },
    });

    const bmEst = estimatePercentile(
      bookmarkToLikePct,
      tier.targetBookmarkToLike * 0.6,
      tier.targetBookmarkToLike,
      tier.targetBookmarkToLike * 2.0,
      true,
    );
    benchmarks.push({
      id: 'bookmark_to_like',
      label: { zh: '收藏 / 点赞比', en: 'Bookmark-to-like ratio' },
      unit: '%',
      actual: bookmarkToLikePct,
      tierMedian: Number((tier.targetBookmarkToLike * 0.6).toFixed(1)),
      top20: tier.targetBookmarkToLike,
      top5: Number((tier.targetBookmarkToLike * 2.0).toFixed(1)),
      higherIsBetter: true,
      status: bmEst.status,
      percentileEstimate: bmEst.percentile,
      hint: {
        zh: '高收藏通常伴随更长停留时间与更高的复制链接分享率。',
        en: 'High save ratios correlate with longer dwell and copy-link shares.',
      },
    });
  }

  const ratioEst = estimatePercentile(
    followingToFollower,
    tier.maxHealthyFollowingRatio,
    Number((tier.maxHealthyFollowingRatio * 0.55).toFixed(2)),
    Number((tier.maxHealthyFollowingRatio * 0.25).toFixed(2)),
    false,
  );
  benchmarks.push({
    id: 'following_ratio',
    label: { zh: '关注 / 粉丝比', en: 'Following / follower ratio' },
    unit: 'x',
    actual: followingToFollower,
    tierMedian: tier.maxHealthyFollowingRatio,
    top20: Number((tier.maxHealthyFollowingRatio * 0.55).toFixed(2)),
    top5: Number((tier.maxHealthyFollowingRatio * 0.25).toFixed(2)),
    higherIsBetter: false,
    status: ratioEst.status,
    percentileEstimate: ratioEst.percentile,
    hint: {
      zh: `越小越健康，${tier.label.zh}参考上限为 ≤ ${tier.maxHealthyFollowingRatio}x。`,
      en: `Lower is healthier; ${tier.label.en} ceiling is ≤ ${tier.maxHealthyFollowingRatio}x.`,
    },
  });

  const formatDeltaLabel = (t: ActionTodoItem): string => {
    if (t.effect.kind === 'acct_ratio') return `TweepCred +${t.effect.tweepCredDelta}`;
    if (t.effect.kind === 'acct_mutual_replies') return `+${t.effect.totalWeightGain} 权重`;
    if (t.effect.kind === 'acct_shadowban') return '恢复 OON 1.0×';
    if (t.effect.kind === 'acct_cadence') return '维持 48h 活跃';
    return `+${t.baseAccountDeltaPer1k.toFixed(2)} / 1K`;
  };

  const recommendations: GrowthRecommendation[] = allTodos.slice(0, 6).map((t) => ({
    id: t.id,
    priority: t.priority,
    title: t.action,
    currentMetric: t.scope === 'post' ? (t.postExcerpt ?? '') : `${accountPhoenixPer1k.toFixed(2)} / 1K`,
    targetMetric: formatDeltaLabel(t),
    expectedImpact: { zh: formatDeltaLabel(t), en: formatDeltaLabel(t) },
    algorithmRef: t.algorithmRule,
    whyItMatters: t.whyPoints,
    steps: { zh: [t.detail.zh], en: [t.detail.en] },
  }));

  let verdictTone: AccountAnalysisResult['verdictTone'] = 'steady';
  let verdict: { zh: string; en: string };

  if (shadowbanRiskLevel === 'high') {
    verdictTone = 'critical';
    verdict = {
      zh: `篇均 Phoenix 排序分 ${accountPhoenixPer1k.toFixed(2)} / 1K（有效乘数 ${accountModifierProduct.toFixed(2)}×），检测到 ${riskCount} 项可见性高危信号。完成可测算待办预计篇均 +${maxPhoenixGainPer1k.toFixed(2)} / 1K。`,
      en: `Mean Phoenix score ${accountPhoenixPer1k.toFixed(2)} / 1K (${accountModifierProduct.toFixed(2)}× multiplier) with ${riskCount} high-risk visibility signals. Quantified fixes project +${maxPhoenixGainPer1k.toFixed(2)} / 1K.`,
    };
  } else if (!hasPosts) {
    verdictTone = 'steady';
    verdict = {
      zh: `已按公开资料估出 TweepCred ${tweepCredEstimate}（关注比 ${followingToFollower}x，65 为源码反作弊线）。免费公开接口暂未返回时间线推文（非账号异常）。`,
      en: `TweepCred estimate ${tweepCredEstimate} (ratio ${followingToFollower}x vs 65 baseline). Free public endpoints did not return timeline posts (not an account issue).`,
    };
  } else if (accountPhoenixPer1k >= tierBench.goodPer1k && accountModifierProduct >= 0.9) {
    verdictTone = 'strong';
    verdict = {
      zh: `篇均 Phoenix 排序分 ${accountPhoenixPer1k.toFixed(2)} / 1K（同级前 20% 基准 ${tierBench.goodPer1k} / 1K，有效乘数 ${accountModifierProduct.toFixed(2)}×），TweepCred 预估 ${tweepCredEstimate}。`,
      en: `Mean Phoenix score ${accountPhoenixPer1k.toFixed(2)} / 1K (top-20% target ${tierBench.goodPer1k} / 1K, ${accountModifierProduct.toFixed(2)}× multiplier), TweepCred ~${tweepCredEstimate}.`,
    };
  } else {
    verdictTone = 'steady';
    verdict = {
      zh: `篇均 Phoenix 排序分 ${accountPhoenixPer1k.toFixed(2)} / 1K（有效乘数 ${accountModifierProduct.toFixed(2)}×，同级中位 ${tierBench.medianPer1k} / 1K）。全做完去重待办后，预计篇均升至 ${projectedPhoenixPer1k.toFixed(2)} / 1K（+${maxPhoenixGainPer1k.toFixed(2)}）。`,
      en: `Mean Phoenix score ${accountPhoenixPer1k.toFixed(2)} / 1K (${accountModifierProduct.toFixed(2)}× multiplier vs ${tierBench.medianPer1k} / 1K median). Completing all deduplicated actions projects ${projectedPhoenixPer1k.toFixed(2)} / 1K (+${maxPhoenixGainPer1k.toFixed(2)}).`,
    };
  }

  return {
    profile,
    tier,
    accountPhoenixPer1k,
    accountPhoenixPerImpression,
    accountRawPhoenixPer1k,
    accountModifierProduct,
    tierMedianPhoenixPer1k: tierBench.medianPer1k,
    tierGoodPhoenixPer1k: tierBench.goodPer1k,
    phoenixVsTierRatio,
    projectedPhoenixPer1k,
    maxPhoenixGainPer1k,
    tweepCredEstimate,
    formulaComponents,
    postAudits,
    accountTodos: sortedAccountTodos,
    allTodos,
    verdict,
    verdictTone,
    coreReadings: {
      postsPerWeek,
      cadenceStatus,
      clusteredPairs,
      medianViews,
      viewsVsTierRatio,
      engagementRateViews,
      erGrade,
      trendDirection,
      trendDeltaPct,
    },
    ratios: {
      followingToFollower,
      followerToFollowing,
      replyToLikePct,
      repostQuoteToLikePct,
      bookmarkToLikePct,
      viewToFollowerPct,
      externalLinkPostPct,
      multiHashtagPostPct,
      nativeMediaPct,
      avgCharLength,
      accountAgeDays,
    },
    formatBreakdown,
    shadowbanSignals,
    shadowbanRiskLevel,
    benchmarks,
    recommendations,
  };
}

interface PostMutation {
  addedWeight: number;
  removeLinkPenalty: boolean;
  removeDiversityPenalty: boolean;
  removeSpamPenalty: boolean;
  visualLiftMultiplier: number;
}

function evaluateTodoSet(
  postAudits: PostAuditReport[],
  todos: ActionTodoItem[],
  isPremium: boolean,
  baseTweepCred: number,
  checkedIds: Record<string, boolean>,
  forceMutualReplyPostId?: string,
): {
  accountMeanPer1k: number;
  postsMap: Record<string, PostPhoenixBreakdown>;
  tweepCred: number;
} {
  const mutations = new Map<string, PostMutation>();
  const getMut = (postId: string): PostMutation => {
    let m = mutations.get(postId);
    if (!m) {
      m = {
        addedWeight: 0,
        removeLinkPenalty: false,
        removeDiversityPenalty: false,
        removeSpamPenalty: false,
        visualLiftMultiplier: 1.0,
      };
      mutations.set(postId, m);
    }
    return m;
  };

  let tweepCred = baseTweepCred;

  for (const todo of todos) {
    if (!checkedIds[todo.id]) continue;
    const eff = todo.effect;
    switch (eff.kind) {
      case 'post_reply_live': {
        const m = getMut(eff.postId);
        m.addedWeight += forceMutualReplyPostId === eff.postId ? eff.mutualAddedWeight : eff.addedWeight;
        break;
      }
      case 'post_self_reply':
      case 'post_quote_amplify':
      case 'post_reply_quote': {
        getMut(eff.postId).addedWeight += eff.addedWeight;
        break;
      }
      case 'post_link_repost': {
        getMut(eff.postId).removeLinkPenalty = true;
        break;
      }
      case 'habit_fix_links': {
        for (const pid of eff.postIds) getMut(pid).removeLinkPenalty = true;
        break;
      }
      case 'habit_fix_spacing': {
        for (const pid of eff.postIds) getMut(pid).removeDiversityPenalty = true;
        break;
      }
      case 'habit_fix_hashtags': {
        for (const pid of eff.postIds) getMut(pid).removeSpamPenalty = true;
        break;
      }
      case 'habit_visual_hook': {
        for (const pid of eff.postIds) {
          const m = getMut(pid);
          m.visualLiftMultiplier = Math.max(m.visualLiftMultiplier, eff.liftMultiplier);
        }
        break;
      }
      case 'acct_ratio': {
        tweepCred = Math.min(96, baseTweepCred + eff.tweepCredDelta);
        break;
      }
      case 'acct_shadowban':
      case 'acct_mutual_replies':
      case 'acct_cadence':
        break;
    }
  }

  const postsMap: Record<string, PostPhoenixBreakdown> = {};
  let sumFinal = 0;
  for (const audit of postAudits) {
    const mut = mutations.get(audit.post.id);
    const computed = computePostPhoenixScore(
      audit.post,
      isPremium,
      audit.phoenix.diversityPosition,
      mut,
    );
    postsMap[audit.post.id] = computed;
    sumFinal += computed.finalPer1kViews;
  }

  const accountMeanPer1k =
    postAudits.length > 0 ? Number((sumFinal / postAudits.length).toFixed(2)) : 0;

  return { accountMeanPer1k, postsMap, tweepCred };
}

function runTodoSimulation(
  postAudits: PostAuditReport[],
  todos: ActionTodoItem[],
  isPremium: boolean,
  baseTweepCred: number,
  checkedIds: Record<string, boolean>,
): TodoSimulationSummary {
  const baseEval = evaluateTodoSet(postAudits, todos, isPremium, baseTweepCred, {});
  const curEval = evaluateTodoSet(postAudits, todos, isPremium, baseTweepCred, checkedIds);

  const marginalAccountDelta: Record<string, number> = {};
  const marginalPostDelta: Record<string, number> = {};
  const marginalMutualPostDelta: Record<string, number> = {};

  for (const todo of todos) {
    const isChecked = Boolean(checkedIds[todo.id]);
    const toggled: Record<string, boolean> = { ...checkedIds, [todo.id]: !isChecked };
    const altEval = evaluateTodoSet(postAudits, todos, isPremium, baseTweepCred, toggled);

    const accDelta = isChecked
      ? curEval.accountMeanPer1k - altEval.accountMeanPer1k
      : altEval.accountMeanPer1k - curEval.accountMeanPer1k;
    marginalAccountDelta[todo.id] = Number(Math.max(0, accDelta).toFixed(2));

    if (todo.postId) {
      const curPost = curEval.postsMap[todo.postId]?.finalPer1kViews ?? 0;
      const altPost = altEval.postsMap[todo.postId]?.finalPer1kViews ?? 0;
      const pDelta = isChecked ? curPost - altPost : altPost - curPost;
      marginalPostDelta[todo.id] = Number(Math.max(0, pDelta).toFixed(2));

      if (todo.effect.kind === 'post_reply_live') {
        const mutualChecked: Record<string, boolean> = { ...checkedIds, [todo.id]: true };
        const baseForMutual = isChecked ? altEval : curEval;
        const mutEval = evaluateTodoSet(
          postAudits,
          todos,
          isPremium,
          baseTweepCred,
          mutualChecked,
          todo.effect.postId,
        );
        const mCur = mutEval.postsMap[todo.postId]?.finalPer1kViews ?? 0;
        const mBase = baseForMutual.postsMap[todo.postId]?.finalPer1kViews ?? 0;
        marginalMutualPostDelta[todo.id] = Number(Math.max(0, mCur - mBase).toFixed(2));
      }
    }
  }

  return {
    baseAccountPhoenixPer1k: baseEval.accountMeanPer1k,
    simulatedAccountPhoenixPer1k: curEval.accountMeanPer1k,
    accountDeltaPer1k: Number(Math.max(0, curEval.accountMeanPer1k - baseEval.accountMeanPer1k).toFixed(2)),
    baseTweepCred,
    simulatedTweepCred: curEval.tweepCred,
    tweepCredDelta: Math.max(0, curEval.tweepCred - baseTweepCred),
    simulatedPosts: curEval.postsMap,
    marginalAccountDelta,
    marginalPostDelta,
    marginalMutualPostDelta,
  };
}

/**
 * Live counterfactual simulation: recomputes every post and every remaining To-Do's exact
 * marginal Phoenix (/1K) delta whenever the user checks or unchecks any item.
 */
export function simulateCheckedTodos(
  analysis: AccountAnalysisResult,
  checkedIds: Record<string, boolean>,
): TodoSimulationSummary {
  return runTodoSimulation(
    analysis.postAudits,
    analysis.allTodos,
    analysis.profile.verified,
    analysis.tweepCredEstimate,
    checkedIds,
  );
}

export function parseUnderTheHoodJson(rawInput: string): UnderTheHoodAudit {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      rawValid: false,
      status: 'unknown',
      findings: [],
      affectedPostCount: 0,
      countriesWithheld: [],
      summary: {
        zh: '粘贴或上传从 x.com/i/jf/under_the_hood 下载的 JSON 文件。',
        en: 'Paste or upload the JSON file downloaded from x.com/i/jf/under_the_hood.',
      },
    };
  }

  let parsed: unknown = null;
  let rawValid = false;
  try {
    parsed = JSON.parse(trimmed);
    rawValid = true;
  } catch {
    rawValid = false;
  }

  const normalizedText = rawValid ? JSON.stringify(parsed) : trimmed;
  const findings: UnderTheHoodFinding[] = [];
  const seen = new Set<string>();

  const labelCatalog: Array<{
    regex: RegExp;
    label: string;
    severity: UnderTheHoodFinding['severity'];
    category: UnderTheHoodFinding['category'];
    explanation: { zh: string; en: string };
    action: { zh: string; en: string };
  }> = [
    {
      regex: /SPAM_HIGH_RECALL|HighRecallSpam|SpamHighRecall/i,
      label: 'SPAM_HIGH_RECALL',
      severity: 'high',
      category: 'spam',
      explanation: {
        zh: '触发自动反垃圾高召回标签，搜索与 For You 推荐范围被显著收窄。',
        en: 'Triggered high-recall anti-spam classification, restricting Search and For You visibility.',
      },
      action: {
        zh: '暂停活动 48–72 小时，删除重复文案和外链密集帖，停止批量短评。',
        en: 'Pause activity 48–72h, remove repetitive or link-heavy posts, and stop rapid generic replies.',
      },
    },
    {
      regex: /DoNotAmplify|DO_NOT_AMPLIFY|Deamplify/i,
      label: 'DoNotAmplify',
      severity: 'high',
      category: 'amplification',
      explanation: {
        zh: '禁止算法放大标签：停止向非关注者的 For You 和探索页推送。',
        en: 'Explicit de-amplification label barring non-follower For You and Explore distribution.',
      },
      action: {
        zh: '删除被打标帖子，并在设置中检查是否误开敏感媒体标记。',
        en: 'Delete flagged posts and verify your sensitive media setting is off.',
      },
    },
    {
      regex: /SearchBlacklist|SearchBan|SEARCH_BAN|ExcludeFromSearch/i,
      label: 'SearchBlacklist / SearchBan',
      severity: 'high',
      category: 'search',
      explanation: {
        zh: '搜索屏蔽标签：帖子在 X 站内搜索中对非关注者不可见。',
        en: 'Search exclusion label hiding posts from organic X search results.',
      },
      action: {
        zh: '保持 3–7 天无外链、无多余标签的清洁状态，满一周后用无痕窗口复测。',
        en: 'Maintain 3–7 days of clean posting without body links or hashtag blocks, then retest logged out.',
      },
    },
    {
      regex: /ReplyDeboost|GhostBan|AbusiveBehavior|LowQualityReply|DownrankReply/i,
      label: 'ReplyDeboost / GhostBan',
      severity: 'high',
      category: 'reply',
      explanation: {
        zh: '回复降权标签：在他人帖子下的回复被折叠至 “Show more replies” 之后。',
        en: 'Reply visibility penalty collapsing comments behind "Show more replies".',
      },
      action: {
        zh: '7–14 天内避免在热门帖下密集抢评，恢复后仅发表具体、非重复的回复。',
        en: 'Avoid rapid-fire commenting under viral threads for 7–14 days; resume with substantive replies.',
      },
    },
    {
      regex: /NSFW|NsfwHighPrecision|SensitiveMedia|Gore|Graphic/i,
      label: 'NSFW / SensitiveMedia',
      severity: 'medium',
      category: 'amplification',
      explanation: {
        zh: '敏感媒体标签：开启安全搜索的用户将看不到相关帖子。',
        en: 'Sensitive media flag filtering posts for users with Safe Search enabled.',
      },
      action: {
        zh: '检查 Settings -> Privacy -> Your posts 中的敏感媒体开关。',
        en: 'Check your sensitive media toggle under Settings -> Privacy -> Your posts.',
      },
    },
  ];

  for (const item of labelCatalog) {
    if (item.regex.test(normalizedText) && !seen.has(item.label)) {
      seen.add(item.label);
      findings.push({
        label: item.label,
        severity: item.severity,
        category: item.category,
        explanation: item.explanation,
        action: item.action,
      });
    }
  }

  let affectedPostCount = 0;
  const countriesWithheld: string[] = [];

  if (rawValid && parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const postList =
      obj.post_level_visibility_filtering ??
      obj.flagged_posts ??
      obj.posts ??
      obj.restricted_posts;
    if (Array.isArray(postList)) {
      affectedPostCount = postList.length;
    }

    const withheld = obj.country_withheld_content ?? obj.withheld_in_countries ?? obj.legal_restrictions;
    if (Array.isArray(withheld)) {
      for (const entry of withheld) {
        if (typeof entry === 'string') {
          countriesWithheld.push(entry);
        } else if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const country = rec.country ?? rec.country_code ?? rec.jurisdiction;
          if (typeof country === 'string') countriesWithheld.push(country);
        }
      }
    }
  }

  if (countriesWithheld.length > 0) {
    findings.push({
      label: `CountryWithheld (${countriesWithheld.join(', ')})`,
      severity: 'medium',
      category: 'legal',
      explanation: {
        zh: `存在地区合规可见性限制：${countriesWithheld.join(', ')}。`,
        en: `Regional legal withholding active in: ${countriesWithheld.join(', ')}.`,
      },
      action: {
        zh: '查看报告内对应的 post_id；该限制仅在对应国家或地区生效。',
        en: 'Inspect the referenced post IDs; this restriction applies only inside those jurisdictions.',
      },
    });
  }

  if (findings.length === 0) {
    return {
      rawValid,
      status: rawValid ? 'clean' : 'unknown',
      findings: [],
      affectedPostCount,
      countriesWithheld,
      summary: rawValid
        ? {
            zh: '未检测到限流标签（SPAM_HIGH_RECALL、DoNotAmplify、SearchBlacklist、ReplyDeboost 均为 0）。若曝光偏低，主要源于互动权重而非账号受限。',
            en: 'No visibility labels found (SPAM_HIGH_RECALL, DoNotAmplify, SearchBlacklist, ReplyDeboost are all clear). Low reach is likely ranking-related rather than a ban.',
          }
        : {
            zh: '无法解析为有效 JSON，且未匹配到已知限流标签字段。请粘贴完整的 JSON 文件内容。',
            en: 'Input is not valid JSON and contains no recognized label keys. Paste the complete JSON file.',
          },
    };
  }

  return {
    rawValid,
    status: 'restricted',
    findings,
    affectedPostCount,
    countriesWithheld,
    summary: {
      zh: `识别到 ${findings.length} 类可见性过滤标签${affectedPostCount > 0 ? `（涉及 ${affectedPostCount} 条帖子）` : ''}。`,
      en: `Found ${findings.length} active visibility-filtering label(s)${affectedPostCount > 0 ? ` across ${affectedPostCount} post(s)` : ''}.`,
    },
  };
}

export function simulateTweetDraft(input: DraftSimulationInput): DraftSimulationResult {
  const text = input.text.trim();
  const charLen = text.length;
  const lines = text.split(/\n+/).filter((l) => l.trim().length > 0);
  const firstLine = lines[0] ?? '';
  const hasUrlInBody = /https?:\/\/\S+|www\.\S+/i.test(text);
  const hashtagMatches = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const hashtagCount = hashtagMatches.length;
  const hasQuestion = /[?？]/.test(text);
  const hasNumbersOrData = /\d+(%|\+|x|×|ms|s|k|m|万|倍)/i.test(text);
  const hasListStructure = lines.length >= 3 || /(^|\n)\s*([-•*]|\d+[.)、])\s+/m.test(text);
  const isAllCapsSpam = charLen >= 20 && text === text.toUpperCase() && /[A-Z]{10,}/.test(text);

  const warnings: Array<{ zh: string; en: string }> = [];
  const optimizations: Array<{ zh: string; en: string }> = [];

  if (charLen > 0 && charLen < 40) {
    optimizations.push({
      zh: '正文不足 40 字，停留概率 P(Dwell 10s+) 较低；补充一个具体数字或案例更容易让读者停下来。',
      en: 'Under 40 characters limits P(Dwell 10s+); add a concrete number or short example.',
    });
  }
  if (!hasListStructure && charLen > 140) {
    optimizations.push({
      zh: '超过 140 字但缺少分段，建议拆分段落或使用列表提升停留时长。',
      en: 'Break long text into short paragraphs or bullets to reduce scroll-past rate.',
    });
  }
  if (!hasQuestion) {
    optimizations.push({
      zh: '结尾没有明确提问；加一个易回答的具体问题可提高 P(Reply)（权重 5.0 ≈ 7× 点赞）。',
      en: 'Add a specific closing question to lift P(Reply) (weight 5.0 ≈ 7× like).',
    });
  }
  if (input.mediaType !== 'photo' && input.mediaType !== 'video' && input.mediaType !== 'article') {
    optimizations.push({
      zh: '附带一张原生图片、数据表或短视频，通常能提高停留与复制链接分享概率。',
      en: 'Attach a native visual, table, or short video to lift dwell and copy-link shares.',
    });
  }

  // Predict action probabilities per impression from draft signals
  const mediaBoost =
    input.mediaType === 'video'
      ? 1.45
      : input.mediaType === 'photo'
        ? 1.32
        : input.mediaType === 'article'
          ? 1.25
          : input.mediaType === 'link'
            ? 0.65
            : 1.0;

  const pLike = charLen === 0 ? 0 : clamp((0.008 + (hasNumbersOrData ? 0.006 : 0) + (hasListStructure ? 0.004 : 0)) * mediaBoost, 0.001, 0.06);
  const pRepost = charLen === 0 ? 0 : clamp((0.0012 + (hasNumbersOrData ? 0.0015 : 0)) * mediaBoost, 0.0002, 0.015);
  const pQuote = charLen === 0 ? 0 : clamp((0.0004 + (hasNumbersOrData ? 0.0006 : 0) + (hasQuestion ? 0.0004 : 0)) * mediaBoost, 0.0001, 0.008);
  const pReply = charLen === 0 ? 0 : clamp((0.0007 + (hasQuestion ? 0.0028 : 0) + (hasNumbersOrData ? 0.0006 : 0)) * (input.targetsMutualConversation ? 1.35 : 1.0), 0.0001, 0.02);
  const pMutualReply = charLen === 0 ? 0 : clamp(input.targetsMutualConversation && hasQuestion ? 0.0012 : input.targetsMutualConversation ? 0.0005 : 0.0001, 0, 0.006);
  const pCopyLink = charLen === 0 ? 0 : clamp((0.00015 + (hasListStructure && hasNumbersOrData ? 0.00055 : 0)) * (mediaBoost >= 1.25 ? 1.25 : 0.7), 0, 0.004);
  const pDwell10s = charLen === 0 ? 0 : clamp((0.025 + (charLen >= 90 && charLen <= 650 ? 0.03 : 0) + (hasListStructure ? 0.025 : 0) + (firstLine.length > 0 && firstLine.length <= 95 ? 0.01 : 0)) * mediaBoost, 0.005, 0.35);

  const pNotInterested =
    (isAllCapsSpam ? 0.0006 : 0) + (hashtagCount >= 3 ? 0.00025 : 0) + (hasUrlInBody && !input.isPremium ? 0.00018 : 0);
  const pMute = isAllCapsSpam ? 0.00015 : 0;
  const pReport = isAllCapsSpam && hasUrlInBody ? 0.00005 : 0;

  const contribLike = pLike * PHOENIX_WEIGHTS.like * 1000;
  const contribRepost = pRepost * PHOENIX_WEIGHTS.repost * 1000;
  const contribQuote = pQuote * PHOENIX_WEIGHTS.quote * 1000;
  const contribReply = pReply * PHOENIX_WEIGHTS.reply * 1000;
  const contribMutualReply = pMutualReply * (PHOENIX_WEIGHTS.reply + PHOENIX_WEIGHTS.mutualReplyBoost) * 1000;
  const contribCopyLink = pCopyLink * PHOENIX_WEIGHTS.shareCopyLink * 1000;
  const contribDwell = pDwell10s * PHOENIX_WEIGHTS.dwell10s * 1000;
  const contribNeg =
    (pNotInterested * PHOENIX_WEIGHTS.notInterested +
      pMute * PHOENIX_WEIGHTS.muteAuthor +
      pReport * PHOENIX_WEIGHTS.report) *
    1000;

  const rawPositivePer1k = Number(
    (contribLike + contribRepost + contribQuote + contribReply + contribMutualReply + contribCopyLink + contribDwell).toFixed(2),
  );
  const rawNegativePer1k = Number(contribNeg.toFixed(2));

  let linkMultiplier = 1.0;
  if (hasUrlInBody) {
    if (!input.isPremium) {
      linkMultiplier = 0.35;
      warnings.push({
        zh: '正文含外链且未开启 X Premium，按 0.35× 折损模拟；建议将 URL 移至第一条评论。',
        en: 'External URL in body on a free account applies 0.35×; move the link to the first reply.',
      });
    } else {
      linkMultiplier = 0.7;
      warnings.push({
        zh: '正文含外链仍按 0.70× 折损模拟，重要帖子建议改放第一条评论。',
        en: 'Body links still apply a 0.70× penalty; placing the URL in the first reply is safer.',
      });
    }
  } else if (input.linkInFirstReply) {
    linkMultiplier = 1.0;
  }

  let spamMultiplier = 1.0;
  if (hashtagCount >= 3) {
    spamMultiplier = 0.75;
    warnings.push({
      zh: `包含 ${hashtagCount} 个标签；≥3 个 Hashtag 按 0.75× 垃圾特征折损模拟，建议保留 0–1 个。`,
      en: `${hashtagCount} hashtags trigger a 0.75× spam multiplier. Keep 0–1.`,
    });
  } else if (hashtagCount === 2) {
    optimizations.push({
      zh: '建议将标签精简到 0–1 个。',
      en: 'Trim hashtags down to 0–1.',
    });
  }

  if (isAllCapsSpam) {
    warnings.push({
      zh: '全大写英文容易拉高“不感兴趣 (-55.72)”与“举报 (-234)”概率，可能直接拖入负分区。',
      en: 'ALL-CAPS copy raises Not Interested (-55.72) and Report (-234) risk, risking the Negative Band.',
    });
  }

  let diversityMultiplier = 1.0;
  if (input.hoursSinceLastPost < 0.5) {
    diversityMultiplier = authorDiversityMultiplier(2);
    warnings.push({
      zh: `距上一条主帖仅 ${input.hoursSinceLastPost} 小时，Author Diversity 将衰减至 ${diversityMultiplier.toFixed(2)}×。建议间隔 3 小时以上。`,
      en: `${input.hoursSinceLastPost}h since last post triggers Author Diversity decay (${diversityMultiplier.toFixed(2)}×). Wait 3+ hours.`,
    });
  } else if (input.hoursSinceLastPost < 2.5) {
    diversityMultiplier = authorDiversityMultiplier(1);
    warnings.push({
      zh: `距上一条主帖不足 2.5 小时，将触发 ${diversityMultiplier.toFixed(2)}× 的连发衰减。`,
      en: `Under 2.5h since last post applies a ${diversityMultiplier.toFixed(2)}× Author Diversity decay.`,
    });
  }

  const combinedMultiplier = Number((diversityMultiplier * linkMultiplier * spamMultiplier).toFixed(3));
  const predictedPhoenixPer1k =
    charLen === 0
      ? 0
      : Number((rawPositivePer1k * combinedMultiplier + rawNegativePer1k).toFixed(2));
  const predictedPerImpression = Number((predictedPhoenixPer1k / 1000).toFixed(5));
  const inNegativeBand = predictedPhoenixPer1k < 0;

  let negativeRiskScore = 8;
  if (hashtagCount >= 3) negativeRiskScore += 25;
  if (hasUrlInBody && !input.isPremium) negativeRiskScore += 22;
  if (isAllCapsSpam) negativeRiskScore += 28;
  if (input.hoursSinceLastPost < 1) negativeRiskScore += 14;
  negativeRiskScore = clamp(negativeRiskScore, 5, 95);

  const premiumLift = input.isPremium ? 1.25 : 1.0;
  const estimatedOonReachMultiplier = inNegativeBand
    ? 0.05
    : Number(clamp((predictedPhoenixPer1k / 35) * premiumLift, 0.1, 4.5).toFixed(2));

  return {
    predictedPhoenixPer1k,
    predictedPerImpression,
    rawPositivePer1k,
    rawNegativePer1k,
    inNegativeBand,
    estimatedOonReachMultiplier,
    diversityMultiplier: Number(diversityMultiplier.toFixed(2)),
    linkMultiplier: Number(linkMultiplier.toFixed(2)),
    spamMultiplier: Number(spamMultiplier.toFixed(2)),
    combinedMultiplier,
    dwellPotential: Math.round(clamp((pDwell10s / 0.2) * 100, 5, 100)),
    negativeRiskScore,
    signalBreakdown: [
      {
        key: 'dwell',
        label: { zh: '停留 10s+ (0.385 × P)', en: 'Dwell 10s+ (0.385 × P)' },
        contribution: Number(contribDwell.toFixed(2)),
        polarity: 'positive',
        note: { zh: '由字数、分段与原生媒体驱动。', en: 'Driven by length, structure, and media.' },
      },
      {
        key: 'mutual_reply',
        label: { zh: '互关原帖回复 (20.0 × P)', en: 'Mutual reply (20.0 × P)' },
        contribution: Number(contribMutualReply.toFixed(2)),
        polarity: 'positive',
        note: { zh: '发布后前 30 分钟积极回复互关评论触发。', en: 'Triggered by early mutual engagement.' },
      },
      {
        key: 'reply',
        label: { zh: '普通评论 (5.0 × P)', en: 'Reply (5.0 × P)' },
        contribution: Number(contribReply.toFixed(2)),
        polarity: 'positive',
        note: { zh: '结尾提问直接抬升评论概率。', en: 'Closing questions lift P(Reply).' },
      },
      {
        key: 'copy_link',
        label: { zh: '复制链接分享 (20.0 × P)', en: 'Copy-link share (20.0 × P)' },
        contribution: Number(contribCopyLink.toFixed(2)),
        polarity: 'positive',
        note: { zh: '结构化清单与数据对比最易被站外分享。', en: 'Checklists and data drive off-platform shares.' },
      },
      {
        key: 'repost_quote',
        label: { zh: '转发/引用 (1.0 / 5.0 × P)', en: 'Repost & Quote' },
        contribution: Number((contribRepost + contribQuote).toFixed(2)),
        polarity: 'positive',
        note: { zh: '数据密度与视觉附件提升传播意愿。', en: 'Concrete data and visuals lift shares.' },
      },
      {
        key: 'like',
        label: { zh: '点赞 (0.708 × P)', en: 'Like (0.708 × P)' },
        contribution: Number(contribLike.toFixed(2)),
        polarity: 'positive',
        note: { zh: '基础正向信号。', en: 'Baseline positive confirmation.' },
      },
      ...(rawNegativePer1k < 0
        ? [
            {
              key: 'negative',
              label: { zh: '负反馈惩罚 (NI/Mute/Report)', en: 'Negative feedback' },
              contribution: rawNegativePer1k,
              polarity: 'negative' as const,
              note: { zh: '全大写、标签堆砌或强硬外链推高负反馈概率。', en: 'Spam patterns drive negative weights.' },
            },
          ]
        : []),
    ],
    warnings,
    optimizations,
  };
}
