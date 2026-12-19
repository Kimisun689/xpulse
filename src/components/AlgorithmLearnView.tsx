import { ChevronDown, ExternalLink } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EVOLUTION_COMPARISON, PHOENIX_ACTION_WEIGHTS } from '../data/algorithmData';
import { computePhoenixFormulaDemo } from '../engine/analyzer';
import type { Lang, PhoenixFormulaInput } from '../types/algorithm';

interface AlgorithmLearnViewProps {
  lang: Lang;
}

const PRESETS: Array<{
  id: string;
  label: { zh: string; en: string };
  values: PhoenixFormulaInput;
}> = [
  {
    id: 'likes_only',
    label: { zh: '只有点赞（无评论）', en: 'Likes only (no replies)' },
    values: {
      like: 0.18,
      repost: 0.01,
      follow: 0,
      quote: 0,
      reply: 0,
      mutualReply: 0,
      copyLink: 0,
      dwell10s: 0.05,
      notInterested: 0,
      mute: 0,
      report: 0,
    },
  },
  {
    id: 'mutual_share',
    label: { zh: '互关对话 + 收藏分享', en: 'Mutual reply + link share' },
    values: {
      like: 0.15,
      repost: 0.03,
      follow: 0.01,
      quote: 0.02,
      reply: 0.05,
      mutualReply: 0.04,
      copyLink: 0.03,
      dwell10s: 0.45,
      notInterested: 0,
      mute: 0,
      report: 0,
    },
  },
  {
    id: 'negative_hit',
    label: { zh: '轻微举报 / 静音风险', en: 'Report / mute risk' },
    values: {
      like: 0.25,
      repost: 0.04,
      follow: 0,
      quote: 0.01,
      reply: 0.04,
      mutualReply: 0,
      copyLink: 0.01,
      dwell10s: 0.2,
      notInterested: 0.01,
      mute: 0.008,
      report: 0.004,
    },
  },
];

const PIPELINE_STAGES = [
  {
    name: 'Thunder + Two-Tower',
    what: {
      zh: '双路召回：Thunder 内存索引秒级拉取你关注的人的新帖；Phoenix Two-Tower 向量和 SimClusters 负责召回你没关注但可能感兴趣的站外帖子。',
      en: 'Dual retrieval: Thunder serves in-network posts from memory; Phoenix Two-Tower and SimClusters fetch out-of-network candidates.',
    },
    action: {
      zh: '创作者该做什么：保持垂直主题表达，让双塔向量把你稳定归入同一兴趣群体。',
      en: 'Creator action: stay consistent on topic so retrieval embeddings match the right audience.',
    },
  },
  {
    name: 'Pre-Scoring Filters',
    what: {
      zh: '硬性过滤：剔除超过 48 小时的旧帖、重复帖、屏蔽词、已拉黑静音作者以及你不想看到的内容。',
      en: 'Hard gates: removes posts older than 48h, duplicates, muted keywords, and blocked authors.',
    },
    action: {
      zh: '创作者该做什么：超过 48 小时的旧帖不再进入推荐流；想复用高价值内容需发新的 Quote 或新图文。',
      en: 'Creator action: posts exit For You after 48h; recycle winners with a fresh Quote or follow-up post.',
    },
  },
  {
    name: 'Phoenix Transformer',
    what: {
      zh: '概率预测：源自 Grok 的排序模型使用 Candidate Isolation 注意力掩码，独立预测每位观看者执行 ~25 种互动的概率（不会把同批次帖子混在一起比较）。',
      en: 'Probability prediction: Grok-derived model with Candidate Isolation predicts ~25 action probabilities per viewer independently.',
    },
    action: {
      zh: '创作者该做什么：开头两行决定读者是否停下来读（Dwell），结尾提问决定回复概率（Reply）。',
      en: 'Creator action: the first two lines drive dwell; a clear closing question drives reply probability.',
    },
  },
  {
    name: 'Weighted + Diversity + OON',
    what: {
      zh: '综合算分：按 Score = Σ(Weight × P) 求和，再叠加上 Author Diversity（同作者连发指数衰减）与 OON Scorer（站外发现折扣）。',
      en: 'Scoring chain: sums Σ(Weight × P), then applies Author Diversity decay and out-of-network discounts.',
    },
    action: {
      zh: '创作者该做什么：主帖间隔 ≥3 小时避免连发自噬；别在正文塞外链和大串标签。',
      en: 'Creator action: space main posts by 3+ hours and avoid body links or hashtag blocks.',
    },
  },
  {
    name: 'Visibility Filtering',
    what: {
      zh: '可见性过滤：独立于排序器之后执行，落实 DoNotAmplify、SPAM_HIGH_RECALL、SearchBan 与地区合规限制。',
      en: 'Post-ranking enforcement: applies DoNotAmplify, SPAM_HIGH_RECALL, SearchBan, and legal withholdings.',
    },
    action: {
      zh: '创作者该做什么：如果曝光断崖下跌，去 x.com/i/jf/under_the_hood 检查是否被打上可见性标签。',
      en: 'Creator action: if reach drops sharply, audit x.com/i/jf/under_the_hood for active labels.',
    },
  },
];

