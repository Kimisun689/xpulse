import { useEffect, useMemo, useState } from 'react';
import { AccountScoreView } from './components/AccountScoreView';
import { AlgorithmLearnView } from './components/AlgorithmLearnView';
import { BenchmarkSection } from './components/BenchmarkSection';
import { HandleEntryView } from './components/HandleEntryView';
import { TopCommandBar, WorkspaceSidebar } from './components/Header';
import { PhoenixDraftScorer } from './components/PhoenixDraftScorer';
import { PostTodoView } from './components/PostTodoView';
import { ShadowbanChecker } from './components/ShadowbanChecker';
import { analyzeAccount } from './engine/analyzer';
import {
  decodeImportHash,
  extractTweetIdFromInput,
  fetchLiveXAccount,
  fetchSingleTweet,
  loadCachedProfile,
  saveCachedProfile,
} from './services/xFetcher';
import type { Lang, WorkspaceView, XAccountProfile, XPostSample } from './types/algorithm';

const THEME_STORAGE_KEY = 'xpulse_theme';

export default function App() {
  const [lang, setLang] = useState<Lang>('zh');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [activeView, setActiveView] = useState<WorkspaceView>('score');
  const [queryHandle, setQueryHandle] = useState('');
  const [activeProfile, setActiveProfile] = useState<XAccountProfile | null>(null);
  const [checkedTodos, setCheckedTodos] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore restricted storage
    }
  }, [theme]);

  // Invisible #import=<base64url> payload handler (keeps bookmarklet compatibility with no manual UI)
  useEffect(() => {
    const ingestHash = async () => {
      if (typeof window === 'undefined' || !window.location.hash.includes('import=')) return;
      const decoded = decodeImportHash(window.location.hash);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);

      if (!decoded.ok || !decoded.posts || decoded.posts.length === 0) {
        if (decoded.error) setFetchError(decoded.error);
        return;
      }

      const handle = decoded.handle || 'imported_account';
      const importedPosts = decoded.posts;
      setFetchError(null);
      setQueryHandle(handle);
      setCheckedTodos({});

      const cached = loadCachedProfile(handle);
      const immediateProfile: XAccountProfile = cached
        ? {
            ...cached,
            posts: importedPosts,
            fetchedAt: new Date().toISOString(),
            dataNote: `${importedPosts.length} posts imported`,
          }
        : {
            handle,
            name: `@${handle}`,
            bio: '',
            followers: 0,
            following: 0,
            totalPosts: importedPosts.length,
            createdAt: '2024-01-01T00:00:00Z',
            verified: false,
            verificationTier: 'none',
            posts: importedPosts,
            source: 'live-fxtwitter',
            fetchedAt: new Date().toISOString(),
            dataNote: `${importedPosts.length} posts imported`,
          };
      saveCachedProfile(immediateProfile);
      setActiveProfile(immediateProfile);
      setActiveView('todos');

      let enrichedProfile: XAccountProfile = immediateProfile;
      const liveMeta = await fetchLiveXAccount(handle);
      if (liveMeta.ok && liveMeta.profile) {
        const mergedMap = new Map<string, XPostSample>();
        for (const p of liveMeta.profile.posts) mergedMap.set(p.id, p);
        for (const p of importedPosts) mergedMap.set(p.id, p);
        enrichedProfile = {
          ...liveMeta.profile,
          posts: Array.from(mergedMap.values()),
          dataNote: `${importedPosts.length} posts imported`,
        };
        saveCachedProfile(enrichedProfile);
        setActiveProfile((current) =>
          current && current.handle.toLowerCase() === handle.toLowerCase() ? enrichedProfile : current,
        );
      }

      const candidates = [...importedPosts]
        .filter((p) => /^\d{8,}$/.test(p.id))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 8);

      if (candidates.length > 0) {
        const postUpdates = new Map<string, XPostSample>();
        let authorFromStatus: XAccountProfile | undefined;

        for (let i = 0; i < candidates.length; i += 3) {
          const batch = candidates.slice(i, i + 3);
          const results = await Promise.allSettled(
            batch.map((p) => fetchSingleTweet(p.id, { skipCache: true })),
          );
          for (const res of results) {
            if (res.status === 'fulfilled' && res.value.ok && res.value.post) {
              postUpdates.set(res.value.post.id, res.value.post);
              if (
                !authorFromStatus &&
                res.value.authorProfile &&
                res.value.authorProfile.followers > 0 &&
                res.value.authorProfile.handle.toLowerCase() === handle.toLowerCase()
              ) {
                authorFromStatus = res.value.authorProfile;
              }
            }
          }
        }

        if (postUpdates.size > 0 || authorFromStatus) {
          const nextPosts = enrichedProfile.posts.map((p) => {
            const rich = postUpdates.get(p.id);
            if (!rich) return p;
            return {
              ...p,
              views: rich.views > 0 ? rich.views : p.views,
              likes: Math.max(p.likes, rich.likes),
              replies: Math.max(p.replies, rich.replies),
              reposts: Math.max(p.reposts, rich.reposts),
              quotes: rich.quotes > 0 ? rich.quotes : p.quotes,
              bookmarks: rich.bookmarks > 0 ? rich.bookmarks : p.bookmarks,
              hasExternalLink: rich.hasExternalLink,
              externalUrls: rich.externalUrls ?? p.externalUrls,
              hashtagCount: rich.hashtagCount,
              mediaType: rich.mediaType !== 'text' ? rich.mediaType : p.mediaType,
            };
          });

          const fullyEnriched: XAccountProfile = {
            ...enrichedProfile,
            verified: authorFromStatus ? authorFromStatus.verified : enrichedProfile.verified,
            verificationTier: authorFromStatus
              ? authorFromStatus.verificationTier
              : enrichedProfile.verificationTier,
            followers:
              authorFromStatus && authorFromStatus.followers > 0
                ? authorFromStatus.followers
                : enrichedProfile.followers,
            following:
              authorFromStatus && authorFromStatus.following > 0
                ? authorFromStatus.following
                : enrichedProfile.following,
            avatarUrl: authorFromStatus?.avatarUrl ?? enrichedProfile.avatarUrl,
            bio: authorFromStatus?.bio || enrichedProfile.bio,
            posts: nextPosts,
            dataNote: `${importedPosts.length} posts imported (${postUpdates.size} enriched)`,
          };
          saveCachedProfile(fullyEnriched);
          setActiveProfile((current) =>
            current && current.handle.toLowerCase() === handle.toLowerCase() ? fullyEnriched : current,
          );
        }
      }
    };

    void ingestHash();
    window.addEventListener('hashchange', ingestHash);
    return () => window.removeEventListener('hashchange', ingestHash);
  }, []);

  const analysis = useMemo(
    () => (activeProfile ? analyzeAccount(activeProfile) : null),
    [activeProfile],
  );

  const shadowbanRiskCount = analysis
    ? analysis.shadowbanSignals.filter((s) => s.severity === 'risk').length
    : 0;
  const maxPhoenixGainPer1k = analysis?.maxPhoenixGainPer1k ?? 0;

  const handleToggleTodo = (id: string) => {
    setCheckedTodos((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = queryHandle.trim();
    if (!raw) return;

    const isTweetUrl = Boolean(extractTweetIdFromInput(raw));

    setLoading(true);
    setFetchError(null);
    const res = await fetchLiveXAccount(raw);
    setLoading(false);

    if (res.ok && res.profile) {
      setCheckedTodos({});
      setActiveProfile(res.profile);
      setActiveView(isTweetUrl ? 'todos' : 'score');
    } else {
      setFetchError(
        res.error ??
          (lang === 'zh' ? '未能拉取该账号的公开数据。' : 'Could not fetch account data.'),
      );
    }
  };

  const handleRetryCurrent = async () => {
    if (!activeProfile) return;
    setLoading(true);
    setFetchError(null);
    const res = await fetchLiveXAccount(activeProfile.handle);
    setLoading(false);
    if (res.ok && res.profile) setActiveProfile(res.profile);
    else if (res.error) setFetchError(res.error);
  };

  const needsAccount =
    activeView === 'score' ||
    activeView === 'todos' ||
    activeView === 'shadowban' ||
    activeView === 'benchmarks';
  const showingEntry = needsAccount && !analysis;

  return (
    <div className="flex min-h-screen bg-canvas text-primary">
      <WorkspaceSidebar
        lang={lang}
        activeView={activeView}
        onChangeView={setActiveView}
        shadowbanRiskCount={shadowbanRiskCount}
        maxPhoenixGainPer1k={maxPhoenixGainPer1k}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopCommandBar
          lang={lang}
          theme={theme}
          activeView={activeView}
          onChangeView={setActiveView}
          onToggleLang={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          queryHandle={queryHandle}
          onChangeQuery={setQueryHandle}
          onSubmitSearch={handleAnalyzeSubmit}
          loading={loading}
          hideSearch={showingEntry}
        />

        {activeProfile && fetchError && (
          <div className="border-b border-hairline bg-[var(--danger-bg)] px-6 py-2.5 text-xs lg:px-9">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="tone-danger font-medium">{fetchError}</span>
              <button
                type="button"
                onClick={(e) => handleAnalyzeSubmit(e)}
                disabled={loading}
                className="font-medium text-primary underline underline-offset-4 disabled:opacity-50"
              >
                {lang === 'zh' ? '重试' : 'Retry'}
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          {activeView === 'learn' && <AlgorithmLearnView lang={lang} />}
          {activeView === 'draft' && (
            <PhoenixDraftScorer lang={lang} defaultPremium={activeProfile?.verified ?? false} />
          )}
          {needsAccount && !analysis && (
            <HandleEntryView
              lang={lang}
              queryHandle={queryHandle}
              onChangeQuery={setQueryHandle}
              onSubmit={handleAnalyzeSubmit}
              loading={loading}
              error={fetchError}
            />
          )}
          {activeView === 'score' && analysis && (
            <AccountScoreView
              analysis={analysis}
              lang={lang}
              onNavigate={setActiveView}
              onRetryFetch={handleRetryCurrent}
            />
          )}
          {activeView === 'todos' && analysis && (
            <PostTodoView
              analysis={analysis}
              lang={lang}
              checkedIds={checkedTodos}
              onToggleChecked={handleToggleTodo}
            />
          )}
          {activeView === 'shadowban' && analysis && (
            <ShadowbanChecker analysis={analysis} lang={lang} />
          )}
          {activeView === 'benchmarks' && analysis && (
            <BenchmarkSection analysis={analysis} lang={lang} />
          )}
        </main>
      </div>
    </div>
  );
}
