import type { MediaType, XAccountProfile, XPostSample } from '../types/algorithm';

export interface FetchLiveResult {
  ok: boolean;
  profile?: XAccountProfile;
  error?: string;
}

export interface FetchSingleTweetResult {
  ok: boolean;
  post?: XPostSample;
  authorProfile?: XAccountProfile;
  error?: string;
}

function cleanHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    .trim();
}

export function extractTweetIdFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status(?:es)?\/(\d{8,})/i);
  if (urlMatch) return urlMatch[1];
  if (/^\d{8,}$/.test(trimmed)) return trimmed;
  return null;
}

/**
 * Extracts deduplicated, newest-first numeric status IDs belonging to `handle`
 * from Jina Reader HTML or Markdown profile snapshots.
 */
export function extractStatusIdsFromProfileHtml(
  rawContent: string,
  handle: string,
  maxIds = 12,
): string[] {
  const clean = cleanHandle(handle);
  if (!clean || !rawContent) return [];
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?:https?:\\/\\/(?:www\\.)?(?:x|twitter)\\.com)?\\/${escaped}\\/status(?:es)?\\/(\\d{10,22})`,
    'gi',
  );
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rawContent)) !== null) {
    seen.add(match[1]);
  }
  return Array.from(seen)
    .sort((a, b) => b.length - a.length || b.localeCompare(a))
    .slice(0, maxIds);
}

async function fetchRecentPostsViaJina(
  handle: string,
  maxPosts = 10,
): Promise<{ posts: XPostSample[]; authorProfile?: XAccountProfile }> {
  const targetUrl = `https://r.jina.ai/https://x.com/${encodeURIComponent(handle)}`;
  let ids: string[] = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18_000);
    try {
      const htmlRes = await fetch(targetUrl, {
        headers: { 'X-Return-Format': 'html' },
        signal: controller.signal,
      });
      if (htmlRes.ok) {
        const htmlText = await htmlRes.text();
        ids = extractStatusIdsFromProfileHtml(htmlText, handle, maxPosts);
      }
    } catch {
      // Fall through to headerless plain request below
    } finally {
      clearTimeout(timer);
    }

    if (ids.length === 0) {
      const controller2 = new AbortController();
      const timer2 = setTimeout(() => controller2.abort(), 18_000);
      try {
        const mdRes = await fetch(targetUrl, { signal: controller2.signal });
        if (mdRes.ok) {
          const mdText = await mdRes.text();
          ids = extractStatusIdsFromProfileHtml(mdText, handle, maxPosts);
        }
      } catch {
        // Ignore fallback failure
      } finally {
        clearTimeout(timer2);
      }
    }
  } catch {
    return { posts: [] };
  }

  if (ids.length === 0) return { posts: [] };

  const targetLower = handle.toLowerCase();
  const postsMap = new Map<string, XPostSample>();
  let authorProfile: XAccountProfile | undefined;

  for (let i = 0; i < ids.length; i += 4) {
    const batch = ids.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map((id) => fetchSingleTweet(id, { skipCache: true })),
    );
    for (const res of results) {
      if (res.status !== 'fulfilled' || !res.value.ok || !res.value.post) continue;
      const author = res.value.authorProfile;
      if (author && author.handle.toLowerCase() !== targetLower) continue;
      postsMap.set(res.value.post.id, res.value.post);
      if (
        !authorProfile &&
        author &&
        author.followers > 0 &&
        author.handle.toLowerCase() === targetLower
      ) {
        authorProfile = author;
      }
    }
  }

  const posts = Array.from(postsMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return { posts, authorProfile };
}

function detectMediaType(tweet: Record<string, unknown>, hasExternalLink: boolean): MediaType {
  const media = tweet.media as Record<string, unknown> | undefined;
  if (media && typeof media === 'object') {
    const videos = media.videos as unknown[] | undefined;
    const photos = media.photos as unknown[] | undefined;
    const all = media.all as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(videos) && videos.length > 0) return 'video';
    if (Array.isArray(all) && all.some((m) => m.type === 'video' || m.type === 'gif')) return 'video';
    if (Array.isArray(photos) && photos.length > 0) return 'photo';
    if (Array.isArray(all) && all.some((m) => m.type === 'photo')) return 'photo';
  }
  if (tweet.article) return 'article';
  if (hasExternalLink) return 'link';
  return 'text';
}

interface RawFacet {
  type?: string;
  original?: string;
  replacement?: string;
}

function extractFacets(tweet: Record<string, unknown>): RawFacet[] {
  const rawText = tweet.raw_text as Record<string, unknown> | undefined;
  if (rawText && Array.isArray(rawText.facets)) {
    return rawText.facets as RawFacet[];
  }
  return [];
}

