import { Check, ExternalLink } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MEDIA_FORMAT_BENCHMARKS } from '../data/algorithmData';
import { simulateCheckedTodos } from '../engine/analyzer';
import type {
  AccountAnalysisResult,
  ActionTodoItem,
  Lang,
} from '../types/algorithm';

interface PostTodoViewProps {
  analysis: AccountAnalysisResult;
  lang: Lang;
  checkedIds: Record<string, boolean>;
  onToggleChecked: (id: string) => void;
}

type FilterMode = 'all' | 'post' | 'account' | '48h';

function formatAge(ageHours: number, lang: Lang): string {
  if (ageHours < 1) return lang === 'zh' ? `${Math.round(ageHours * 60)} 分钟前` : `${Math.round(ageHours * 60)}m ago`;
  if (ageHours < 48) return lang === 'zh' ? `${ageHours.toFixed(1)} 小时前` : `${ageHours.toFixed(1)}h ago`;
  const days = Math.round(ageHours / 24);
  return lang === 'zh' ? `${days} 天前` : `${days}d ago`;
}

export function PostTodoView({
  analysis,
  lang,
  checkedIds,
  onToggleChecked,
}: PostTodoViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');

  const {
    postAudits,
    accountTodos,
    allTodos,
    projectedPhoenixPer1k,
    maxPhoenixGainPer1k,
    tierGoodPhoenixPer1k,
  } = analysis;

  const sim = useMemo(() => simulateCheckedTodos(analysis, checkedIds), [analysis, checkedIds]);
  const completedCount = allTodos.filter((t) => checkedIds[t.id]).length;
  const barScaleMax = Math.max(projectedPhoenixPer1k, tierGoodPhoenixPer1k, sim.simulatedAccountPhoenixPer1k, 1);
  const baseBarPct = Math.min(100, (sim.baseAccountPhoenixPer1k / barScaleMax) * 100);
  const deltaBarPct = Math.min(100 - baseBarPct, (sim.accountDeltaPer1k / barScaleMax) * 100);

  const visiblePostAudits = postAudits.filter((audit) => {
    if (filter === 'account') return false;
    if (filter === '48h') return audit.in48hWindow;
    return true;
  });

  const showAccountTodos = filter === 'all' || filter === 'account';

  const renderTodoRow = (todo: ActionTodoItem) => {
    const checked = Boolean(checkedIds[todo.id]);
    const liveAccDelta = sim.marginalAccountDelta[todo.id] ?? 0;
    const livePostDelta = todo.postId ? sim.marginalPostDelta[todo.id] ?? 0 : undefined;
    const liveMutualDelta = todo.postId ? sim.marginalMutualPostDelta[todo.id] : undefined;

    const primaryBadge = (() => {
      if (todo.effect.kind === 'acct_ratio') return `TweepCred +${todo.effect.tweepCredDelta}`;
      if (todo.effect.kind === 'acct_mutual_replies') return `+${todo.effect.totalWeightGain} 权重`;
      if (todo.effect.kind === 'acct_shadowban') return lang === 'zh' ? '恢复 OON 1.0×' : 'Restore OON 1.0×';
      if (todo.effect.kind === 'acct_cadence') return lang === 'zh' ? '维持 48h 活跃' : 'Keep 48h active';
      if (todo.scope === 'post' && livePostDelta !== undefined) {
        return lang === 'zh'
          ? `+${livePostDelta.toFixed(2)} / 1K（本帖）`
          : `+${livePostDelta.toFixed(2)} / 1K (post)`;
      }
      return lang === 'zh'
        ? `+${liveAccDelta.toFixed(2)} / 1K（篇均）`
        : `+${liveAccDelta.toFixed(2)} / 1K (mean)`;
    })();

    return (
      <div
        key={todo.id}
        className="hover-surface flex items-start gap-3 rounded-md px-2.5 py-2.5 transition-colors"
      >
        <button
          type="button"
          onClick={() => onToggleChecked(todo.id)}
          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
            checked
              ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
              : 'border-strong bg-transparent'
          }`}
          aria-label="Toggle todo"
        >
          {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className={`font-mono-num text-xs font-semibold ${
                checked ? 'text-muted line-through' : 'tone-positive'
              }`}
            >
              {primaryBadge}
            </span>
            {todo.scope === 'post' && liveAccDelta > 0 && (
              <span className="font-mono-num text-[11px] text-muted">
                {lang === 'zh' ? `篇均 +${liveAccDelta.toFixed(2)}` : `mean +${liveAccDelta.toFixed(2)}`}
              </span>
            )}
            {todo.effect.kind === 'post_reply_live' && liveMutualDelta !== undefined && liveMutualDelta > (livePostDelta ?? 0) && (
              <span className="font-mono-num text-[11px] text-secondary">
                {lang === 'zh'
                  ? `互关最高 +${liveMutualDelta.toFixed(2)}`
                  : `mutual up to +${liveMutualDelta.toFixed(2)}`}
              </span>
            )}
            <span
              className={`font-mono-num text-[11px] ${
                todo.priority === 'P0' ? 'tone-danger font-semibold' : 'text-muted'
              }`}
            >
              {todo.priority}
            </span>
            <button
              type="button"
              onClick={() => onToggleChecked(todo.id)}
              className={`text-left text-[13px] font-medium ${
                checked ? 'text-muted line-through' : 'text-primary'
              }`}
            >
              {todo.action[lang]}
            </button>
          </div>

          <p className="mt-1 text-xs leading-relaxed text-secondary">{todo.detail[lang]}</p>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="font-mono-num text-secondary">{todo.formulaExpression}</span>
            <span>·</span>
            <span className="font-mono-num">{todo.algorithmRule}</span>
            <span>·</span>
            <span>{todo.whyPoints[lang]}</span>
            {todo.postUrl && (
              <a
                href={todo.postUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                <span>{lang === 'zh' ? '打开原帖执行' : 'Open post'}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      {/* Sticky Top Phoenix Formula Progress Strip */}
      <div className="sticky top-13 z-20 border-b border-hairline bg-canvas px-6 py-4 lg:px-9">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
            <div>
              <span className="text-xs text-muted">{lang === 'zh' ? '当前篇均 ' : 'Current mean '}</span>
              <span className="font-mono-num text-xl font-semibold text-primary">
                {sim.baseAccountPhoenixPer1k.toFixed(2)}
              </span>
            </div>
            <span className="text-muted">+</span>
            <div>
              <span className="text-xs text-muted">{lang === 'zh' ? '已勾选 ' : 'Checked '}</span>
              <span className="tone-positive font-mono-num text-xl font-semibold">
                +{sim.accountDeltaPer1k.toFixed(2)}
              </span>
            </div>
            <span className="text-muted">→</span>
            <div>
              <span className="text-xs text-muted">{lang === 'zh' ? '预计 ' : 'Simulated '}</span>
              <span className="font-mono-num text-xl font-semibold text-primary">
                {sim.simulatedAccountPhoenixPer1k.toFixed(2)}
                <span className="ml-1 text-xs font-normal text-muted">/ 1K</span>
              </span>
            </div>
            {sim.tweepCredDelta > 0 && (
              <span className="font-mono-num text-xs text-secondary">
                TweepCred {sim.baseTweepCred} → {sim.simulatedTweepCred} (+{sim.tweepCredDelta})
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="font-mono-num">
              {completedCount}/{allTodos.length} {lang === 'zh' ? '已完成' : 'done'}
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden font-mono-num sm:inline">
              {lang === 'zh'
                ? `全做完预计 +${maxPhoenixGainPer1k.toFixed(2)} / 1K`
                : `All done +${maxPhoenixGainPer1k.toFixed(2)} / 1K`}
            </span>
          </div>
        </div>

        {/* Dynamic note */}
        <div className="mt-1 text-[11px] text-muted">
          {lang === 'zh'
            ? '勾选任意一项后，其余待办的边际增量按 X 排序公式实时联动重算（无百分制硬截断，不重复计分）。'
            : 'Checking any item live-recomputes marginal Phoenix deltas for all remaining actions (no /100 cap, zero double-counting).'}
        </div>

        {/* Stacked flat progress bar scaled against tier good & full projected score */}
        <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bar-track)]">
          <div
            className="h-full transition-all duration-300"
            style={{ width: `${baseBarPct}%`, backgroundColor: 'var(--bar-fill)' }}
          />
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${deltaBarPct}%`,
              backgroundColor: 'var(--positive-fg)',
            }}
          />
        </div>

        {/* Filter Tabs */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', zh: `全部待办 (${allTodos.length})`, en: `All (${allTodos.length})` },
              {
                id: 'post',
                zh: `具体帖子 (${postAudits.length})`,
                en: `Per-post (${postAudits.length})`,
              },
              {
                id: '48h',
                zh: `48h 活跃窗 (${postAudits.filter((a) => a.in48hWindow).length})`,
                en: `48h window (${postAudits.filter((a) => a.in48hWindow).length})`,
              },
              {
                id: 'account',
                zh: `账号级 (${accountTodos.length})`,
                en: `Account (${accountTodos.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                filter === tab.id ? 'bg-active text-primary' : 'text-muted hover:text-primary'
              }`}
            >
              {tab[lang]}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6 py-4 lg:px-9">
        {/* Per-Post Audit Sections */}
        {visiblePostAudits.length > 0 && (
          <section className="divide-y divide-[var(--border-hairline)]">
            {visiblePostAudits.map((audit) => {
              const simPost = sim.simulatedPosts[audit.post.id] ?? audit.phoenix;
              const postChanged = Math.abs(simPost.finalPer1kViews - audit.phoenix.finalPer1kViews) > 0.01;
              return (
              <article key={audit.post.id} className="py-6">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className="font-mono-num text-muted">
                        {formatAge(audit.ageHours, lang)}
                      </span>
                      {audit.in48hWindow && (
                        <span className="font-medium text-primary">
                          {lang === 'zh' ? '48h 活跃窗' : '48h window'}
                        </span>
                      )}
                      {audit.post.mediaType !== 'link' && (
                        <span className="text-muted">
                          {MEDIA_FORMAT_BENCHMARKS[audit.post.mediaType].label[lang]}
                        </span>
                      )}
                      {audit.post.hasExternalLink && (
                        <span className="tone-danger font-medium">
                          {lang === 'zh' ? `外链 ${audit.phoenix.linkMultiplier.toFixed(2)}×` : `Link ${audit.phoenix.linkMultiplier.toFixed(2)}×`}
                        </span>
                      )}
                      {audit.post.hashtagCount >= 3 && (
                        <span className="tone-warn font-medium">
                          {audit.post.hashtagCount} {lang === 'zh' ? '标签 0.75×' : 'tags 0.75×'}
                        </span>
                      )}
                      {audit.clusteredWithNeighbor && (
                        <span className="tone-warn font-medium">
                          {lang === 'zh'
                            ? `连发 ${audit.phoenix.diversityMultiplier.toFixed(2)}×`
                            : `Burst ${audit.phoenix.diversityMultiplier.toFixed(2)}×`}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-primary">
                      {audit.post.text.replace(/\s+/g, ' ').trim()}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num text-xs text-secondary">
                      <span>{audit.post.views.toLocaleString()} {lang === 'zh' ? '曝光' : 'views'}</span>
                      <span>{audit.post.likes} {lang === 'zh' ? '赞' : 'likes'}</span>
                      <span>{audit.post.replies} {lang === 'zh' ? '评' : 'replies'}</span>
                      <span>{audit.post.reposts + audit.post.quotes} {lang === 'zh' ? '转/引' : 'RP'}</span>
                      <span>{audit.post.bookmarks} {lang === 'zh' ? '藏' : 'saves'}</span>
                      <span>ER {audit.erViews}%</span>
                      <a
                        href={audit.postUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        <span>{lang === 'zh' ? '原帖' : 'Open'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {/* Exact 1-line X formula calculation trace */}
                    <div className="mt-2 font-mono-num text-[11px] text-muted">
                      {lang === 'zh' ? '公式：' : 'Formula: '}
                      {simPost.formulaTrace}
                    </div>
                  </div>

                  <div className="shrink-0 text-left font-mono-num sm:text-right">
                    <div className="text-[11px] text-muted">
                      {lang === 'zh' ? 'Phoenix 排序分' : 'Phoenix score'}
                    </div>
                    <div
                      className={`text-xl font-semibold ${
                        simPost.combinedMultiplier < 0.7 ? 'tone-warn' : 'text-primary'
                      }`}
                    >
                      {simPost.finalPer1kViews.toFixed(2)}
                      <span className="ml-1 text-xs font-normal text-muted">/ 1K</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">
                      {postChanged ? (
                        <span className="tone-positive">
                          {audit.phoenix.finalPer1kViews.toFixed(2)} → {simPost.finalPer1kViews.toFixed(2)}
                        </span>
                      ) : (
                        <span>
                          Σw·P {simPost.rawPer1kViews.toFixed(2)} · {simPost.combinedMultiplier.toFixed(2)}×
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Strengths / Issues inline notes */}
                {(audit.strengths.length > 0 || audit.issues.length > 0) && (
                  <div className="mt-3 space-y-1 text-xs">
                    {audit.issues.map((issue, i) => (
                      <div key={`iss-${i}`} className="tone-danger">
                        − {issue[lang]}
                      </div>
                    ))}
                    {audit.strengths.map((str, i) => (
                      <div key={`str-${i}`} className="text-muted">
                        + {str[lang]}
                      </div>
                    ))}
                  </div>
                )}

                {/* Per-post Actionable To-Do List */}
                <div className="mt-4 border-l border-hairline pl-3">
                  {audit.todos.length > 0 ? (
                    <div className="space-y-1">{audit.todos.map(renderTodoRow)}</div>
                  ) : (
                    <p className="py-1.5 pl-2 text-xs text-muted">
                      {lang === 'zh'
                        ? '这条帖子无 48h 即时救火动作；若命中了外链/连发/多标签，已合并到下方「习惯与账号级待办」去重计算。'
                        : 'No urgent 48h post-level action. Habit-level multiplier fixes are deduplicated below.'}
                    </p>
                  )}
                </div>
              </article>
              );
            })}
          </section>
        )}

        {/* Empty State when filtering posts or no posts loaded */}
        {visiblePostAudits.length === 0 && filter !== 'account' && (
          <div className="border-b border-hairline py-8 text-xs text-secondary">
            {filter === '48h'
              ? lang === 'zh'
                ? '当前样本里没有发布在 48 小时内的活跃帖子。'
                : 'No posts in the current sample fall inside the 48-hour active window.'
              : lang === 'zh'
                ? '暂未获取到近期推文数据。'
                : 'No recent posts loaded yet.'}
          </div>
        )}

        {/* Account-Level & Deduplicated Habit To-Dos */}
        {showAccountTodos && accountTodos.length > 0 && (
          <section className="border-t border-hairline py-7">
            <h2 className="text-sm font-semibold text-primary">
              {lang === 'zh' ? '习惯与账号级待办（已去重）' : 'Deduplicated habit & account To-Dos'}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {lang === 'zh'
                ? '跨多帖重复出现的外链、连发、多标签、纯文字习惯合并计算一次；关注比直接重算 TweepCred：'
                : 'Cross-post link, spacing, hashtag, and visual habits are counted once; following ratio recomputes TweepCred directly:'}
            </p>
            <div className="mt-3 space-y-1 border-t border-hairline pt-2">
              {accountTodos.map(renderTodoRow)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
