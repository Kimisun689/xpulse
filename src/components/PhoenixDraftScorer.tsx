import { useMemo, useState } from 'react';
import { MEDIA_FORMAT_BENCHMARKS } from '../data/algorithmData';
import { simulateTweetDraft } from '../engine/analyzer';
import type { Lang, MediaType } from '../types/algorithm';

interface PhoenixDraftScorerProps {
  lang: Lang;
  defaultPremium: boolean;
}

const PRESETS = {
  strong: {
    zh: '读完 xai-org/x-algorithm 的 Rust + JAX 源码后，整理了 3 条对日常发帖影响最大的规则：\n\n1. 复制链接分享权重约 28× 点赞，能被保存转发的内容最容易出圈\n2. Author Diversity 会在 2 小时内连发时把第 2 条曝光衰减到 0.62×\n3. Grok 语义模型直接理解正文，≥3 个标签反而容易被归为垃圾特征\n\n完整对比图见下方，工具地址放在第一条评论。\n\n你最近发帖时遇到过连发掉量的问题吗？',
    en: 'Three practical takeaways from reading xai-org/x-algorithm:\n\n1. Copy-link shares weigh ~28× likes — referenceable posts travel furthest\n2. Author Diversity decays a second post within 2h down to 0.62×\n3. Grok NLP indexes text directly; ≥3 hashtags add spam risk\n\nComparison table attached; link in the first reply.\n\nHave you noticed reach dropping when posting back-to-back?',
  },
  weak: {
    zh: '快来看我刚发的新文章！！https://myblog.example.com/post-123 #AI #Tech #SaaS #Growth #Startup #Twitter',
    en: 'CHECK OUT MY BRAND NEW BLOG POST RIGHT NOW!! https://myblog.example.com/post-123 #AI #Tech #SaaS #Growth #Startup',
  },
};

