import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CAMPUSES,
  DEFAULT_COMPETITORS,
  DEFAULT_TREND_SOURCES,
  DEFAULT_ALERT_RULES,
  EXCLUDED_HANDLES,
  MARKETS,
  normalizeHandle,
  isAllowedInstagramImageUrl
} from './src/config.js';
import {
  getApifyToken,
  kvGet,
  kvSet,
  fetchLatestCompletedDataset
} from './src/apify.js';
import { buildAnalyticsSnapshot } from './src/analytics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Enforce HTTPS in production behind reverse proxy (Render)
app.use((req, res, next) => {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const host = String(req.headers.host || '').toLowerCase();
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  if (IS_PROD && !isLocal && proto === 'http') {
    return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  }
  next();
});

// Strict Helmet security headers & Content Security Policy
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        ...(IS_PROD ? { upgradeInsecureRequests: [] } : {})
      }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    hsts: IS_PROD ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    referrerPolicy: { policy: 'no-referrer' }
  })
);

// Public dashboard is strictly read-only (GET / HEAD only)
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed. Dashboard is read-only.' });
  }
  next();
});

app.use(compression());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));

// Lightweight per-IP sliding-window rate limiter for API routes
const rateHits = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 300;

function rateLimitApi(req, res, next) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateHits.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateHits.set(ip, { start: now, count: 1 });
    return next();
  }
  entry.count += 1;
  if (entry.count > RATE_MAX_REQ) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  }
  if (rateHits.size > 2000) {
    for (const [k, v] of rateHits.entries()) {
      if (now - v.start > RATE_WINDOW_MS) rateHits.delete(k);
    }
  }
  next();
}

// In-memory state hydrated read-only from persistent store
let state = {
  ready: false,
  lastHydratedAt: 0,
  config: {
    campuses: DEFAULT_CAMPUSES,
    competitors: DEFAULT_COMPETITORS,
    trendSources: DEFAULT_TREND_SOURCES,
    alertRules: { ...DEFAULT_ALERT_RULES }
  },
  rawItems: [],
  runMeta: {},
  history: [],
  snapshot: null
};

// Bounded LRU-style cache for proxied Instagram CDN images
const imageCache = new Map();
const inflightImages = new Map();
const MAX_IMG_CACHE = 300;
const MAX_IMG_BYTES = 5 * 1024 * 1024;
const IMG_TTL_MS = 12 * 60 * 60 * 1000;

function recomputeSnapshot() {
  state.snapshot = buildAnalyticsSnapshot({
    rawItems: state.rawItems,
    config: state.config,
    history: state.history,
    runMeta: state.runMeta
  });
}

function appendDailyHistoryPoint() {
  if (!state.snapshot) return false;
  const followersByHandle = {};
  for (const c of state.snapshot.campuses) followersByHandle[c.handle] = c.followers;
  for (const c of state.snapshot.competitors) followersByHandle[c.handle] = c.followers;

  const at = state.runMeta?.finishedAt || new Date().toISOString();
  const point = {
    at,
    totalFollowers: state.snapshot.kpis.totalFollowers,
    avgEngagementRate: state.snapshot.kpis.avgEngagementRate,
    postsLast7d: state.snapshot.kpis.totalPostsLast7d,
    followersByHandle
  };

  const last = state.history[state.history.length - 1];
  if (last && Math.abs(Date.parse(at) - Date.parse(last.at)) < 6 * 60 * 60 * 1000) {
    state.history[state.history.length - 1] = point;
  } else {
    state.history.push(point);
    if (state.history.length > 60) {
      state.history = state.history.slice(-60);
    }
  }
  return true;
}