const FAQS = [
  {
    q: {
      zh: '权重是直接乘以点赞数或评论数吗？',
      en: 'Do weights multiply raw likes and replies?',
    },
    a: {
      zh: '不是。权重乘以的是模型预测的「这位观众会执行该动作的概率」：Score = Σ (Weight × P(Action))。复制链接和举报发生概率很低，所以配置了更大的权重来放大信号。',
      en: 'No. Weights multiply predicted probabilities: Score = Σ (Weight × P(Action)). Rare actions like link-copy shares and reports carry larger weights to balance their low base rates.',
    },
  },
  {
    q: {
      zh: '为什么“作者自己去回复评论”加分这么夸张？',
      en: 'Why does replying back to comments on your own post carry such a high boost?',
    },
    a: {
      zh: '在 2023 年公开的 Heavy Ranker 里，作者回复他人评论的权重高达 +75（约点赞的 150 倍）；在 2026 年 Phoenix 里，互关账号在原帖下的双向回复会触发 +15.0 加成（总权重 20.0，等于点赞的 28 倍）。多轮真实对话是 X 最偏好的信号。',
      en: 'In the 2023 Heavy Ranker, author replies carried +75 (150× a like). In 2026 Phoenix, mutual original-post replies trigger a +15.0 boost (20.0 total, 28× a like). Multi-turn conversation is X’s strongest positive loop.',
    },
  },
  {
    q: {
      zh: 'TweepCred 65 分红线是什么意思？',
      en: 'What is the TweepCred 65 threshold?',
    },
    a: {
      zh: 'TweepCred 是 X 开源代码里衡量账号信誉的 0–100 分（源自 PageRank 图谱与关注/粉丝比）。源码中存在 maxTweepcredForAntiGaming = 65 的阈值：低于 65 分更容易被反作弊与外圈推荐规则收窄触达。',
      en: 'TweepCred is X’s 0–100 reputation score derived from graph authority and following/follower ratio. Code references maxTweepcredForAntiGaming = 65 — accounts below 65 face tighter anti-gaming and discovery limits.',
    },
  },
  {
    q: {
      zh: '被点一次“举报”或“静音”到底有多严重？',
      en: 'How severe is a single report or mute signal?',
    },
    a: {
      zh: '在 xai-value-model/scoring.rs 中存在 Separate Negative Band：只要某条帖子的预测综合得分为负，它就会被归入负分区，直接排在所有正分帖子之后。所以控制标题党、重复话术和刷屏非常重要。',
      en: 'In xai-value-model/scoring.rs, net-negative posts enter a Separate Negative Band ranked below every positive post. Avoiding spam, bait, and rapid flooding protects your reach.',
    },
  },
];