function hasRealMedia(tweet: Record<string, unknown>): boolean {
  const media = tweet.media as Record<string, unknown> | undefined;
  if (!media || typeof media !== 'object') return false;
  const all = media.all as unknown[] | undefined;
  const photos = media.photos as unknown[] | undefined;
  const videos = media.videos as unknown[] | undefined;
  return (
    (Array.isArray(all) && all.length > 0) ||
    (Array.isArray(photos) && photos.length > 0) ||
    (Array.isArray(videos) && videos.length > 0)
  );
}

function mapRawTweetToSample(t: Record<string, unknown>): XPostSample | null {
  const text =
    typeof t.text === 'string'
      ? t.text
      : t.raw_text && typeof t.raw_text === 'object'
        ? String((t.raw_text as Record<string, unknown>).text ?? '')
        : '';
  if (!text && !t.id) return null;

  const facets = extractFacets(t);
  const urlFacets = facets.filter((f) => {
    if (f.type !== 'url') return false;
    const dest = String(f.replacement ?? f.original ?? '');
    return !/^https?:\/\/(www\.)?(x|twitter)\.com\//i.test(dest);
  });
  const hashtagFacets = facets.filter((f) => f.type === 'hashtag');

  const regexUrls = text.match(/https?:\/\/\S+/gi) ?? [];
  const externalRegexUrls = regexUrls.filter((u) => !/https?:\/\/(t\.co\/|x\.com|twitter\.com)/i.test(u));

  const externalUrls = Array.from(
    new Set([
      ...urlFacets.map((f) => String(f.replacement ?? f.original ?? '')).filter(Boolean),
      ...externalRegexUrls,
    ]),
  );

  const hasExternalLink =
    externalUrls.length > 0 ||
    Boolean(t.card) ||
    (regexUrls.length > 0 && !hasRealMedia(t));

  const regexHashtags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const hashtagCount = hashtagFacets.length > 0 ? hashtagFacets.length : regexHashtags.length;

  const createdTs = Number(t.created_timestamp);
  const createdAt =
    Number.isFinite(createdTs) && createdTs > 0
      ? new Date(createdTs * 1000).toISOString()
      : typeof t.created_at === 'string' && !Number.isNaN(Date.parse(t.created_at))
        ? new Date(t.created_at).toISOString()
        : new Date().toISOString();

  const views = Number(t.views ?? t.view_count ?? 0) || 0;
  const likes = Number(t.likes ?? t.favorite_count ?? 0) || 0;
  const replies = Number(t.replies ?? t.reply_count ?? 0) || 0;
  const reposts = Number(t.retweets ?? t.reposts ?? t.retweet_count ?? 0) || 0;
  const quotes = Number(t.quotes ?? t.quote_count ?? 0) || 0;
  const bookmarks = Number(t.bookmarks ?? t.bookmark_count ?? 0) || 0;
  const url = typeof t.url === 'string' && /^https?:\/\//i.test(t.url) ? t.url : undefined;

  return {
    id: String(t.id ?? Math.random().toString(36).slice(2)),
    url,
    text,
    createdAt,
    views: views > 0 ? views : Math.max(likes * 28, 10),
    likes,
    replies,
    reposts,
    quotes,
    bookmarks,
    mediaType: detectMediaType(t, hasExternalLink),
    hasExternalLink,
    externalUrls: externalUrls.length > 0 ? externalUrls : undefined,
    hashtagCount,
    isReply: Boolean(t.replying_to),
    isNoteTweet: Boolean(t.is_note_tweet),
  };
}

export function extractPostsFromPayload(payload: unknown, targetHandle?: string): XPostSample[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const rawList =
    (Array.isArray(obj.statuses) && obj.statuses) ||
    (Array.isArray(obj.tweets) && obj.tweets) ||
    (Array.isArray(obj.results) && obj.results) ||
    (Array.isArray(payload) && payload) ||
    [];

  const normalizedTarget = targetHandle?.toLowerCase();
  const posts: XPostSample[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const t = ((item as Record<string, unknown>).tweet ?? item) as Record<string, unknown>;

    if (t.reposted_by) continue;
    if (normalizedTarget && t.author && typeof t.author === 'object') {
      const authorScreenName = String((t.author as Record<string, unknown>).screen_name ?? '').toLowerCase();
      if (authorScreenName && authorScreenName !== normalizedTarget) {
        continue;
      }
    }

    const mapped = mapRawTweetToSample(t);
    if (mapped) posts.push(mapped);
  }
  return posts;
}