async function hydrateFromStore() {
  try {
    const [savedConfig, savedRaw, savedHistory] = await Promise.all([
      kvGet('config'),
      kvGet('raw_profiles'),
      kvGet('history')
    ]);

    if (savedConfig && Array.isArray(savedConfig.campuses) && savedConfig.campuses.length) {
      const cleanedCampuses = savedConfig.campuses.filter(
        (c) => !EXCLUDED_HANDLES.has(normalizeHandle(c.handle))
      );
      const cleanedCompetitors = (
        Array.isArray(savedConfig.competitors) ? savedConfig.competitors : DEFAULT_COMPETITORS
      ).map((comp) => ({
        ...comp,
        pairedCampuses: Array.isArray(comp.pairedCampuses)
          ? comp.pairedCampuses.filter((h) => !EXCLUDED_HANDLES.has(normalizeHandle(h)))
          : []
      }));
      state.config = {
        campuses: cleanedCampuses,
        competitors: cleanedCompetitors,
        trendSources:
          Array.isArray(savedConfig.trendSources) && savedConfig.trendSources.length
            ? savedConfig.trendSources
            : DEFAULT_TREND_SOURCES,
        alertRules: { ...DEFAULT_ALERT_RULES, ...(savedConfig.alertRules || {}) }
      };
    }

    if (Array.isArray(savedHistory)) {
      state.history = savedHistory;
    }

    if (savedRaw && Array.isArray(savedRaw.items) && savedRaw.items.length) {
      state.rawItems = savedRaw.items;
      state.runMeta = { finishedAt: savedRaw.runMeta?.finishedAt || null };
    }

    // Read-only check for a newer completed scheduled run (daily 8:00 AM CT) — $0 extra scrape cost
    if (getApifyToken()) {
      const latest = await fetchLatestCompletedDataset();
      const latestTs = latest?.finishedAt ? Date.parse(latest.finishedAt) : 0;
      const currentTs = state.runMeta?.finishedAt ? Date.parse(state.runMeta.finishedAt) : 0;
      if (latest && latest.items.length && (!state.rawItems.length || latestTs > currentTs + 60_000)) {
        const merged = new Map();
        for (const item of state.rawItems) {
          const k = (item.username || '').toLowerCase();
          if (k) merged.set(k, item);
        }
        for (const item of latest.items) {
          const k = (item.username || '').toLowerCase();
          if (k && !item.error) merged.set(k, item);
        }
        state.rawItems = [...merged.values()];
        state.runMeta = { finishedAt: latest.finishedAt };
        recomputeSnapshot();
        appendDailyHistoryPoint();
        await Promise.all([
          kvSet('raw_profiles', {
            items: state.rawItems,
            runMeta: { finishedAt: latest.finishedAt }
          }),
          kvSet('history', state.history)
        ]);
      } else {
        recomputeSnapshot();
      }
    } else {
      recomputeSnapshot();
    }

    state.lastHydratedAt = Date.now();
    state.ready = true;
    console.log(
      `[startup] Hydrated Milan IG Pulse (read-only): ${state.rawItems.length} profiles, ${state.snapshot?.notifications?.length || 0} alerts.`
    );
  } catch (err) {
    console.error('[startup] Hydration error:', err.message);
    recomputeSnapshot();
    state.ready = true;
  }
}

// Read-only API endpoints (no sync, no CSV export, no billing/account leakage)
app.get('/api/health', rateLimitApi, (_req, res) => {
  res.json({
    ok: true,
    ready: state.ready,
    syncedAt: state.runMeta?.finishedAt || null
  });
});

app.get('/api/dashboard', rateLimitApi, async (_req, res) => {
  const STALE_MS = 15 * 60 * 1000;
  if (!state.ready || Date.now() - state.lastHydratedAt > STALE_MS) {
    await hydrateFromStore();
  }
  res.json({
    snapshot: state.snapshot,
    markets: MARKETS,
    history: state.history.map((h) => ({
      at: h.at,
      totalFollowers: h.totalFollowers,
      avgEngagementRate: h.avgEngagementRate,
      postsLast7d: h.postsLast7d
    }))
  });
});

async function fetchImageWithRetry(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const upstream = await fetch(url, {
        signal: controller.signal,
        redirect: 'error',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      });
      clearTimeout(timer);
      if (upstream.ok) {
        const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/')) {
          return { status: 415 };
        }
        const contentLen = Number(upstream.headers.get('content-length') || 0);
        if (contentLen > MAX_IMG_BYTES) {
          return { status: 413 };
        }
        const buffer = Buffer.from(await upstream.arrayBuffer());
        if (buffer.length > MAX_IMG_BYTES) {
          return { status: 413 };
        }
        return { buffer, contentType: contentType.split(';')[0], status: 200 };
      }
      if (attempt === 1) return { status: upstream.status };
    } catch {
      clearTimeout(timer);
      if (attempt === 1) return { status: 502 };
    }
  }
  return { status: 502 };
}

app.get('/api/img', rateLimitApi, async (req, res) => {
  const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!isAllowedInstagramImageUrl(url)) {
    return res.status(400).end();
  }

  const cached = imageCache.get(url);
  if (cached && Date.now() - cached.at < IMG_TTL_MS) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=43200');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(cached.buffer);
  }

  let promise = inflightImages.get(url);
  if (!promise) {
    promise = fetchImageWithRetry(url).finally(() => inflightImages.delete(url));
    inflightImages.set(url, promise);
  }

  const result = await promise;
  if (result.status !== 200 || !result.buffer) {
    return res.status(result.status || 502).end();
  }

  if (imageCache.size >= MAX_IMG_CACHE) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey) imageCache.delete(oldestKey);
  }
  imageCache.set(url, { buffer: result.buffer, contentType: result.contentType, at: Date.now() });

  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Cache-Control', 'public, max-age=43200');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(result.buffer);
});

// Explicitly block removed or unknown API routes
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Fallback to index.html for SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Milan IG Pulse listening on port ${PORT}`);
  hydrateFromStore();
});
