import {
  BarChart2,
  BookOpen,
  CheckSquare,
  FileEdit,
  Gauge,
  Moon,
  Shield,
  Sun,
} from 'lucide-react';
import type { Lang, WorkspaceView } from '../types/algorithm';

interface WorkspaceNavProps {
  lang: Lang;
  theme: 'light' | 'dark';
  activeView: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  queryHandle: string;
  onChangeQuery: (val: string) => void;
  onSubmitSearch: (e: React.FormEvent) => void;
  loading: boolean;
  hideSearch?: boolean;
  shadowbanRiskCount: number;
  maxPhoenixGainPer1k: number;
}

export function WorkspaceSidebar({
  lang,
  activeView,
  onChangeView,
  shadowbanRiskCount,
  maxPhoenixGainPer1k,
}: Pick<
  WorkspaceNavProps,
  'lang' | 'activeView' | 'onChangeView' | 'shadowbanRiskCount' | 'maxPhoenixGainPer1k'
>) {
  const coreItems: Array<{
    id: WorkspaceView;
    num: string;
    label: { zh: string; en: string };
    icon: typeof BookOpen;
    gainLabel?: string;
  }> = [
    { id: 'learn', num: '1', label: { zh: '算法教程', en: 'Learn algorithm' }, icon: BookOpen },
    { id: 'score', num: '2', label: { zh: '账号评分', en: 'Account score' }, icon: Gauge },
    {
      id: 'todos',
      num: '3',
      label: { zh: '帖子体检 & To-Do', en: 'Post audit & To-Do' },
      icon: CheckSquare,
      gainLabel: maxPhoenixGainPer1k > 0 ? `+${maxPhoenixGainPer1k.toFixed(1)}` : undefined,
    },
  ];

  const toolItems: Array<{
    id: WorkspaceView;
    label: { zh: string; en: string };
    icon: typeof Shield;
    alertCount?: number;
  }> = [
    {
      id: 'shadowban',
      label: { zh: 'Shadowban 检查', en: 'Shadowban' },
      icon: Shield,
      alertCount: shadowbanRiskCount > 0 ? shadowbanRiskCount : undefined,
    },
    { id: 'benchmarks', label: { zh: '同量级基准', en: 'Benchmarks' }, icon: BarChart2 },
    { id: 'draft', label: { zh: '发帖前检查', en: 'Draft check' }, icon: FileEdit },
  ];

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-hairline bg-subtle md:flex">
      <div className="p-3">
        {/* Brand */}
        <div className="flex items-center gap-2 px-2 py-2">
          <svg
            viewBox="0 0 20 20"
            className="h-4 w-4 text-primary"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M2 10h3.5l2.5-6 4 12 2.5-6H18" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-sm font-semibold tracking-tight text-primary">XPulse</span>
        </div>

        {/* Core 3 Pillars */}
        <nav className="mt-3 space-y-0.5">
          {coreItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] transition ${
                  active
                    ? 'bg-active font-medium text-primary'
                    : 'text-secondary hover-surface hover:text-primary'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-3 font-mono-num text-[11px] text-muted">{item.num}</span>
                  <Icon className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />
                  <span className="truncate">{item.label[lang]}</span>
                </span>
                {item.gainLabel && (
                  <span className="tone-positive shrink-0 font-mono-num text-[11px] font-medium">
                    {item.gainLabel}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Secondary Diagnostic Tools */}
        <div className="mt-5 border-t border-hairline pt-4">
          <nav className="space-y-0.5">
            {toolItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeView(item.id)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] transition ${
                    active
                      ? 'bg-active font-medium text-primary'
                      : 'text-secondary hover-surface hover:text-primary'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.6} />
                    <span>{item.label[lang]}</span>
                  </span>
                  {item.alertCount !== undefined && (
                    <span className="tone-danger font-mono-num text-[11px] font-semibold">
                      {item.alertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </aside>
  );
}

export function TopCommandBar({
  lang,
  theme,
  activeView,
  onChangeView,
  onToggleLang,
  onToggleTheme,
  queryHandle,
  onChangeQuery,
  onSubmitSearch,
  loading,
  hideSearch,
}: Pick<
  WorkspaceNavProps,
  | 'lang'
  | 'theme'
  | 'activeView'
  | 'onChangeView'
  | 'onToggleLang'
  | 'onToggleTheme'
  | 'queryHandle'
  | 'onChangeQuery'
  | 'onSubmitSearch'
  | 'loading'
  | 'hideSearch'
>) {
  const mobileNav: Array<{ id: WorkspaceView; zh: string; en: string }> = [
    { id: 'learn', zh: '算法', en: 'Learn' },
    { id: 'score', zh: '评分', en: 'Score' },
    { id: 'todos', zh: 'To-Do', en: 'To-Do' },
    { id: 'shadowban', zh: 'Shadowban', en: 'Shadowban' },
    { id: 'benchmarks', zh: '基准', en: 'Benchmarks' },
    { id: 'draft', zh: '草稿', en: 'Draft' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-canvas">
      <div className="flex h-13 items-center justify-between gap-3 px-4 lg:px-9">
        {hideSearch ? (
          <div className="flex items-center gap-2 md:hidden">
            <span className="text-sm font-semibold tracking-tight text-primary">XPulse</span>
          </div>
        ) : (
          <form onSubmit={onSubmitSearch} className="flex min-w-0 max-w-md flex-1 items-center gap-2">
            <div className="flex flex-1 items-center overflow-hidden rounded-md border border-hairline bg-subtle focus-within:border-strong focus-within:bg-canvas">
              <span className="select-none pl-2.5 pr-1 font-mono-num text-xs text-muted">@</span>
              <input
                type="text"
                value={queryHandle.replace(/^@/, '')}
                onChange={(e) => onChangeQuery(e.target.value.replace(/^@/, ''))}
                placeholder={lang === 'zh' ? '输入 X 用户名' : 'Enter X handle'}
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-transparent py-1.5 pr-3 font-mono-num text-xs text-primary placeholder:text-muted focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !queryHandle.trim()}
              className="btn-primary shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition disabled:opacity-50"
            >
              {loading ? (lang === 'zh' ? '查询中...' : 'Loading...') : lang === 'zh' ? '分析' : 'Analyze'}
            </button>
          </form>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLang}
            className="rounded-md border border-hairline px-2.5 py-1.5 text-xs font-medium text-secondary hover-surface hover:text-primary"
          >
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-md border border-hairline p-1.5 text-secondary hover-surface hover:text-primary"
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? '深色模式' : '浅色模式'}
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-t border-hairline px-4 py-1.5 md:hidden">
        {mobileNav.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeView(tab.id)}
            className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
              activeView === tab.id ? 'bg-active text-primary' : 'text-muted'
            }`}
          >
            {tab[lang]}
          </button>
        ))}
      </div>
    </header>
  );
}