function extractAuthorFromStatuses(payload: unknown, handle: string): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const list =
    (Array.isArray(obj.results) && obj.results) ||
    (Array.isArray(obj.statuses) && obj.statuses) ||
    (Array.isArray(obj.tweets) && obj.tweets) ||
    [];
  const target = handle.toLowerCase();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const t = ((item as Record<string, unknown>).tweet ?? item) as Record<string, unknown>;
    if (t.author && typeof t.author === 'object') {
      const a = t.author as Record<string, unknown>;
      if (String(a.screen_name ?? '').toLowerCase() === target) {
        return a;
      }
    }
    if (t.reposted_by && typeof t.reposted_by === 'object') {
      const rb = t.reposted_by as Record<string, unknown>;
      if (String(rb.screen_name ?? '').toLowerCase() === target) {
        return rb;
      }
    }
  }
  return null;
}

export function parseUserObject(
  rawPayload: unknown,
  handleFallback: string,
  posts: XPostSample[],
  source: XAccountProfile['source'],
): XAccountProfile | null {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const root = rawPayload as Record<string, unknown>;
  const u = (root.user ?? root.profile ?? root.author ?? root) as Record<string, unknown>;
  if (!u || typeof u !== 'object') return null;

  const screenName = String(u.screen_name ?? u.username ?? handleFallback);
  const followers = Number(u.followers ?? u.followers_count ?? NaN);
  if (!Number.isFinite(followers)) return null;

  const following = Number(u.following ?? u.following_count ?? u.friends_count ?? 0) || 0;
  const totalPosts = Number(u.statuses ?? u.tweets ?? u.tweet_count ?? u.statuses_count ?? 0) || 0;
  const bio = String(u.description ?? u.bio ?? '');
  const avatarUrl =
    typeof u.avatar_url === 'string'
      ? u.avatar_url
      : typeof u.profile_image_url === 'string'
        ? u.profile_image_url
        : undefined;
  const location = typeof u.location === 'string' && u.location ? u.location : undefined;

  let verified = false;
  let verificationTier: XAccountProfile['verificationTier'] = 'none';
  if (typeof u.verified === 'boolean') {
    verified = u.verified;
    verificationTier = verified ? 'blue' : 'none';
  } else if (u.verification && typeof u.verification === 'object') {
    const v = u.verification as Record<string, unknown>;
    verified = Boolean(v.verified);
    const type = String(v.type ?? '').toLowerCase();
    verificationTier =
      type === 'business'
        ? 'business'
        : type === 'government'
          ? 'government'
          : verified
            ? 'blue'
            : 'none';
  }

  const rawJoined = String(u.joined ?? u.created_at ?? '');
  const createdAt =
    rawJoined && !Number.isNaN(Date.parse(rawJoined))
      ? new Date(rawJoined).toISOString()
      : '2022-01-01T00:00:00Z';

  return {
    handle: screenName,
    name: String(u.name ?? screenName),
    bio,
    avatarUrl,
    followers,
    following,
    totalPosts,
    createdAt,
    verified,
    verificationTier,
    location,
    posts,
    source,
    fetchedAt: new Date().toISOString(),
    dataNote:
      posts.length > 0
        ? `${posts.length} recent posts loaded`
        : 'Profile loaded without recent timeline posts',
  };
}

const PROFILE_CACHE_KEY = 'xpulse_profile_cache_v1';
const MAX_CACHED_PROFILES = 12;

export function saveCachedProfile(profile: XAccountProfile): void {
  if (profile.source === 'demo') return;
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, XAccountProfile>) : {};
    const key = profile.handle.toLowerCase();
    parsed[key] = profile;

    const entries = Object.entries(parsed).sort(
      (a, b) => new Date(b[1].fetchedAt).getTime() - new Date(a[1].fetchedAt).getTime(),
    );
    const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHED_PROFILES));
    localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function loadCachedProfile(rawHandle: string): XAccountProfile | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, XAccountProfile>;
    const key = cleanHandle(rawHandle).toLowerCase();
    return parsed[key] ?? null;
  } catch {
    return null;
  }
}

