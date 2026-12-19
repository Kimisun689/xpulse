import { ArrowRight, Loader2 } from 'lucide-react';
import type { Lang } from '../types/algorithm';

interface HandleEntryViewProps {
  lang: Lang;
  queryHandle: string;
  onChangeQuery: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  loading: boolean;
  error: string | null;
}

export function HandleEntryView({
  lang,
  queryHandle,
  onChangeQuery,
  onSubmit,
  loading,
  error,
}: HandleEntryViewProps) {
  return (
    <div className="flex min-h-[calc(100vh-3.25rem)] items-center justify-center px-6 py-16">
      <div className="w-full max-w-md">
        <h1 className="text-xl font-semibold tracking-tight text-primary">
          {lang === 'zh' ? '输入 X 账号 ID' : 'Enter an X handle'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-secondary">
          {lang === 'zh'
            ? '输入公开 @用户名，按 X 开源推荐算法公式计算 Phoenix 排序分、TweepCred 与去重待办。'
            : 'Enter a public @handle to compute native Phoenix scores, TweepCred, and live To-Dos.'}
        </p>

        <form onSubmit={onSubmit} className="mt-6 flex items-stretch gap-2">
          <div className="flex flex-1 items-center overflow-hidden rounded-md border border-hairline bg-subtle focus-within:border-strong focus-within:bg-canvas">
            <span className="select-none pl-3 pr-1 font-mono-num text-sm text-muted">@</span>
            <input
              type="text"
              value={queryHandle.replace(/^@/, '')}
              onChange={(e) => onChangeQuery(e.target.value.replace(/^@/, ''))}
              placeholder="username"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className="w-full bg-transparent py-2.5 pr-3 font-mono-num text-sm text-primary placeholder:text-muted focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !queryHandle.trim()}
            className="btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md px-4 py-2.5 text-sm font-medium transition disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>{lang === 'zh' ? '开始分析' : 'Analyze'}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {loading && (
          <p className="mt-3 text-xs text-muted">
            {lang === 'zh'
              ? '正在拉取公开资料与近期推文，通常需 5–10 秒...'
              : 'Fetching public profile & recent posts (usually 5–10s)...'}
          </p>
        )}

        {error && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 border-red-600 pl-3 text-xs dark:border-red-400">
            <span className="tone-danger">{error}</span>
            <button
              type="button"
              onClick={(e) => onSubmit(e)}
              disabled={loading}
              className="font-medium text-primary underline underline-offset-4 disabled:opacity-50"
            >
              {lang === 'zh' ? '重试' : 'Retry'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
