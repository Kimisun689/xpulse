import { MEDIA_FORMAT_BENCHMARKS, TIER_BENCHMARKS } from '../data/algorithmData';
import type { AccountAnalysisResult, BenchmarkMetricItem, Lang, MediaType } from '../types/algorithm';

interface BenchmarkSectionProps {
  analysis: AccountAnalysisResult;
  lang: Lang;
}

function formatMetricVal(val: number, unit: string): string {
  if (unit === '' && val >= 1000) return val.toLocaleString();
  return `${val}${unit}`;
}

function BenchmarkRow({ item, lang }: { item: BenchmarkMetricItem; lang: Lang }) {
  const scaleMax = item.higherIsBetter
    ? Math.max(item.top5 * 1.15, item.actual * 1.05, 1)
    : Math.max(item.tierMedian * 2.2, item.actual * 1.15, 0.5);

  const pos = (v: number) => {
    const pct = (v / scaleMax) * 100;
    return Math.min(98, Math.max(2, item.higherIsBetter ? pct : 100 - pct));
  };

  const actualPos = pos(item.actual);
  const medianPos = pos(item.tierMedian);
  const top20Pos = pos(item.top20);
  const top5Pos = pos(item.top5);

  const statusText =
    item.status === 'elite'
      ? { text: lang === 'zh' ? '前 5%' : 'Top 5%', cls: 'tone-positive' }
      : item.status === 'good'
        ? { text: lang === 'zh' ? '前 20%' : 'Top 20%', cls: 'text-primary' }
        : item.status === 'average'
          ? { text: lang === 'zh' ? '中位区间' : 'Median', cls: 'text-secondary' }
          : { text: lang === 'zh' ? '低于中位' : 'Below median', cls: 'tone-warn' };

  return (
    <div className="grid grid-cols-1 items-center gap-4 py-4 md:grid-cols-[240px_1fr_110px]">
      <div>
        <div className="text-[13px] font-medium text-primary">{item.label[lang]}</div>
        <div className="mt-0.5 text-xs text-muted">{item.hint[lang]}</div>
      </div>

      {/* Crisp minimal bullet track */}
      <div>
        <div className="relative h-1.5 w-full rounded-full bg-[var(--bar-track)]">
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              width: `${actualPos}%`,
              backgroundColor: item.status === 'below' ? 'var(--warn-fg)' : 'var(--bar-fill)',
            }}
          />
          <span
            className="absolute top-[-4px] h-3.5 w-px bg-[var(--ink-muted)]"
            style={{ left: `${medianPos}%` }}
            title={`Median: ${formatMetricVal(item.tierMedian, item.unit)}`}
          />
          <span
            className="absolute top-[-4px] h-3.5 w-px bg-[var(--ink-secondary)]"
            style={{ left: `${top20Pos}%` }}
            title={`Top 20%: ${formatMetricVal(item.top20, item.unit)}`}
          />
          <span
            className="absolute top-[-4px] h-3.5 w-px bg-[var(--ink-primary)]"
            style={{ left: `${top5Pos}%` }}
            title={`Top 5%: ${formatMetricVal(item.top5, item.unit)}`}
          />
          <span
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-canvas)] bg-[var(--ink-primary)]"
            style={{ left: `${actualPos}%` }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between font-mono-num text-[11px] text-muted">
          <span>
            {lang === 'zh' ? '中位' : 'Med'} {formatMetricVal(item.tierMedian, item.unit)}
          </span>
          <span>Top 20% {formatMetricVal(item.top20, item.unit)}</span>
          <span>Top 5% {formatMetricVal(item.top5, item.unit)}</span>
        </div>
      </div>

      <div className="flex items-baseline justify-between md:block md:text-right">
        <div className="font-mono-num text-base font-semibold text-primary">
          {formatMetricVal(item.actual, item.unit)}
        </div>
        <div className={`text-xs font-medium ${statusText.cls}`}>
          {statusText.text} · <span className="font-mono-num">P{item.percentileEstimate}</span>
        </div>
      </div>
    </div>
  );
}