export function AlgorithmLearnView({ lang }: AlgorithmLearnViewProps) {
  const [activeStage, setActiveStage] = useState(0);
  const [probs, setProbs] = useState<PhoenixFormulaInput>(PRESETS[1].values);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const formulaResult = useMemo(() => computePhoenixFormulaDemo(probs), [probs]);

  const positiveRows = PHOENIX_ACTION_WEIGHTS.filter((w) => w.polarity === 'positive');
  const negativeRows = PHOENIX_ACTION_WEIGHTS.filter((w) => w.polarity === 'negative');

  const sliderConfigs: Array<{
    key: keyof PhoenixFormulaInput;
    label: { zh: string; en: string };
    max: number;
    step: number;
    weightLabel: string;
    negative?: boolean;
  }> = [
    { key: 'like', label: { zh: '点赞概率 P(Like)', en: 'P(Like)' }, max: 0.5, step: 0.01, weightLabel: '+0.708' },
    { key: 'repost', label: { zh: '转发概率 P(Repost)', en: 'P(Repost)' }, max: 0.2, step: 0.01, weightLabel: '+1.0' },
    { key: 'follow', label: { zh: '看后关注 P(Follow)', en: 'P(Follow)' }, max: 0.1, step: 0.005, weightLabel: '+4.0' },
    { key: 'quote', label: { zh: '引用概率 P(Quote)', en: 'P(Quote)' }, max: 0.15, step: 0.005, weightLabel: '+5.0' },
    { key: 'reply', label: { zh: '普通评论 P(Reply)', en: 'P(Reply)' }, max: 0.2, step: 0.01, weightLabel: '+5.0' },
    { key: 'mutualReply', label: { zh: '互关原帖评论 P(Mutual Reply)', en: 'P(Mutual Reply)' }, max: 0.15, step: 0.005, weightLabel: '+20.0' },
    { key: 'copyLink', label: { zh: '复制链接分享 P(Copy Link)', en: 'P(Copy Link)' }, max: 0.1, step: 0.005, weightLabel: '+20.0' },
    { key: 'dwell10s', label: { zh: '停留 10s+ 概率 P(Dwell)', en: 'P(Dwell 10s+)' }, max: 1.0, step: 0.05, weightLabel: '+0.385' },
    { key: 'notInterested', label: { zh: '不感兴趣 P(Not Interested)', en: 'P(Not Interested)' }, max: 0.05, step: 0.002, weightLabel: '-55.72', negative: true },
    { key: 'mute', label: { zh: '静音概率 P(Mute)', en: 'P(Mute)' }, max: 0.05, step: 0.002, weightLabel: '-58.8', negative: true },
    { key: 'report', label: { zh: '举报概率 P(Report)', en: 'P(Report)' }, max: 0.02, step: 0.001, weightLabel: '-234.0', negative: true },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-7 lg:px-9">
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-primary">
            {lang === 'zh' ? 'X 推荐算法是怎么运作的' : 'How the X algorithm ranks posts'}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {lang === 'zh'
              ? '依据公开的 xai-org/x-algorithm (2026 Phoenix) 与 twitter/the-algorithm (2023 Heavy Ranker) 整理，先弄懂打分规则，再去看你的账号得分和待办。'
              : 'Based on open-source xai-org/x-algorithm (2026 Phoenix) and twitter/the-algorithm (2023 Heavy Ranker).'}
          </p>
        </div>

        <a
          href="https://github.com/xai-org/x-algorithm"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-mono-num text-xs text-secondary hover:text-primary hover:underline"
        >
          <span>xai-org/x-algorithm</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* 1. Interactive 5-Stage Pipeline */}
      <section className="py-7">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '一、一条帖子进入 For You 信息流的 5 个步骤' : '1. Five stages from publish to For You'}
        </h2>
        <p className="mt-1 text-xs text-muted">
          {lang === 'zh' ? '点击任意阶段查看具体发生什么：' : 'Select any stage to see what happens:'}
        </p>

        <div className="mt-4 grid grid-cols-1 divide-y divide-[var(--border-hairline)] border-y border-hairline md:grid-cols-5 md:divide-x md:divide-y-0">
          {PIPELINE_STAGES.map((stage, idx) => {
            const active = activeStage === idx;
            return (
              <button
                key={stage.name}
                type="button"
                onClick={() => setActiveStage(idx)}
                className={`p-3.5 text-left transition ${
                  active ? 'bg-active text-primary' : 'hover-surface text-secondary'
                }`}
              >
                <div className="font-mono-num text-[11px] text-muted">{idx + 1}</div>
                <div className="mt-1 text-xs font-semibold text-primary">{stage.name}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 border-l-2 border-strong py-1 pl-4 text-xs leading-relaxed">
          <p className="text-primary">{PIPELINE_STAGES[activeStage].what[lang]}</p>
          <p className="mt-1.5 text-secondary">{PIPELINE_STAGES[activeStage].action[lang]}</p>
        </div>
      </section>

      {/* 2. Interactive Phoenix Formula Lab */}
      <section className="border-t border-hairline py-7">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-primary">
              {lang === 'zh' ? '二、互动算分实验室：Score = Σ (权重 × 预测概率)' : '2. Formula lab: Score = Σ (Weight × Probability)'}
            </h2>
            <p className="mt-1 text-xs text-secondary">
              {lang === 'zh'
                ? '拖动概率滑块，直观感受为什么“1 次互关评论 / 复制链接”远胜于单纯刷点赞，以及轻微负反馈为什么能把帖子拖进负分区。'
                : 'Adjust predicted probabilities to see why mutual replies and link-copy shares outweigh likes, and how tiny negative rates push a post into the negative band.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setProbs(preset.values)}
                className="rounded-md border border-hairline px-2.5 py-1 text-secondary hover-surface hover:text-primary"
              >
                {preset.label[lang]}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_320px]">
          {/* Sliders */}
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {sliderConfigs.map((cfg) => {
              const val = probs[cfg.key];
              const pct = `${(val * 100).toFixed(cfg.step < 0.005 ? 1 : 0)}%`;
              return (
                <div key={cfg.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className={cfg.negative ? 'tone-danger font-medium' : 'text-secondary'}>
                      {cfg.label[lang]}
                    </span>
                    <span className="font-mono-num text-primary">
                      {pct}{' '}
                      <span className="text-[11px] text-muted">({cfg.weightLabel})</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={cfg.max}
                    step={cfg.step}
                    value={val}
                    onChange={(e) =>
                      setProbs((prev) => ({ ...prev, [cfg.key]: Number(e.target.value) }))
                    }
                    className="mt-1.5 h-1 w-full cursor-pointer"
                  />
                </div>
              );
            })}
          </div>

          {/* Live Calculated Output */}
          <div className="border-t border-hairline pt-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
            <div className="text-xs text-muted">{lang === 'zh' ? '预测综合排序分' : 'Predicted net score'}</div>
            <div
              className={`mt-1 font-mono-num text-4xl font-semibold tracking-tight ${
                formulaResult.inNegativeBand ? 'tone-danger' : 'text-primary'
              }`}
            >
              {formulaResult.netScore > 0 ? `+${formulaResult.netScore}` : formulaResult.netScore}
            </div>

            {formulaResult.inNegativeBand && (
              <div className="mt-3 border-l-2 border-red-600 py-1 pl-3 text-xs leading-relaxed text-primary dark:border-red-400">
                <strong className="tone-danger">
                  {lang === 'zh' ? '跌入 Separate Negative Band' : 'Entered Separate Negative Band'}
                </strong>
                <div className="mt-0.5 text-secondary">
                  {lang === 'zh'
                    ? '总分为负时，scoring.rs 会把这条帖子直接排在所有正分帖子之后。'
                    : 'Net-negative posts are placed below every positive post in scoring.rs.'}
                </div>
              </div>
            )}

            <dl className="mt-5 space-y-2 border-t border-hairline pt-4 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-secondary">{lang === 'zh' ? '正向累计' : 'Positive sum'}</dt>
                <dd className="font-mono-num text-primary">+{formulaResult.positiveSum}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-secondary">{lang === 'zh' ? '负向扣分' : 'Negative sum'}</dt>
                <dd
                  className={`font-mono-num ${
                    formulaResult.negativeSum < 0 ? 'tone-danger' : 'text-muted'
                  }`}
                >
                  {formulaResult.negativeSum}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-1.5 border-t border-hairline pt-4 text-[11px]">
              {formulaResult.breakdown
                .filter((b) => Math.abs(b.contribution) > 0)
                .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
                .slice(0, 5)
                .map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-2">
                    <span className="truncate text-secondary">{item.label[lang]}</span>
                    <span
                      className={`shrink-0 font-mono-num font-medium ${
                        item.contribution < 0 ? 'tone-danger' : 'text-primary'
                      }`}
                    >
                      {item.contribution > 0 ? `+${item.contribution}` : item.contribution}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Three Hard Algorithmic Rules */}
      <section className="border-t border-hairline py-7">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '三、创作者必须记住的 3 条硬规则' : '3. Three hard rules in the codebase'}
        </h2>
        <div className="mt-4 grid grid-cols-1 divide-y divide-[var(--border-hairline)] border-y border-hairline md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="py-4 md:pr-6">
            <div className="truncate font-mono-num text-xs text-muted">TweepCred ≥ 65</div>
            <div className="mt-1 text-[13px] font-semibold text-primary">
              {lang === 'zh' ? '账号信誉 65 分红线' : '65 reputation baseline'}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              {lang === 'zh'
                ? '关注数远超粉丝数、账龄过短或频繁触发垃圾特征会把 TweepCred 拉到 65 以下，导致外圈推荐与搜索权重收窄。'
                : 'Bloated following ratios, young accounts, or spam traits push TweepCred below 65, restricting anti-gaming and search reach.'}
            </p>
          </div>
          <div className="py-4 md:px-6">
            <div className="truncate font-mono-num text-xs text-muted">author_diversity_scorer.rs</div>
            <div className="mt-1 text-[13px] font-semibold text-primary">
              {lang === 'zh' ? '连发指数衰减' : 'Exponential burst decay'}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              {lang === 'zh'
                ? '公式为 (1 - floor) × decay^position + floor。短时间连发多条主帖会互相吃掉曝光，主帖之间建议间隔 3 小时以上。'
                : 'Formula: (1 - floor) × decay^position + floor. Consecutive posts cannibalize each other — space main posts by 3+ hours.'}
            </p>
          </div>
          <div className="py-4 md:pl-6">
            <div className="truncate font-mono-num text-xs text-muted">48h Cutoff Filter</div>
            <div className="mt-1 text-[13px] font-semibold text-primary">
              {lang === 'zh' ? '48 小时分发窗口' : '48-hour active window'}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary">
              {lang === 'zh'
                ? '超过 48 小时的帖子退出 For You 候选池。发布后前 30–60 分钟及时回复评论，才能把帖子推到下一轮站外流量池。'
                : 'Posts older than 48h leave the For You candidate pool. Replying quickly in the first 30–60 minutes drives out-of-network expansion.'}
            </p>
          </div>
        </div>
      </section>

      {/* 4. Complete Weights Reference (2026 vs 2023) */}
      <section className="border-t border-hairline py-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-primary">
            {lang === 'zh' ? '四、公开评分权重对照表（2026 Phoenix vs 2023 Heavy Ranker）' : '4. Published weights (2026 Phoenix vs 2023 Heavy Ranker)'}
          </h2>
          <span className="font-mono-num text-xs text-muted">param.rs · scoring.rs</span>
        </div>

        <div className="mt-4 overflow-x-auto border-t border-hairline">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hairline text-muted">
                <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '行为' : 'Action'}</th>
                <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '2026 参数' : '2026 param'}</th>
                <th className="whitespace-nowrap py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '2026 权重' : '2026 wt'}</th>
                <th className="whitespace-nowrap py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '相对点赞' : 'vs like'}</th>
                <th className="whitespace-nowrap py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '2023 旧值' : '2023 legacy'}</th>
                <th className="py-2.5 font-medium">{lang === 'zh' ? '说明' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {[...positiveRows, ...negativeRows].map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-primary">{row.name[lang]}</td>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-mono-num text-[11px] text-muted">{row.paramKey}</td>
                  <td
                    className={`whitespace-nowrap py-2.5 pr-4 text-right font-mono-num font-medium ${
                      row.polarity === 'negative' ? 'tone-danger' : 'text-primary'
                    }`}
                  >
                    {row.weight > 0 ? `+${row.weight}` : row.weight}
                  </td>
                  <td
                    className={`whitespace-nowrap py-2.5 pr-4 text-right font-mono-num ${
                      row.polarity === 'negative' ? 'tone-danger' : 'text-secondary'
                    }`}
                  >
                    {row.relativeToLike}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono-num text-muted">
                    {row.legacy2023Weight ?? '—'}
                  </td>
                  <td className="py-2.5 text-secondary">{row.note[lang]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Architecture Evolution */}
      <section className="border-t border-hairline py-7">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '五、2023 与 2026 架构变化' : '5. 2023 vs 2026 architecture'}
        </h2>
        <div className="mt-4 overflow-x-auto border-t border-hairline">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hairline text-muted">
                <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '维度' : 'Area'}</th>
                <th className="py-2.5 pr-4 font-medium">2023 (twitter/the-algorithm)</th>
                <th className="py-2.5 font-medium text-primary">2026 (xai-org/x-algorithm)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {EVOLUTION_COMPARISON.map((row) => (
                <tr key={row.dimension.en}>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-primary">{row.dimension[lang]}</td>
                  <td className="py-2.5 pr-4 text-muted">{row.legacy2023}</td>
                  <td className="py-2.5 text-primary">{row.phoenix2026}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Concise FAQ */}
      <section className="border-t border-hairline py-7">
        <h2 className="text-sm font-semibold text-primary">{lang === 'zh' ? '常见问题' : 'FAQ'}</h2>
        <div className="mt-3 divide-y divide-[var(--border-hairline)] border-t border-hairline">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q.en}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 py-3.5 text-left text-[13px] font-medium text-primary"
                >
                  <span>{item.q[lang]}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && <p className="pb-4 text-xs leading-relaxed text-secondary">{item.a[lang]}</p>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