export function mapVxTweetToSample(vx: Record<string, unknown>): XPostSample | null {
  const id = String(vx.tweetID ?? vx.id ?? '');
  const text = typeof vx.text === 'string' ? vx.text : '';
  if (!id && !text) return null;

  const dateEpoch = Number(vx.date_epoch);
  const createdAt =
    Number.isFinite(dateEpoch) && dateEpoch > 0
      ? new Date(dateEpoch * 1000).toISOString()
      : typeof vx.date === 'string' && !Number.isNaN(Date.parse(vx.date))
        ? new Date(vx.date).toISOString()
        : new Date().toISOString();

  const likes = Number(vx.likes ?? 0) || 0;
  const replies = Number(vx.replies ?? 0) || 0;
  const reposts = Number(vx.retweets ?? 0) || 0;
  const viewsRaw = Number(vx.views ?? 0) || 0;
  const views = viewsRaw > 0 ? viewsRaw : Math.max(likes * 28, 10);

  const mediaExt = Array.isArray(vx.media_extended)
    ? (vx.media_extended as Array<Record<string, unknown>>)
    : [];
  const hasVideo = mediaExt.some((m) => m.type === 'video' || m.type === 'gif');
  const hasImage = mediaExt.some((m) => m.type === 'image' || m.type === 'photo') || Boolean(vx.hasMedia);

  const regexUrls = text.match(/https?:\/\/\S+/gi) ?? [];
  const externalUrls = regexUrls.filter((u) => !/https?:\/\/(t\.co\/|x\.com|twitter\.com)/i.test(u));
  const hasExternalLink = externalUrls.length > 0;

  const hashtagsArr = Array.isArray(vx.hashtags) ? vx.hashtags : [];
  const regexHashtags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const hashtagCount = hashtagsArr.length > 0 ? hashtagsArr.length : regexHashtags.length;

  const mediaType: MediaType = hasVideo
    ? 'video'
    : hasImage
      ? 'photo'
      : vx.article
        ? 'article'
        : hasExternalLink
          ? 'link'
          : 'text';

  const url = typeof vx.tweetURL === 'string' && /^https?:\/\//i.test(vx.tweetURL) ? vx.tweetURL : undefined;

  return {
    id,
    url,
    text,
    createdAt,
    views,
    likes,
    replies,
    reposts,
    quotes: 0,
    bookmarks: 0,
    mediaType,
    hasExternalLink,
    externalUrls: externalUrls.length > 0 ? externalUrls : undefined,
    hashtagCount,
    isReply: Boolean(vx.replyingTo),
  };
}

async function fetchJsonWithRetry(
  url: string,
  retries = 2,
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  let lastStatus = 0;
  let lastErr = '';

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url);
      lastStatus = res.status;
      if (res.ok) {
        const data = await res.json();
        return { ok: true, status: res.status, data };
      }
      if (attempt < retries && (res.status >= 500 || res.status === 429 || res.status === 404)) {
        await new Promise((r) => setTimeout(r, 650 * (attempt + 1)));
        continue;
      }
      return { ok: false, status: res.status, data: null };
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 650 * (attempt + 1)));
        continue;
      }
    }
  }
  return { ok: false, status: lastStatus, data: null, error: lastErr || undefined };
}

/**
 * Fetches a single public post by X URL or numeric status ID using api.fxtwitter.com/2/status/{id}
 * with CORS-enabled api.vxtwitter.com fallback.
 */
export async function fetchSingleTweet(
  rawUrlOrId: string,
  options?: { skipCache?: boolean },
): Promise<FetchSingleTweetResult> {
  const id = extractTweetIdFromInput(rawUrlOrId);
  if (!id) {
    return {
      ok: false,
      error: '未识别到有效推文链接或 ID，请粘贴类似 https://x.com/user/status/1234567890 的链接。',
    };
  }

  // Primary: FxTwitter v2 status endpoint (includes views, bookmarks, quotes, and full author profile)
  const fxRes = await fetchJsonWithRetry(`https://api.fxtwitter.com/2/status/${encodeURIComponent(id)}`, 2);
  if (fxRes.ok && fxRes.data && typeof fxRes.data === 'object') {
    const payload = fxRes.data as Record<string, unknown>;
    const rawStatus = (payload.status ?? payload.tweet) as Record<string, unknown> | undefined;
    if (rawStatus && typeof rawStatus === 'object') {
      const post = mapRawTweetToSample(rawStatus);
      if (post) {
        let authorProfile: XAccountProfile | undefined;
        if (rawStatus.author && typeof rawStatus.author === 'object') {
          const parsed = parseUserObject(
            { user: rawStatus.author },
            String((rawStatus.author as Record<string, unknown>).screen_name ?? 'unknown'),
            [post],
            'live-fxtwitter',
          );
          if (parsed) {
            authorProfile = parsed;
            if (!options?.skipCache) saveCachedProfile(parsed);
          }
        }
        return { ok: true, post, authorProfile };
      }
    }
  }

  // Fallback: VxTwitter public status API (CORS access-control-allow-origin: *)
  const vxRes = await fetchJsonWithRetry(`https://api.vxtwitter.com/i/status/${encodeURIComponent(id)}`, 1);
  if (vxRes.ok && vxRes.data && typeof vxRes.data === 'object') {
    const vx = vxRes.data as Record<string, unknown>;
    const post = mapVxTweetToSample(vx);
    if (post) {
      const screenName = String(vx.user_screen_name ?? '');
      let authorProfile: XAccountProfile | undefined;
      if (screenName) {
        const existing = loadCachedProfile(screenName);
        if (existing) {
          const merged = [post, ...existing.posts.filter((p) => p.id !== post.id)];
          authorProfile = { ...existing, posts: merged };
          if (!options?.skipCache) saveCachedProfile(authorProfile);
        } else {
          authorProfile = {
            handle: screenName,
            name: String(vx.user_name ?? screenName),
            bio: '',
            avatarUrl:
              typeof vx.user_profile_image_url === 'string' ? vx.user_profile_image_url : undefined,
            followers: 0,
            following: 0,
            totalPosts: 1,
            createdAt: '2024-01-01T00:00:00Z',
            verified: false,
            verificationTier: 'none',
            posts: [post],
            source: 'live-fxtwitter',
            fetchedAt: new Date().toISOString(),
            dataNote: 'Loaded via VxTwitter fallback (profile follower counts unavailable)',
          };
          if (!options?.skipCache) saveCachedProfile(authorProfile);
        }
      }
      return { ok: true, post, authorProfile };
    }
  }

  return {
    ok: false,
    error: fxRes.error
      ? `拉取推文失败：${fxRes.error}`
      : `公共接口返回 HTTP ${fxRes.status || 'ERR'}，未能读取推文 ${id}`,
  };
}