export function BenchmarkSection({ analysis, lang }: BenchmarkSectionProps) {
  const { tier, benchmarks } = analysis;
  const mediaOrder: MediaType[] = ['video', 'photo', 'article', 'text', 'link'];

  return (
    <div className="mx-auto max-w-5xl px-6 py-7 lg:px-9">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-primary">
            {lang === 'zh' ? '同量级基准对比' : 'Tier benchmarks'}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {lang === 'zh'
              ? `@${analysis.profile.handle} 归入「${tier.label.zh}（${tier.rangeLabel} 粉丝）」，所有互动率均按曝光量口径对比。`
              : `@${analysis.profile.handle} is compared against the ${tier.label.en} cohort (${tier.rangeLabel} followers) using impression-based rates.`}
          </p>
        </div>
        <span className="font-mono-num text-xs text-secondary">
          {tier.label[lang]} · {tier.rangeLabel}
        </span>
      </div>

      {/* Bullet Bar List */}
      <section className="divide-y divide-[var(--border-hairline)]">
        {benchmarks.map((item) => (
          <BenchmarkRow key={item.id} item={item} lang={lang} />
        ))}
      </section>

      {/* All 5 Follower Tiers Reference Table */}
      <section className="border-t border-hairline py-8">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '全量级行业参考表（2025–2026）' : 'All follower tiers reference (2025–2026)'}
        </h2>
        <p className="mt-1 text-xs text-secondary">
          {lang === 'zh'
            ? '千粉段（1K–9.9K）的曝光互动率中位数最高（1.87%）；粉丝超过十万后，曝光量增长快于单条互动数，中位互动率自然回落至约 0.49%。'
            : 'Micro accounts (1K–9.9K) see the highest median ER by views (1.87%); above 100K, impressions scale faster than engagements and medians settle near 0.49%.'}
        </p>

        <div className="mt-4 overflow-x-auto border-t border-hairline">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hairline text-muted">
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '层级' : 'Tier'}</th>
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '粉丝数' : 'Followers'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '中位曝光' : 'Median views'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '中位互动率' : 'Median ER'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '前 20% 互动率' : 'Top 20% ER'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '前 5% 互动率' : 'Top 5% ER'}</th>
                <th className="py-2.5 text-right font-medium">{lang === 'zh' ? '关注比参考上限' : 'Max ratio'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] font-mono-num">
              {TIER_BENCHMARKS.map((row) => {
                const active = row.id === tier.id;
                return (
                  <tr key={row.id} className={active ? 'bg-subtle font-medium text-primary' : 'text-secondary'}>
                    <td className="py-2.5 pr-4 font-sans">
                      <span
                        className={
                          active
                            ? 'border-l-2 border-[var(--ink-primary)] pl-2 font-semibold text-primary'
                            : 'pl-2.5'
                        }
                      >
                        {row.label[lang]}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">{row.rangeLabel}</td>
                    <td className="py-2.5 pr-4 text-right">{row.medianViews.toLocaleString()}</td>
                    <td className="py-2.5 pr-4 text-right">{row.medianErViews}%</td>
                    <td className="py-2.5 pr-4 text-right">{row.goodErViews}%</td>
                    <td className="py-2.5 pr-4 text-right">{row.top5ErViews}%+</td>
                    <td className="py-2.5 text-right">≤ {row.maxHealthyFollowingRatio}x</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Media Format Reference Table */}
      <section className="border-t border-hairline py-8">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '内容格式互动率参考' : 'Engagement rate by format'}
        </h2>
        <div className="mt-4 overflow-x-auto border-t border-hairline">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hairline text-muted">
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '格式' : 'Format'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '中位互动率' : 'Median ER'}</th>
                <th className="py-2.5 pr-4 text-right font-medium">{lang === 'zh' ? '相对纯文本' : 'vs text'}</th>
                <th className="py-2.5 font-medium">{lang === 'zh' ? '机制说明' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {mediaOrder.map((m) => {
                const info = MEDIA_FORMAT_BENCHMARKS[m];
                return (
                  <tr key={m}>
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-primary">
                      {info.label[lang]}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono-num text-primary">
                      {info.medianErViews}%
                    </td>
                    <td
                      className={`whitespace-nowrap py-2.5 pr-4 text-right font-mono-num ${
                        m === 'link' ? 'tone-danger' : 'text-secondary'
                      }`}
                    >
                      {info.relativeMultiplier}×
                    </td>
                    <td className="py-2.5 text-secondary">{info.note[lang]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
