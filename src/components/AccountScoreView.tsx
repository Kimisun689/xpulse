import { ArrowRight, ExternalLink } from 'lucide-react';
import { MEDIA_FORMAT_BENCHMARKS } from '../data/algorithmData';
import type { AccountAnalysisResult, Lang, WorkspaceView } from '../types/algorithm';

interface AccountScoreViewProps {
  analysis: AccountAnalysisResult;
  lang: Lang;
  onNavigate: (view: WorkspaceView) => void;
  onRetryFetch?: () => void;
}

export function AccountScoreView({
  analysis,
  lang,
  onNavigate,
  onRetryFetch,
}: AccountScoreViewProps) {
  const {
    profile,
    tier,
    accountPhoenixPer1k,
    accountPhoenixPerImpression,
    accountRawPhoenixPer1k,
    accountModifierProduct,
    tierMedianPhoenixPer1k,
    phoenixVsTierRatio,
    projectedPhoenixPer1k,
    maxPhoenixGainPer1k,
    tweepCredEstimate,
    formulaComponents,
    ratios,
    formatBreakdown,
    shadowbanRiskLevel,
    allTodos,
  } = analysis;

  const avgMultLoss = Math.max(0, accountRawPhoenixPer1k - accountPhoenixPer1k);
  const riskSignals = analysis.shadowbanSignals.filter((s) => s.severity === 'risk');
  const warnSignals = analysis.shadowbanSignals.filter((s) => s.severity === 'warn');

  const formatTodoBadge = (todo: (typeof allTodos)[number]): string => {
    if (todo.effect.kind === 'acct_ratio') return `Cred +${todo.effect.tweepCredDelta}`;
    if (todo.effect.kind === 'acct_mutual_replies') return `+${todo.effect.totalWeightGain}w`;
    if (todo.effect.kind === 'acct_shadowban') return 'OON 1×';
    if (todo.effect.kind === 'acct_cadence') return '48h';
    return `+${todo.baseAccountDeltaPer1k.toFixed(2)}`;
  };

  const sourceLabel = (() => {
    switch (profile.source) {
      case 'live-fxtwitter':
      case 'custom-proxy':
        return null;
      case 'csv-import':
        return lang === 'zh' ? 'CSV 导入' : 'CSV import';
      case 'manual':
        return lang === 'zh' ? '手动录入' : 'Manual';
      default:
        return lang === 'zh' ? '示例账号' : 'Sample';
    }
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_296px]">
      {/* PRIMARY COLUMN */}
      <div className="min-w-0 px-6 py-7 lg:px-9">
        {/* Account Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.name}
                className="h-11 w-11 shrink-0 rounded-md border border-hairline object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-subtle font-mono-num text-sm font-semibold text-primary">
                {profile.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-semibold tracking-tight text-primary">
                  {profile.name}
                </h1>
                <a
                  href={`https://x.com/${profile.handle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono-num text-xs text-muted hover:text-primary"
                >
                  @{profile.handle}
                  <ExternalLink className="h-3 w-3" />
                </a>
                {profile.verified && (
                  <span className="rounded border border-hairline px-1.5 py-0.5 text-[11px] text-secondary">
                    Premium
                  </span>
                )}
                {sourceLabel && (
                  <span className="rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[11px] text-muted">
                    {sourceLabel}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary">
                <span>
                  <strong className="font-mono-num font-medium text-primary">
                    {profile.followers.toLocaleString()}
                  </strong>{' '}
                  {lang === 'zh' ? '粉丝' : 'followers'}
                </span>
                <span>
                  <strong className="font-mono-num font-medium text-primary">
                    {profile.following.toLocaleString()}
                  </strong>{' '}
                  {lang === 'zh' ? '关注' : 'following'}
                </span>
                <span>
                  {tier.label[lang]} ({tier.rangeLabel})
                </span>
              </div>

              {profile.bio && (
                <p className="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-secondary">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* 4-Column Flat Formula Strip */}
        <div className="mt-6 grid grid-cols-2 border-y border-hairline sm:grid-cols-4 sm:divide-x sm:divide-[var(--border-hairline)]">
          <div className="py-4 pr-4">
            <div className="text-xs text-muted">
              {lang === 'zh' ? '篇均 Phoenix 排序分' : 'Mean Phoenix score'}
            </div>
            <div className="mt-1.5 font-mono-num text-2xl font-semibold tracking-tight text-primary">
              {profile.posts.length > 0 ? accountPhoenixPer1k.toFixed(2) : '—'}
              <span className="ml-1 text-xs font-normal text-muted">/ 1K</span>
            </div>
            <div className="mt-1 font-mono-num text-xs text-muted">
              {profile.posts.length > 0
                ? `Σ(w·P) ${accountPhoenixPerImpression.toFixed(4)} · ${phoenixVsTierRatio}×`
                : lang === 'zh'
                  ? `同级中位 ${tierMedianPhoenixPer1k} / 1K`
                  : `Tier med ${tierMedianPhoenixPer1k} / 1K`}
            </div>
          </div>

          <div className="py-4 sm:px-5">
            <div className="text-xs text-muted">
              {lang === 'zh' ? '完成待办预计' : 'Projected mean'}
            </div>
            <div className="mt-1.5 font-mono-num text-2xl font-semibold tracking-tight text-primary">
              {profile.posts.length > 0 ? projectedPhoenixPer1k.toFixed(2) : '—'}
              <span className="ml-1 text-xs font-normal text-muted">/ 1K</span>
            </div>
            <div className="tone-positive mt-1 font-mono-num text-xs font-medium">
              {profile.posts.length > 0
                ? `+${maxPhoenixGainPer1k.toFixed(2)} / 1K`
                : lang === 'zh'
                  ? '导入推文后实算'
                  : 'Load posts to compute'}
            </div>
          </div>

          <div className="border-t border-hairline py-4 pr-4 sm:border-t-0 sm:px-5">
            <div className="text-xs text-muted">TweepCred {lang === 'zh' ? '预估' : 'est.'}</div>
            <div
              className={`mt-1.5 font-mono-num text-2xl font-semibold tracking-tight ${
                tweepCredEstimate < 65 ? 'tone-warn' : 'text-primary'
              }`}
            >
              {tweepCredEstimate}
            </div>
            <div
              className={`mt-1 text-xs ${tweepCredEstimate < 65 ? 'tone-warn' : 'text-muted'}`}
            >
              {tweepCredEstimate < 65
                ? lang === 'zh'
                  ? '低于 65 反作弊红线'
                  : 'Below 65 baseline'
                : lang === 'zh'
                  ? '高于 65 反作弊红线'
                  : 'Above 65 baseline'}
            </div>
          </div>

          <div className="border-t border-hairline py-4 sm:border-t-0 sm:pl-5">
            <div className="text-xs text-muted">
              {lang === 'zh' ? '后排序有效乘数' : 'Effective multiplier'}
            </div>
            <div
              className={`mt-1.5 font-mono-num text-2xl font-semibold tracking-tight ${
                profile.posts.length > 0 && accountModifierProduct < 0.78 ? 'tone-warn' : 'text-primary'
              }`}
            >
              {profile.posts.length > 0 ? `${accountModifierProduct.toFixed(2)}×` : '—'}
            </div>
            <div className="mt-1 font-mono-num text-xs text-muted">
              {profile.posts.length > 0
                ? avgMultLoss > 0.05
                  ? lang === 'zh'
                    ? `折损 −${avgMultLoss.toFixed(2)} / 1K`
                    : `Loss −${avgMultLoss.toFixed(2)} / 1K`
                  : lang === 'zh'
                    ? '无乘数折损'
                    : 'No penalty'
                : lang === 'zh'
                  ? '需加载推文样本'
                  : 'No posts loaded'}
            </div>
          </div>
        </div>

        {/* Empty posts notice (no manual import buttons) */}
        {profile.posts.length === 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-subtle px-4 py-3 text-xs">
            <span className="leading-relaxed text-secondary">
              {lang === 'zh'
                ? '暂未获取到近期推文列表（免费公开接口不支持直接拉取时间线，并非账号受限）。'
                : 'Recent posts were not auto-loaded (free public endpoints do not expose profile timelines — this is not an account restriction).'}
            </span>
            {onRetryFetch && (
              <button
                type="button"
                onClick={onRetryFetch}
                className="shrink-0 font-medium text-primary underline underline-offset-4 hover:opacity-80"
              >
                {lang === 'zh' ? '重试' : 'Retry'}
              </button>
            )}
          </div>
        )}

        {/* X Ranking Formula Component Breakdown */}
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-primary">
              {lang === 'zh'
                ? 'X 排序公式拆解（Score = Σ(权重 × 概率) × 乘数）'
                : 'X ranking formula breakdown (Score = Σ(w × P) × multiplier)'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('learn')}
              className="text-xs text-secondary underline-offset-4 hover:text-primary hover:underline"
            >
              {lang === 'zh' ? '查看算法权重来源 →' : 'See weight definitions →'}
            </button>
          </div>

          <div className="mt-3 divide-y divide-[var(--border-hairline)] border-y border-hairline">
            {formulaComponents.map((comp) => (
              <div
                key={comp.id}
                className="grid grid-cols-1 gap-4 py-4 md:grid-cols-[1fr_240px_104px] md:items-center md:gap-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-[13px] font-semibold text-primary">{comp.label[lang]}</span>
                    <span className="font-mono-num text-[11px] text-muted">{comp.algorithmBasis}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-secondary">{comp.summary[lang]}</p>
                </div>

                <div className="text-xs">
                  <div className="font-mono-num text-secondary">{comp.subText}</div>
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--bar-track)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${comp.sharePct}%`,
                        backgroundColor:
                          comp.status === 'weak' ? 'var(--warn-fg)' : 'var(--bar-fill)',
                      }}
                    />
                  </div>
                </div>

                <div className="text-left font-mono-num md:text-right">
                  <span
                    className={`text-base font-semibold ${
                      comp.status === 'weak' ? 'tone-warn' : 'text-primary'
                    }`}
                  >
                    {comp.valueText}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Format Performance Table */}
        {formatBreakdown.length > 0 && (
          <section className="mt-8">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-primary">
                {lang === 'zh' ? '不同内容格式表现' : 'Performance by format'}
              </h2>
              <span className="text-xs text-muted">
                {lang === 'zh' ? '相对账号中位曝光倍率' : 'vs account median views'}
              </span>
            </div>

            <div className="mt-3 overflow-x-auto border-t border-hairline">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-hairline text-muted">
                    <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '格式' : 'Format'}</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '样本数' : 'Posts'}</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '中位曝光' : 'Median views'}</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-medium">{lang === 'zh' ? '互动率' : 'ER'}</th>
                    <th className="w-44 whitespace-nowrap py-2.5 font-medium">{lang === 'zh' ? '相对均值' : 'vs baseline'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {formatBreakdown.map((item) => {
                    const meta = MEDIA_FORMAT_BENCHMARKS[item.mediaType];
                    const widthPct = Math.min(100, Math.max(4, (item.multiplierVsBaseline / 2.2) * 100));
                    const isLow = item.multiplierVsBaseline < 0.65;
                    return (
                      <tr key={item.mediaType}>
                        <td className="py-2.5 pr-4 font-medium text-primary">{meta.label[lang]}</td>
                        <td className="py-2.5 pr-4 font-mono-num text-secondary">{item.count}</td>
                        <td className="py-2.5 pr-4 font-mono-num text-primary">
                          {item.medianViews.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 font-mono-num text-secondary">{item.avgEr}%</td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--bar-track)]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${widthPct}%`,
                                  backgroundColor: isLow ? 'var(--danger-fg)' : 'var(--bar-fill)',
                                }}
                              />
                            </div>
                            <span
                              className={`w-11 text-right font-mono-num font-medium ${
                                isLow ? 'tone-danger' : 'text-primary'
                              }`}
                            >
                              {item.multiplierVsBaseline}×
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* RIGHT INSPECTOR RAIL */}
      <aside className="border-t border-hairline bg-subtle/40 px-6 py-7 lg:border-l lg:border-t-0">
        {/* Direct To-Do CTA */}
        <div className="pb-6">
          <div className="text-xs font-medium text-muted">
            {lang === 'zh' ? '提分待办' : 'Actionable To-Dos'}
          </div>
          <div className="mt-2 text-sm font-semibold text-primary">
            {lang === 'zh'
              ? `${allTodos.length} 条去重动作（预计 +${maxPhoenixGainPer1k.toFixed(2)} / 1K）`
              : `${allTodos.length} deduplicated actions (+${maxPhoenixGainPer1k.toFixed(2)} / 1K)`}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            {lang === 'zh'
              ? '按 X 排序公式实算每条增量；勾选后其余项的边际收益会实时联动重算，不重复计分。'
              : 'Exact Phoenix formula deltas; checking any item dynamically recomputes the rest with zero double-counting.'}
          </p>

          <button
            type="button"
            onClick={() => onNavigate('todos')}
            className="btn-primary mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium"
          >
            <span>{lang === 'zh' ? '打开帖子体检 & To-Do' : 'Open Post Audit & To-Do'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {allTodos.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-hairline pt-3.5 text-xs">
              {allTodos.slice(0, 3).map((todo) => (
                <li key={todo.id} className="flex items-start gap-2">
                  <span className="tone-positive shrink-0 font-mono-num font-semibold">
                    {formatTodoBadge(todo)}
                  </span>
                  <span className="line-clamp-2 text-secondary">{todo.action[lang]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Visibility Status */}
        <div className="border-t border-hairline py-6">
          <div className="text-xs font-medium text-muted">
            {lang === 'zh' ? '可见性状态' : 'Visibility status'}
          </div>
          {shadowbanRiskLevel === 'high' ? (
            <div className="mt-2 border-l-2 border-red-600 pl-3 dark:border-red-400">
              <div className="tone-danger text-xs font-semibold">
                {lang === 'zh'
                  ? `发现 ${riskSignals.length} 项限流高危信号`
                  : `${riskSignals.length} high-risk signals`}
              </div>
              <p className="mt-1 text-xs text-secondary">
                {lang === 'zh' ? '建议先做 Shadowban 检查。' : 'Check shadowban status first.'}
              </p>
            </div>
          ) : shadowbanRiskLevel === 'elevated' ? (
            <div className="mt-2 border-l-2 border-amber-600 pl-3 dark:border-amber-400">
              <div className="tone-warn text-xs font-semibold">
                {lang === 'zh'
                  ? `${riskSignals.length + warnSignals.length} 项信号需留意`
                  : `${riskSignals.length + warnSignals.length} warning signal(s)`}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-secondary">
              {lang === 'zh' ? '自动信号未见明显限流异常。' : 'No automated throttling anomalies detected.'}
            </p>
          )}
          <button
            type="button"
            onClick={() => onNavigate('shadowban')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-primary hover:underline"
          >
            <span>{lang === 'zh' ? '前往 Shadowban 检查' : 'Open shadowban check'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Account Properties */}
        <div className="border-t border-hairline pt-6">
          <div className="text-xs font-medium text-muted">
            {lang === 'zh' ? '关键指标快照' : 'Key ratios'}
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            {[
              {
                label: lang === 'zh' ? '关注 / 粉丝比' : 'Following / follower',
                val: `${ratios.followingToFollower}x`,
                warn: ratios.followingToFollower > tier.maxHealthyFollowingRatio,
              },
              {
                label: lang === 'zh' ? '回复 / 点赞比' : 'Reply / like',
                val: `${ratios.replyToLikePct}%`,
                warn: profile.posts.length > 0 && ratios.replyToLikePct < tier.targetReplyToLike,
              },
              {
                label: lang === 'zh' ? '转发+引用 / 点赞' : 'Repost+quote / like',
                val: `${ratios.repostQuoteToLikePct}%`,
                warn: false,
              },
              {
                label: lang === 'zh' ? '收藏 / 点赞比' : 'Bookmark / like',
                val: `${ratios.bookmarkToLikePct}%`,
                warn: false,
              },
              {
                label: lang === 'zh' ? '正文外链占比' : 'Body link posts',
                val: `${ratios.externalLinkPostPct}%`,
                danger: ratios.externalLinkPostPct >= 30,
              },
              {
                label: lang === 'zh' ? '≥3 标签帖占比' : '≥3 hashtag posts',
                val: `${ratios.multiHashtagPostPct}%`,
                warn: ratios.multiHashtagPostPct >= 25,
              },
              {
                label: lang === 'zh' ? '原生视觉/长文' : 'Native media',
                val: `${ratios.nativeMediaPct}%`,
                warn: false,
              },
              {
                label: lang === 'zh' ? '账号账龄' : 'Account age',
                val:
                  ratios.accountAgeDays >= 365
                    ? `${(ratios.accountAgeDays / 365).toFixed(1)} ${lang === 'zh' ? '年' : 'yr'}`
                    : `${Math.max(1, Math.round(ratios.accountAgeDays / 30))} ${lang === 'zh' ? '个月' : 'mo'}`,
                warn: false,
              },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2">
                <dt className="text-secondary">{item.label}</dt>
                <dd
                  className={`font-mono-num font-medium ${
                    item.danger ? 'tone-danger' : item.warn ? 'tone-warn' : 'text-primary'
                  }`}
                >
                  {item.val}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>
    </div>
  );
}