export async function fetchLiveXAccount(
  rawInput: string,
  customProxyUrl?: string,
): Promise<FetchLiveResult> {
  // If user pasted a direct status URL into the top bar, load that tweet + its author profile directly
  const statusId = extractTweetIdFromInput(rawInput);
  if (statusId) {
    const single = await fetchSingleTweet(statusId);
    if (single.ok && single.authorProfile) {
      return { ok: true, profile: single.authorProfile };
    }
    return { ok: false, error: single.error ?? `未能读取推文 ${statusId}` };
  }

  const handle = cleanHandle(rawInput);
  if (!handle || !/^[A-Za-z0-9_]{1,20}$/.test(handle)) {
    return { ok: false, error: '用户名格式无效，请只输入字母、数字或下划线。' };
  }

  if (customProxyUrl && customProxyUrl.trim().length > 0) {
    const base = customProxyUrl.trim().replace(/\/+$/, '');
    const res = await fetchJsonWithRetry(`${base}/api/analyze/${encodeURIComponent(handle)}`, 1);
    if (res.ok && res.data && typeof res.data === 'object') {
      const data = res.data as { profile?: unknown; statuses?: unknown };
      const posts = extractPostsFromPayload(data.statuses, handle);
      const profilePayload = data.profile ?? extractAuthorFromStatuses(data.statuses, handle);
      const profile = parseUserObject(profilePayload, handle, posts, 'custom-proxy');
      if (profile) {
        saveCachedProfile(profile);
        return { ok: true, profile };
      }
    }
  }

  const encoded = encodeURIComponent(handle);
  const [profileAttempt, statusesAttempt] = await Promise.all([
    fetchJsonWithRetry(`https://api.fxtwitter.com/2/profile/${encoded}`, 1),
    fetchJsonWithRetry(`https://api.fxtwitter.com/2/profile/${encoded}/statuses`, 0),
  ]);

  let posts = statusesAttempt.ok ? extractPostsFromPayload(statusesAttempt.data, handle) : [];
  let profileSource: unknown = profileAttempt.ok ? profileAttempt.data : null;

  if (!profileSource && statusesAttempt.ok) {
    profileSource = extractAuthorFromStatuses(statusesAttempt.data, handle);
  }

  // Fallback to VxTwitter public profile endpoint (verified CORS HTTP 200 even when FxTwitter returns 404)
  if (!profileSource) {
    const vxProfile = await fetchJsonWithRetry(`https://api.vxtwitter.com/${encoded}`, 1);
    if (vxProfile.ok) profileSource = vxProfile.data;
  }

  if (!profileSource) {
    const v1 = await fetchJsonWithRetry(`https://api.fxtwitter.com/${encoded}`, 0);
    if (v1.ok) profileSource = v1.data;
  }

  // Two-stage CORS-native timeline fallback when FxTwitter /statuses returns 500 or empty:
  // discover recent status IDs via r.jina.ai, then hydrate full metrics & Premium status via /2/status/{id}
  let hydratedAuthor: XAccountProfile | undefined;
  if (posts.length === 0) {
    const jinaRes = await fetchRecentPostsViaJina(handle, 10);
    if (jinaRes.posts.length > 0) {
      posts = jinaRes.posts;
    }
    hydratedAuthor = jinaRes.authorProfile;
  }

  // Preserve any previously added/cached posts only when both FxTwitter /statuses and Jina returned empty
  const cached = loadCachedProfile(handle);
  if (posts.length === 0 && cached && cached.posts.length > 0) {
    posts = cached.posts;
  }

  let profile = parseUserObject(profileSource, handle, posts, 'live-fxtwitter');
  if (profile && hydratedAuthor) {
    profile = {
      ...profile,
      verified: hydratedAuthor.verified || profile.verified,
      verificationTier:
        hydratedAuthor.verificationTier !== 'none'
          ? hydratedAuthor.verificationTier
          : profile.verificationTier,
      followers: hydratedAuthor.followers > 0 ? hydratedAuthor.followers : profile.followers,
      following: hydratedAuthor.following > 0 ? hydratedAuthor.following : profile.following,
      totalPosts: hydratedAuthor.totalPosts > 0 ? hydratedAuthor.totalPosts : profile.totalPosts,
      avatarUrl: hydratedAuthor.avatarUrl ?? profile.avatarUrl,
      bio: hydratedAuthor.bio || profile.bio,
      createdAt: hydratedAuthor.createdAt || profile.createdAt,
    };
  } else if (!profile && hydratedAuthor) {
    profile = {
      ...hydratedAuthor,
      posts,
      fetchedAt: new Date().toISOString(),
      dataNote:
        posts.length > 0
          ? `${posts.length} recent posts loaded`
          : 'Profile loaded without recent timeline posts',
    };
  }

  if (profile) {
    saveCachedProfile(profile);
    return { ok: true, profile };
  }

  // Fallback to locally cached live snapshot if all live profile endpoints fail
  if (cached) {
    return {
      ok: true,
      profile: {
        ...cached,
        dataNote: 'Loaded from local cache (public profile endpoint temporarily unavailable)',
      },
    };
  }

  const statusText = profileAttempt.status ? `HTTP ${profileAttempt.status}` : '无响应';
  const reason = profileAttempt.error
    ? `网络请求失败（${profileAttempt.error}）`
    : profileAttempt.status === 429
      ? '免费公开接口暂时繁忙（HTTP 429，并非账号异常）'
      : `${statusText}，免费公开资料接口暂时不可用`;

  return {
    ok: false,
    error: `未能从公共资料接口获取 @${handle}（${reason}）。请稍后点击重试，或检查用户名是否正确。`,
  };
}

