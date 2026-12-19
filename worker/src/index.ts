/**
 * Optional Cloudflare Worker Proxy for XPulse (GitHub Pages Companion)
 *
 * Why?
 * GitHub Pages is purely static. By default, XPulse calls public CORS-enabled
 * api.fxtwitter.com endpoints directly from the user's browser.
 * If you want higher reliability, custom caching, or server-side CORS proxying
 * for your own instance, deploy this single-file Worker and paste its URL into
 * XPulse -> Settings -> Custom Proxy URL.
 */

export interface Env {
  ALLOWED_ORIGIN?: string;
}

const CORS_HEADERS = (origin: string) => ({
  'Access-Control-Allow-Origin': origin || '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
});

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const corsOrigin = env.ALLOWED_ORIGIN || '*';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS(corsOrigin) });
    }

    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'xpulse-proxy' }), {
        headers: CORS_HEADERS(corsOrigin),
      });
    }

    const match = url.pathname.match(/^\/api\/analyze\/([A-Za-z0-9_]{1,20})$/);
    if (!match) {
      return new Response(
        JSON.stringify({
          error: 'Invalid route. Use GET /api/analyze/:handle or GET /health',
        }),
        { status: 404, headers: CORS_HEADERS(corsOrigin) },
      );
    }

    const handle = match[1];
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'XPulse-OpenSource-Analyzer/1.0 (+https://github.com)',
    };

    try {
      const [profileRes, statusesRes] = await Promise.all([
        fetch(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}`, { headers }),
        fetch(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}/statuses`, { headers }),
      ]);

      const profileJson = profileRes.ok ? await profileRes.json() : null;
      const statusesJson = statusesRes.ok ? await statusesRes.json() : null;

      if (!profileJson) {
        // Fallback to VxTwitter public profile endpoint, then FxTwitter v1
        const vxRes = await fetch(`https://api.vxtwitter.com/${encodeURIComponent(handle)}`, { headers });
        const vxJson = vxRes.ok ? await vxRes.json() : null;
        if (vxJson) {
          return new Response(JSON.stringify({ profile: vxJson, statuses: statusesJson }), {
            headers: { ...CORS_HEADERS(corsOrigin), 'Cache-Control': 'public, max-age=300' },
          });
        }
        const v1Res = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(handle)}`, { headers });
        const v1Json = v1Res.ok ? await v1Res.json() : null;
        if (!v1Json) {
          return new Response(JSON.stringify({ error: 'Account not found or upstream unavailable' }), {
            status: 404,
            headers: CORS_HEADERS(corsOrigin),
          });
        }
        return new Response(JSON.stringify({ profile: v1Json, statuses: statusesJson }), {
          headers: { ...CORS_HEADERS(corsOrigin), 'Cache-Control': 'public, max-age=300' },
        });
      }

      return new Response(JSON.stringify({ profile: profileJson, statuses: statusesJson }), {
        headers: { ...CORS_HEADERS(corsOrigin), 'Cache-Control': 'public, max-age=300' },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'Upstream fetch failed', detail: String(err) }),
        { status: 502, headers: CORS_HEADERS(corsOrigin) },
      );
    }
  },
};