export function PhoenixDraftScorer({ lang, defaultPremium }: PhoenixDraftScorerProps) {
  const [text, setText] = useState(PRESETS.strong[lang]);
  const [mediaType, setMediaType] = useState<MediaType>('photo');
  const [isPremium, setIsPremium] = useState(defaultPremium);
  const [hoursSinceLastPost, setHoursSinceLastPost] = useState(4.5);
  const [linkInFirstReply, setLinkInFirstReply] = useState(true);
  const [targetsMutualConversation, setTargetsMutualConversation] = useState(true);

  const sim = useMemo(
    () =>
      simulateTweetDraft({
        text,
        mediaType,
        isPremium,
        hoursSinceLastPost,
        linkInFirstReply,
        targetsMutualConversation,
      }),
    [hoursSinceLastPost, isPremium, linkInFirstReply, mediaType, targetsMutualConversation, text],
  );

  const hashtagCount = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px]">
      {/* Left Draft Editor */}
      <div className="min-w-0 px-6 py-7 lg:px-9">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-hairline pb-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-primary">
              {lang === 'zh' ? '发帖前检查' : 'Draft check'}
            </h1>
            <p className="mt-1 text-sm text-secondary">
              {lang === 'zh'
                ? '在发布前检查正文外链、标签数量、发布间隔衰减与停留/回复潜力。'
                : 'Check body links, hashtag count, post spacing decay, and reply/dwell signals before publishing.'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setText(PRESETS.strong[lang]);
                setMediaType('photo');
                setHoursSinceLastPost(4.5);
                setLinkInFirstReply(true);
              }}
              className="rounded-md border border-hairline px-2.5 py-1 text-secondary hover-surface hover:text-primary"
            >
              {lang === 'zh' ? '填入高分范例' : 'Load strong draft'}
            </button>
            <button
              type="button"
              onClick={() => {
                setText(PRESETS.weak[lang]);
                setMediaType('link');
                setHoursSinceLastPost(0.3);
                setLinkInFirstReply(false);
                setIsPremium(false);
              }}
              className="rounded-md border border-hairline px-2.5 py-1 text-secondary hover-surface hover:text-primary"
            >
              {lang === 'zh' ? '填入反例' : 'Load weak draft'}
            </button>
          </div>
        </div>

        <div className="mt-6">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={9}
            placeholder={lang === 'zh' ? '输入或粘贴准备发布的推文内容...' : 'Write or paste your post draft...'}
            className="w-full rounded-md border border-hairline bg-subtle p-4 text-sm leading-relaxed text-primary placeholder:text-muted focus:border-strong focus:outline-none"
          />
          <div className="mt-2 flex items-center justify-between font-mono-num text-xs text-muted">
            <span>
              {text.trim().length} {lang === 'zh' ? '字符' : 'chars'}
            </span>
            <span className={hashtagCount >= 3 ? 'tone-danger font-medium' : ''}>
              {hashtagCount} {lang === 'zh' ? '个标签' : 'hashtags'}
            </span>
          </div>
        </div>

        {/* Media Format Row */}
        <div className="mt-6 border-t border-hairline pt-6">
          <div className="text-xs font-medium text-secondary">
            {lang === 'zh' ? '附带内容格式' : 'Attached format'}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {(['video', 'photo', 'article', 'text', 'link'] as MediaType[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMediaType(m)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  mediaType === m
                    ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
                    : 'border-hairline text-secondary hover-surface hover:text-primary'
                }`}
              >
                {MEDIA_FORMAT_BENCHMARKS[m].label[lang]}
              </button>
            ))}
          </div>
        </div>

        {/* Cadence & Context Controls */}
        <div className="mt-6 grid grid-cols-1 gap-6 border-t border-hairline pt-6 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-secondary">
                {lang === 'zh' ? '距上一条主帖间隔' : 'Hours since last post'}
              </span>
              <span
                className={`font-mono-num font-medium ${
                  sim.diversityMultiplier < 1 ? 'tone-danger' : 'text-primary'
                }`}
              >
                {hoursSinceLastPost}h · {sim.diversityMultiplier}×
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={12}
              step={0.1}
              value={hoursSinceLastPost}
              onChange={(e) => setHoursSinceLastPost(Number(e.target.value))}
              className="mt-2.5 h-1 w-full cursor-pointer"
            />
            <div className="mt-1 font-mono-num text-[11px] text-muted">
              author_diversity_scorer.rs
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between text-primary">
              <span>X Premium</span>
              <input
                type="checkbox"
                checked={isPremium}
                onChange={(e) => setIsPremium(e.target.checked)}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-primary">
              <span>{lang === 'zh' ? '外链放第一条评论' : 'Link in first reply'}</span>
              <input
                type="checkbox"
                checked={linkInFirstReply}
                onChange={(e) => setLinkInFirstReply(e.target.checked)}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-primary">
              <span>{lang === 'zh' ? '发布后 30 分钟回复评论' : 'Reply actively in first 30 min'}</span>
              <input
                type="checkbox"
                checked={targetsMutualConversation}
                onChange={(e) => setTargetsMutualConversation(e.target.checked)}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Right Formula Inspector Rail */}
      <aside className="border-t border-hairline bg-subtle/40 px-6 py-7 lg:border-l lg:border-t-0">
        <div className="flex items-baseline justify-between pb-5">
          <div>
            <div className="text-xs text-muted">
              {lang === 'zh' ? '预测 Phoenix 排序分' : 'Predicted Phoenix score'}
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span
                className={`font-mono-num text-3xl font-semibold tracking-tight ${
                  sim.inNegativeBand ? 'tone-danger' : 'text-primary'
                }`}
              >
                {sim.predictedPhoenixPer1k.toFixed(2)}
              </span>
              <span className="font-mono-num text-xs text-muted">/ 1K</span>
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-muted">
              Σ(w·P) = {sim.predictedPerImpression.toFixed(4)}
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-muted">{lang === 'zh' ? '综合乘数' : 'Multiplier'}</div>
            <div
              className={`mt-1 font-mono-num text-2xl font-semibold ${
                sim.combinedMultiplier < 0.75 ? 'tone-warn' : 'text-primary'
              }`}
            >
              {sim.combinedMultiplier.toFixed(2)}×
            </div>
          </div>
        </div>

        {sim.inNegativeBand && (
          <div className="mb-4 border-l-2 border-red-600 py-1 pl-3 text-xs leading-relaxed text-primary dark:border-red-400">
            <div className="tone-danger font-semibold">
              {lang === 'zh' ? '跌入 Separate Negative Band' : 'Separate Negative Band'}
            </div>
            <p className="mt-0.5 text-secondary">
              {lang === 'zh'
                ? '负反馈惩罚已超过全部正向贡献，在 scoring.rs 中会排在所有正分帖之后。'
                : 'Negative feedback exceeds positive score; ranked below all positive posts.'}
            </p>
          </div>
        )}

        <dl className="space-y-2 border-t border-hairline py-4 text-xs">
          <div className="flex items-center justify-between">
            <dt className="text-secondary">{lang === 'zh' ? '正向 Σ(w·P)×1000' : 'Raw positive / 1K'}</dt>
            <dd className="font-mono-num font-medium text-primary">+{sim.rawPositivePer1k.toFixed(2)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-secondary">{lang === 'zh' ? '负向惩罚 / 1K' : 'Raw negative / 1K'}</dt>
            <dd
              className={`font-mono-num font-medium ${
                sim.rawNegativePer1k < 0 ? 'tone-danger' : 'text-primary'
              }`}
            >
              {sim.rawNegativePer1k.toFixed(2)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-secondary">{lang === 'zh' ? '外链 / 标签 / 节奏乘数' : 'Link / tag / burst'}</dt>
            <dd className="font-mono-num text-secondary">
              {sim.linkMultiplier.toFixed(2)}× · {sim.spamMultiplier.toFixed(2)}× · {sim.diversityMultiplier.toFixed(2)}×
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-secondary">{lang === 'zh' ? '预计站外倍率' : 'Est. OON reach'}</dt>
            <dd className="font-mono-num font-medium text-primary">{sim.estimatedOonReachMultiplier}×</dd>
          </div>
        </dl>

        {/* Per-Signal Exact w × P × 1000 Breakdown */}
        <div className="space-y-3 border-t border-hairline py-5">
          {sim.signalBreakdown.map((sig) => {
            const absMax = Math.max(
              ...sim.signalBreakdown.map((s) => Math.abs(s.contribution)),
              1,
            );
            const pct = Math.min(100, Math.max(2, (Math.abs(sig.contribution) / absMax) * 100));
            const isNeg = sig.polarity === 'negative';
            return (
              <div key={sig.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-secondary">{sig.label[lang]}</span>
                  <span className={`font-mono-num font-medium ${isNeg ? 'tone-danger' : 'text-primary'}`}>
                    {isNeg ? '' : '+'}
                    {sig.contribution.toFixed(2)}
                  </span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bar-track)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: isNeg ? 'var(--danger-fg)' : 'var(--bar-fill)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Warnings & Suggestions */}
        <div className="space-y-3 border-t border-hairline pt-5 text-xs">
          {sim.warnings.map((w, i) => (
            <div key={`w-${i}`} className="border-l-2 border-red-600 py-0.5 pl-3 leading-relaxed text-primary dark:border-red-400">
              {w[lang]}
            </div>
          ))}

          {sim.optimizations.map((opt, i) => (
            <div key={`o-${i}`} className="border-l-2 border-strong py-0.5 pl-3 leading-relaxed text-secondary">
              {opt[lang]}
            </div>
          ))}

          {sim.warnings.length === 0 && sim.optimizations.length === 0 && (
            <p className="text-secondary">
              {lang === 'zh'
                ? '结构与格式未发现扣分项。发布后前 30–60 分钟及时回复评论区效果更好。'
                : 'No formatting penalties detected. Reply actively in the first 30–60 minutes after posting.'}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