/**
 * Parses JSON exported by the read-only X profile page DOM extractor script.
 */
export function parseExtractedTweetsJson(
  rawJson: string,
  fallbackHandle?: string,
): { ok: boolean; posts?: XPostSample[]; handle?: string; error?: string } {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴从 X 主页控制台复制出来的 JSON 内容。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'JSON 格式无效，请完整粘贴提取脚本输出的内容。' };
  }

  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).posts)
      ? ((parsed as Record<string, unknown>).posts as unknown[])
      : null;

  const extractedHandle =
    !Array.isArray(parsed) &&
    parsed &&
    typeof parsed === 'object' &&
    typeof (parsed as Record<string, unknown>).handle === 'string'
      ? cleanHandle(String((parsed as Record<string, unknown>).handle))
      : fallbackHandle
        ? cleanHandle(fallbackHandle)
        : undefined;

  if (!arr || arr.length === 0) {
    return { ok: false, error: '未在 JSON 中找到任何推文条目。' };
  }

  const posts: XPostSample[] = [];
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const text = String(rec.text ?? '').trim();
    const url = typeof rec.url === 'string' && /^https?:\/\//i.test(rec.url) ? rec.url : undefined;
    const id = String(rec.id ?? (url ? extractTweetIdFromInput(url) : null) ?? `dom-${i}`);
    if (!text && !url) continue;

    const views = Number(rec.views ?? 0) || 0;
    const likes = Number(rec.likes ?? 0) || 0;
    const replies = Number(rec.replies ?? 0) || 0;
    const reposts = Number(rec.reposts ?? rec.retweets ?? 0) || 0;
    const quotes = Number(rec.quotes ?? 0) || 0;
    const bookmarks = Number(rec.bookmarks ?? 0) || 0;

    const externalUrls = Array.isArray(rec.externalUrls)
      ? rec.externalUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : (text.match(/https?:\/\/\S+/gi) ?? []).filter(
          (u) => !/https?:\/\/(t\.co\/|x\.com|twitter\.com)/i.test(u),
        );
    const hasExternalLink = externalUrls.length > 0;

    const hashtagsArr = Array.isArray(rec.hashtags) ? rec.hashtags : [];
    const regexHashtags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const hashtagCount = hashtagsArr.length > 0 ? hashtagsArr.length : regexHashtags.length;

    const hasVideo = Boolean(rec.hasVideo);
    const hasMedia = Boolean(rec.hasMedia);
    const mediaType: MediaType = hasVideo
      ? 'video'
      : hasMedia
        ? 'photo'
        : hasExternalLink
          ? 'link'
          : 'text';

    const rawDate = typeof rec.createdAt === 'string' ? rec.createdAt : '';
    const createdAt =
      rawDate && !Number.isNaN(Date.parse(rawDate))
        ? new Date(rawDate).toISOString()
        : new Date(Date.now() - i * 86400_000).toISOString();

    posts.push({
      id,
      url,
      text: text || `Post ${id}`,
      createdAt,
      views: views > 0 ? views : Math.max(likes * 28, 10),
      likes,
      replies,
      reposts,
      quotes,
      bookmarks,
      mediaType,
      hasExternalLink,
      externalUrls: externalUrls.length > 0 ? externalUrls : undefined,
      hashtagCount,
    });
  }

  if (posts.length === 0) {
    return { ok: false, error: '没有解析出有效的推文记录。' };
  }

  return { ok: true, posts, handle: extractedHandle };
}

