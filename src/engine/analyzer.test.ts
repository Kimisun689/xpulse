import { describe, expect, it } from 'vitest';
import { buildDemoProfiles, SAMPLE_UNDER_THE_HOOD_JSON } from '../data/algorithmData';
import {
  analyzeAccount,
  authorDiversityMultiplier,
  computePhoenixFormulaDemo,
  computePostPhoenixScore,
  getTierForFollowers,
  parseUnderTheHoodJson,
  simulateCheckedTodos,
  simulateTweetDraft,
} from './analyzer';
import {
  buildBookmarkletHref,
  decodeImportHash,
  encodeImportPayload,
  extractPostsFromPayload,
  extractStatusIdsFromProfileHtml,
  extractTweetIdFromInput,
  loadCachedProfile,
  mapVxTweetToSample,
  parseExtractedTweetsJson,
  parseUserObject,
  parseXAnalyticsCsv,
  saveCachedProfile,
} from '../services/xFetcher';

describe('X Algorithm Analyzer Engine', () => {
  it('classifies follower tiers accurately', () => {
    expect(getTierForFollowers(42).id).toBe('seed');
    expect(getTierForFollowers(450).id).toBe('nano');
    expect(getTierForFollowers(4820).id).toBe('micro');
    expect(getTierForFollowers(42600).id).toBe('mid');
    expect(getTierForFollowers(250000).id).toBe('macro');
  });

  it('computes Author Diversity exponential decay with floor', () => {
    expect(authorDiversityMultiplier(0)).toBeCloseTo(1.0);
    expect(authorDiversityMultiplier(1, 0.5, 0.25)).toBeCloseTo(0.625);
    expect(authorDiversityMultiplier(2, 0.5, 0.25)).toBeCloseTo(0.4375);
    expect(authorDiversityMultiplier(20, 0.5, 0.25)).toBeGreaterThanOrEqual(0.25);
  });

  it('computes exact hand-verified Phoenix ranking score per 1K views and TweepCred baseline', () => {
    const post = {
      id: '1000000000000000001',
      text: 'Sample benchmark write-up https://example.com/report',
      createdAt: new Date().toISOString(),
      views: 862,
      likes: 13,
      replies: 1,
      reposts: 0,
      quotes: 0,
      bookmarks: 9,
      mediaType: 'photo' as const,
      hasExternalLink: true,
      hashtagCount: 0,
    };

    const premiumScore = computePostPhoenixScore(post, true, 0);
    // (13*0.708 + 1*5.0 + 9*0.385) = 17.669; /862 * 1000 = 20.4976...; * 0.70 = 14.348...
    expect(premiumScore.rawWeightedSum).toBeCloseTo(17.669, 3);
    expect(premiumScore.rawPer1kViews).toBeCloseTo(20.5, 1);
    expect(premiumScore.linkMultiplier).toBe(0.7);
    expect(premiumScore.finalPer1kViews).toBeCloseTo(14.35, 1);

    const demos = buildDemoProfiles();
    const healthy = analyzeAccount(demos.indie_builder);
    const risky = analyzeAccount(demos.growth_links);

    expect(healthy.formulaComponents).toHaveLength(5);
    expect(healthy.tweepCredEstimate).toBeGreaterThanOrEqual(65);
    expect(risky.tweepCredEstimate).toBeLessThan(65);
    expect(healthy.accountPhoenixPer1k).toBeGreaterThan(risky.accountPhoenixPer1k);
    expect(healthy.shadowbanRiskLevel).toBe('low');
    expect(risky.shadowbanRiskLevel).toBe('high');
    expect(risky.projectedPhoenixPer1k).toBeGreaterThan(risky.accountPhoenixPer1k);
  });

  it('dynamically recomputes marginal deltas with multiplicative coupling and zero double-counting', () => {
    const now = new Date();
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();

    const result = analyzeAccount({
      handle: 'test_todo_creator',
      name: 'Test Creator',
      bio: 'Testing dynamic counterfactual formula deltas',
      followers: 500,
      following: 1200,
      totalPosts: 20,
      createdAt: '2024-01-01T00:00:00Z',
      verified: false,
      verificationTier: 'none',
      source: 'manual',
      fetchedAt: now.toISOString(),
      posts: [
        {
          id: 'p-reply-48h',
          url: 'https://x.com/test_todo_creator/status/1111111111',
          text: 'A concrete breakdown post with numbers and a question?',
          createdAt: hoursAgo(4),
          views: 300,
          likes: 10,
          replies: 2,
          reposts: 0,
          quotes: 0,
          bookmarks: 5, // 50% bookmark/like -> post_quote_amplify
          mediaType: 'photo',
          hasExternalLink: false,
          hashtagCount: 0,
        },
        {
          id: 'p-short-link-tags',
          text: 'Check https://example.com #AI #SaaS #Tech',
          createdAt: hoursAgo(5), // 1h before p-reply-48h -> p-reply-48h gets Author Diversity pos=1
          views: 25,
          likes: 1,
          replies: 0, // 0 replies & <80 chars -> post_self_reply
          reposts: 0,
          quotes: 0,
          bookmarks: 0,
          mediaType: 'link',
          hasExternalLink: true, // unverified & <medianViews -> post_link_repost AND habit_fix_links
          externalUrls: ['https://example.com'],
          hashtagCount: 3, // habit_fix_hashtags
        },
      ],
    });

    const selfReplyTodo = result.allTodos.find((t) => t.id === 'todo-self-reply-p-short-link-tags');
    const linkRepostTodo = result.allTodos.find((t) => t.id === 'todo-link-repost-p-short-link-tags');
    const habitLinksTodo = result.allTodos.find((t) => t.id === 'todo-habit-links');
    const habitSpacingTodo = result.allTodos.find((t) => t.id === 'todo-habit-spacing');
    const habitTagsTodo = result.allTodos.find((t) => t.id === 'todo-habit-hashtags');
    const ratioTodo = result.allTodos.find((t) => t.id === 'todo-acct-ratio');

    expect(selfReplyTodo).toBeDefined();
    expect(linkRepostTodo).toBeDefined();
    expect(habitLinksTodo).toBeDefined();
    expect(habitSpacingTodo).toBeDefined();
    expect(habitTagsTodo).toBeDefined();
    expect(ratioTodo?.effect.kind).toBe('acct_ratio');

    // No duplicate per-post hashtag/spacing todos
    expect(result.allTodos.some((t) => t.id === 'todo-hashtags-p-short-link-tags')).toBe(false);
    expect(result.allTodos.some((t) => t.id === 'todo-spacing-p-reply-48h')).toBe(false);

    // 1. Multiplicative coupling: fixing link penalty lifts unchecked self-reply's exact marginal delta!
    const baseSim = simulateCheckedTodos(result, {});
    const afterLinkFix = simulateCheckedTodos(result, { 'todo-habit-links': true });
    expect(afterLinkFix.marginalPostDelta['todo-self-reply-p-short-link-tags']).toBeGreaterThan(
      baseSim.marginalPostDelta['todo-self-reply-p-short-link-tags'],
    );

    // 2. Idempotency / zero double-counting: checking post_link_repost drops habit_fix_links delta to 0 (same single link post)
    const afterRepost = simulateCheckedTodos(result, { 'todo-link-repost-p-short-link-tags': true });
    expect(afterRepost.marginalAccountDelta['todo-habit-links']).toBe(0);

    // 3. Checking all To-Dos equals projectedPhoenixPer1k with NO /100 cap
    const allChecked: Record<string, boolean> = {};
    for (const t of result.allTodos) allChecked[t.id] = true;
    const fullSim = simulateCheckedTodos(result, allChecked);
    expect(fullSim.simulatedAccountPhoenixPer1k).toBeCloseTo(result.projectedPhoenixPer1k, 2);
  });

  it('computes interactive Phoenix formula demo and flags Separate Negative Band', () => {
    const positiveDemo = computePhoenixFormulaDemo({
      like: 0.2,
      repost: 0.02,
      follow: 0.01,
      quote: 0.02,
      reply: 0.05,
      mutualReply: 0.04,
      copyLink: 0.03,
      dwell10s: 0.4,
      notInterested: 0,
      mute: 0,
      report: 0,
    });
    expect(positiveDemo.inNegativeBand).toBe(false);
    expect(positiveDemo.netScore).toBeGreaterThan(2);

    const negativeDemo = computePhoenixFormulaDemo({
      like: 0.2,
      repost: 0.01,
      follow: 0,
      quote: 0,
      reply: 0.01,
      mutualReply: 0,
      copyLink: 0,
      dwell10s: 0.1,
      notInterested: 0.02,
      mute: 0.01,
      report: 0.01,
    });
    expect(negativeDemo.inNegativeBand).toBe(true);
    expect(negativeDemo.netScore).toBeLessThan(0);
  });

  it('extracts tweet IDs from X/Twitter URLs and raw numeric IDs', () => {
    expect(extractTweetIdFromInput('https://x.com/sample_creator/status/1000000000000000001')).toBe('1000000000000000001');
    expect(extractTweetIdFromInput('https://twitter.com/karpathy/status/12345678901234?s=20')).toBe('12345678901234');
    expect(extractTweetIdFromInput('1000000000000000001')).toBe('1000000000000000001');
    expect(extractTweetIdFromInput('@sample_creator')).toBeNull();
  });

  it('extracts unique newest-first status IDs for target handle from Jina HTML/Markdown', () => {
    const sampleSnapshot = `
      <a href="/sample_creator/status/1000000000000000005">Post 5</a>
      <a href="/SAMPLE_CREATOR/status/1000000000000000005/photo/1">Photo</a>
      <a href="/sample_creator/status/1000000000000000005/media_tags">Tags</a>
      <a href="/other_user/status/9999999999999999999">Reposted other author</a>
      [1h](https://x.com/sample_creator/status/1000000000000000009)
      <a href="https://twitter.com/sample_creator/status/1000000000000000002">Older</a>
    `;

    expect(extractStatusIdsFromProfileHtml(sampleSnapshot, '@sample_creator')).toEqual([
      '1000000000000000009',
      '1000000000000000005',
      '1000000000000000002',
    ]);
    expect(extractStatusIdsFromProfileHtml(sampleSnapshot, 'sample_creator', 2)).toEqual([
      '1000000000000000009',
      '1000000000000000005',
    ]);
  });

  it('decodes official Under the Hood JSON visibility filtering labels', () => {
    const audit = parseUnderTheHoodJson(SAMPLE_UNDER_THE_HOOD_JSON);
    expect(audit.rawValid).toBe(true);
    expect(audit.status).toBe('restricted');
    expect(audit.affectedPostCount).toBe(2);
    expect(audit.findings.map((f) => f.label)).toContain('SPAM_HIGH_RECALL');
    expect(audit.findings.map((f) => f.label)).toContain('DoNotAmplify');
    expect(audit.findings.map((f) => f.label)).toContain('SearchBlacklist / SearchBan');

    const clean = parseUnderTheHoodJson(JSON.stringify({ account_labels: [], post_level_visibility_filtering: [] }));
    expect(clean.status).toBe('clean');
    expect(clean.findings.length).toBe(0);
  });

  it('penalizes body links, hashtag stuffing, and clustering in Phoenix Draft Simulator', () => {
    const strongDraft = simulateTweetDraft({
      text: 'We benchmarked 5 open-source vector engines on 10M rows and cut p99 latency by 64%.\n\n- Setup & hardware notes\n- Memory footprint table\n- Full reproducible repo in reply\n\nWhich index gave you the best recall/latency trade-off?',
      mediaType: 'photo',
      isPremium: true,
      hoursSinceLastPost: 6,
      linkInFirstReply: true,
      targetsMutualConversation: true,
    });

    const spamDraft = simulateTweetDraft({
      text: 'CHECK THIS OUT NOW https://spam.example.com #AI #Crypto #Web3 #Growth #SaaS',
      mediaType: 'link',
      isPremium: false,
      hoursSinceLastPost: 0.2,
      linkInFirstReply: false,
      targetsMutualConversation: false,
    });

    expect(strongDraft.predictedPhoenixPer1k).toBeGreaterThan(spamDraft.predictedPhoenixPer1k);
    expect(strongDraft.inNegativeBand).toBe(false);
    expect(strongDraft.combinedMultiplier).toBe(1);
    expect(spamDraft.combinedMultiplier).toBeLessThan(0.2);
    expect(spamDraft.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('parses local X Analytics CSV exports cleanly', () => {
    const sampleCsv = [
      'Date,Post text,Impressions,Likes,Replies,Reposts,Quotes,Bookmarks,URL clicks',
      '2026-12-18,"Deep dive on Rust async scheduling (diagram attached)",4200,140,22,19,8,65,0',
      '2026-12-16,"Check out my blog https://example.com/post #tech #dev #ai",310,6,0,0,0,1,4',
    ].join('\n');

    const res = parseXAnalyticsCsv(sampleCsv, {
      handle: '@test_creator',
      followers: 3200,
      following: 410,
      verified: true,
    });

    expect(res.ok).toBe(true);
    expect(res.profile?.posts.length).toBe(2);
    expect(res.profile?.posts[0].views).toBe(4200);
    expect(res.profile?.posts[1].hasExternalLink).toBe(true);
    expect(res.profile?.posts[1].hashtagCount).toBe(3);
  });

  it('parses FxTwitter v2 statuses while skipping reposts of other authors and reading facets', () => {
    const sampleV2Statuses = {
      code: 200,
      results: [
        {
          id: '101',
          url: 'https://x.com/sample_creator/status/101',
          text: 'Original post with link and tags',
          raw_text: {
            text: 'Original post with link https://t.co/abc #Startup #AI',
            facets: [
              { type: 'url', original: 'https://t.co/abc', replacement: 'https://example.com/' },
              { type: 'hashtag', original: 'Startup' },
              { type: 'hashtag', original: 'AI' },
            ],
          },
          author: { screen_name: 'sample_creator', followers: 91, following: 257, statuses: 74, name: 'Sample Creator' },
          views: 208,
          likes: 4,
          replies: 4,
          reposts: 0,
          quotes: 0,
          bookmarks: 1,
          created_timestamp: 1781530140,
          media: {},
          reposted_by: null,
        },
        {
          id: '102',
          text: 'Someone else tweet',
          author: { screen_name: 'other_author', followers: 23000, following: 7000, statuses: 1000, name: 'Other' },
          views: 50000,
          likes: 500,
          replies: 20,
          reposts: 50,
          quotes: 5,
          bookmarks: 100,
          created_timestamp: 1781530000,
          media: {},
          reposted_by: null,
        },
      ],
    };

    const posts = extractPostsFromPayload(sampleV2Statuses, 'sample_creator');
    expect(posts.length).toBe(1);
    expect(posts[0].id).toBe('101');
    expect(posts[0].url).toBe('https://x.com/sample_creator/status/101');
    expect(posts[0].hasExternalLink).toBe(true);
    expect(posts[0].externalUrls).toEqual(['https://example.com/']);
    expect(posts[0].hashtagCount).toBe(2);

    const profile = parseUserObject(
      { user: { screen_name: 'sample_creator', name: 'Sample Creator', followers: 91, following: 257, statuses: 74, verification: { verified: true, type: 'individual' } } },
      'sample_creator',
      posts,
      'live-fxtwitter',
    );
    expect(profile?.totalPosts).toBe(74);
    expect(profile?.verified).toBe(true);
  });

  it('maps VxTwitter fallback payloads accurately and guards localStorage cache helpers in Node', () => {
    const sampleVx = {
      tweetID: '1000000000000000001',
      tweetURL: 'https://twitter.com/sample_creator/status/1000000000000000001',
      text: 'Test post https://example.com/paper',
      date_epoch: 1797581336,
      likes: 13,
      replies: 1,
      retweets: 2,
      hasMedia: true,
      media_extended: [{ type: 'image', url: 'https://pbs.twimg.com/media/test.jpg' }],
      hashtags: ['AI'],
      user_screen_name: 'sample_creator',
      user_name: 'Sample Creator',
    };

    const post = mapVxTweetToSample(sampleVx);
    expect(post).not.toBeNull();
    expect(post?.id).toBe('1000000000000000001');
    expect(post?.likes).toBe(13);
    expect(post?.replies).toBe(1);
    expect(post?.reposts).toBe(2);
    expect(post?.mediaType).toBe('photo');
    expect(post?.hasExternalLink).toBe(true);
    expect(post?.hashtagCount).toBe(1);

    // Safe no-op in non-DOM Vitest environment
    const demos = buildDemoProfiles();
    expect(() => saveCachedProfile({ ...demos.indie_builder, source: 'live-fxtwitter' })).not.toThrow();
    expect(loadCachedProfile('sample_creator')).toBeNull();
  });

  it('parses real api.vxtwitter.com user profile payload and Page JSON extracted posts', () => {
    const realVxProfile = {
      created_at: 'Wed Jul 16 06:59:51 +0000 2025',
      description: 'Open-source builder & researcher',
      followers_count: 93,
      following_count: 265,
      id: 1000000000000000099,
      location: 'San Francisco',
      name: 'Sample Creator',
      profile_image_url: 'https://pbs.twimg.com/profile_images/sample/avatar_normal.jpg',
      protected: false,
      screen_name: 'sample_creator',
      tweet_count: 74,
    };

    const profile = parseUserObject(realVxProfile, 'sample_creator', [], 'live-fxtwitter');
    expect(profile).not.toBeNull();
    expect(profile?.followers).toBe(93);
    expect(profile?.following).toBe(265);
    expect(profile?.totalPosts).toBe(74);
    expect(profile?.avatarUrl).toContain('pbs.twimg.com');

    const extracted = JSON.stringify({
      handle: 'sample_creator',
      posts: [
        {
          id: '1000000000000000001',
          url: 'https://x.com/sample_creator/status/1000000000000000001',
          text: 'Sample benchmark write-up https://example.com/paper #AI #Research',
          createdAt: '2026-12-18T08:08:56.000Z',
          views: 862,
          likes: 13,
          replies: 1,
          reposts: 0,
          bookmarks: 9,
          hasMedia: true,
          hasVideo: false,
          externalUrls: ['https://example.com/paper'],
          hashtags: ['AI', 'Research'],
        },
      ],
    });

    const parsed = parseExtractedTweetsJson(extracted);
    expect(parsed.ok).toBe(true);
    expect(parsed.handle).toBe('sample_creator');
    expect(parsed.posts?.length).toBe(1);
    expect(parsed.posts?.[0].views).toBe(862);
    expect(parsed.posts?.[0].bookmarks).toBe(9);
    expect(parsed.posts?.[0].mediaType).toBe('photo');
    expect(parsed.posts?.[0].hasExternalLink).toBe(true);
    expect(parsed.posts?.[0].hashtagCount).toBe(2);
  });

  it('round-trips UTF-8 bookmarklet #import hash payloads cleanly', () => {
    const encoded = encodeImportPayload({
      handle: 'sample_creator',
      posts: [
        {
          id: '1000000000000000002',
          url: 'https://x.com/sample_creator/status/1000000000000000002',
          text: '中文多行测试内容\n第二行',
          createdAt: '2026-12-19T07:45:24.000Z',
          views: 9,
          likes: 0,
          replies: 0,
          reposts: 0,
          bookmarks: 0,
          hasMedia: true,
          hasVideo: false,
          externalUrls: [],
          hashtags: [],
        },
      ],
    });

    const decoded = decodeImportHash(`#import=${encoded}`);
    expect(decoded.ok).toBe(true);
    expect(decoded.handle).toBe('sample_creator');
    expect(decoded.posts?.[0].text).toBe('中文多行测试内容\n第二行');
    expect(decoded.posts?.[0].mediaType).toBe('photo');

    const href = buildBookmarkletHref('https://xpulse.example.com/');
    expect(href.startsWith('javascript:')).toBe(true);
    expect(decodeURIComponent(href)).toContain('https://xpulse.example.com/');
  });
});