/**
 * UTF-8 safe base64url encoder/decoder for #import=... bookmarklet transfer
 */
export function encodeImportPayload(payload: { handle?: string; posts: unknown[] }): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeImportHash(
  hash: string,
): { ok: boolean; handle?: string; posts?: XPostSample[]; error?: string } {
  const cleaned = hash.replace(/^#/, '');
  const match = cleaned.match(/(?:^|&)import=([A-Za-z0-9\-_]+)/);
  if (!match) {
    return { ok: false, error: '未检测到导入数据。' };
  }

  try {
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return parseExtractedTweetsJson(json);
  } catch {
    return { ok: false, error: '书签导入数据损坏或被浏览器截断，请改用控制台 JSON 导入。' };
  }
}

export function buildBookmarkletHref(targetAppUrl: string): string {
  const safeTarget = JSON.stringify(targetAppUrl);
  const code = `(function(){
var app=${safeTarget};
var n=function(s){if(!s)return 0;var m=s.replace(/,/g,'').match(/([\\d.]+)\\s*([KMB])?/i);if(!m)return 0;var k={K:1e3,M:1e6,B:1e9}[(m[2]||'').toUpperCase()]||1;return Math.round(parseFloat(m[1])*k);};
var h=(location.pathname.split('/')[1]||'').replace(/^@/,'');
var hl=h.toLowerCase();
var seen={},posts=[];
document.querySelectorAll('article[data-testid="tweet"]').forEach(function(el){
  if(posts.length>=20)return;
  var a=el.querySelector('a[href*="/status/"]');
  if(!a)return;
  var u=new URL(a.getAttribute('href'),'https://x.com').href;
  var pm=u.match(/x\\.com\\/([^/]+)\\/status\\/(\\d+)/i);
  if(!pm)return;
  if(hl&&pm[1].toLowerCase()!==hl)return;
  var id=pm[2];
  if(seen[id])return;
  seen[id]=1;
  var tEl=el.querySelector('[data-testid="tweetText"]');
  var text=(tEl?tEl.innerText:'').slice(0,320);
  var dt=el.querySelector('time');
  var createdAt=dt?dt.getAttribute('datetime')||'':'';
  var pk=function(tid){var x=el.querySelector('[data-testid="'+tid+'"]');return x?n(x.getAttribute('aria-label')||x.innerText):0;};
  var g=el.querySelector('[role="group"]');
  var ga=g?g.getAttribute('aria-label')||'':'';
  var vEl=el.querySelector('a[href*="/analytics"]');
  var views=vEl?n(vEl.getAttribute('aria-label')||vEl.innerText):0;
  if(!views&&ga){var vm=ga.match(/([\\d.,]+\\s*[KMB]?)\\s*(?:views?|查看|观看)/i);if(vm)views=n(vm[1]);}
  var bm=pk('bookmark');
  if(!bm&&ga){var bmm=ga.match(/([\\d.,]+\\s*[KMB]?)\\s*(?:bookmarks?|书签|收藏)/i);if(bmm)bm=n(bmm[1]);}
  var hasVideo=!!el.querySelector('video,[data-testid="videoPlayer"]');
  var hasMedia=!!el.querySelector('[data-testid="tweetPhoto"]');
  var ext=[];
  el.querySelectorAll('[data-testid="tweetText"] a[href^="https://t.co/"]').forEach(function(l){var s=l.innerText||'';if(s&&s.indexOf('x.com')<0&&s[0]!=='#'&&s[0]!=='@')ext.push(s);});
  var tags=(text.match(/#[\\p{L}\\p{N}_]+/gu)||[]).map(function(x){return x.slice(1);});
  posts.push({id:id,url:u,text:text,createdAt:createdAt,views:views,likes:pk('like'),replies:pk('reply'),reposts:pk('retweet'),bookmarks:bm,hasMedia:hasMedia,hasVideo:hasVideo,externalUrls:ext,hashtags:tags});
});
if(!posts.length){alert('XPulse: 未检测到 @'+h+' 的推文，请在个人主页滚动几屏后再点击此书签。');return;}
var json=JSON.stringify({handle:h,posts:posts});
var b64=btoa(unescape(encodeURIComponent(json))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
window.open(app+'#import='+b64,'_blank');
})();`;
  return `javascript:${encodeURIComponent(code)}`;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }
  return rows;
}

export function parseXAnalyticsCsv(
  csvText: string,
  meta: {
    handle: string;
    name?: string;
    followers: number;
    following: number;
    verified: boolean;
  },
): { ok: boolean; profile?: XAccountProfile; error?: string } {
  const rows = parseCsvRows(csvText.trim());
  if (rows.length < 2) {
    return { ok: false, error: 'CSV must contain a header row and at least one post row.' };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const dateIdx = idx('date', 'time', 'created');
  const textIdx = idx('post text', 'tweet text', 'text', 'content');
  const viewsIdx = idx('impressions', 'views');
  const likesIdx = idx('likes', 'favorites');
  const repliesIdx = idx('replies');
  const repostsIdx = idx('reposts', 'retweets');
  const quotesIdx = idx('quotes');
  const bookmarksIdx = idx('bookmarks');
  const urlClicksIdx = idx('url clicks', 'link clicks');
  const profileClicksIdx = idx('profile visits', 'user profile clicks');

  if (viewsIdx === -1 && likesIdx === -1) {
    return {
      ok: false,
      error: 'Could not find Impressions/Views or Likes columns in CSV header.',
    };
  }

  const num = (r: string[], i: number) => {
    if (i < 0 || i >= r.length) return 0;
    const cleaned = r[i].replace(/[^0-9.-]/g, '');
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : 0;
  };

  const posts: XPostSample[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const text = textIdx >= 0 ? (row[textIdx] ?? '').trim() : `Post #${r}`;
    const views = num(row, viewsIdx);
    const likes = num(row, likesIdx);
    const replies = num(row, repliesIdx);
    const reposts = num(row, repostsIdx);
    const quotes = num(row, quotesIdx);
    const bookmarks = num(row, bookmarksIdx);
    const urlClicks = num(row, urlClicksIdx);
    const profileClicks = num(row, profileClicksIdx);

    if (views === 0 && likes === 0 && !text) continue;

    const regexUrls = text.match(/https?:\/\/\S+/gi) ?? [];
    const hasUrl = regexUrls.length > 0 || urlClicks > 0;
    const hashtags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const rawDate = dateIdx >= 0 ? row[dateIdx]?.trim() : '';
    const parsedTime =
      rawDate && !Number.isNaN(Date.parse(rawDate))
        ? new Date(rawDate).toISOString()
        : new Date(Date.now() - r * 86400_000).toISOString();

    const mediaType: MediaType = hasUrl
      ? 'link'
      : /video|demo|watch|clip/i.test(text)
        ? 'video'
        : /chart|diagram|screenshot|image|photo/i.test(text)
          ? 'photo'
          : 'text';

    posts.push({
      id: `csv-${r}`,
      text: text || `Imported Post #${r}`,
      createdAt: parsedTime,
      views: Math.max(1, views),
      likes,
      replies,
      reposts,
      quotes,
      bookmarks,
      urlClicks,
      profileClicks,
      mediaType,
      hasExternalLink: hasUrl,
      externalUrls: regexUrls.length > 0 ? regexUrls : undefined,
      hashtagCount: hashtags.length,
    });
  }

  if (posts.length === 0) {
    return { ok: false, error: 'No valid post rows could be parsed from CSV.' };
  }

  const handle = cleanHandle(meta.handle) || 'my_account';
  return {
    ok: true,
    profile: {
      handle,
      name: meta.name?.trim() || `@${handle}`,
      bio: '',
      followers: Math.max(0, meta.followers),
      following: Math.max(0, meta.following),
      totalPosts: posts.length,
      createdAt: '2023-01-01T00:00:00Z',
      verified: meta.verified,
      verificationTier: meta.verified ? 'blue' : 'none',
      posts,
      source: 'csv-import',
      fetchedAt: new Date().toISOString(),
      dataNote: `${posts.length} posts imported`,
    },
  };
}
