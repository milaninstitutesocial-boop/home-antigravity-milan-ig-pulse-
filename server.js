import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CAMPUSES,
  DEFAULT_COMPETITORS,
  DEFAULT_TREND_SOURCES,
  DEFAULT_ALERT_RULES,
  EXCLUDED_HANDLES,
  MARKETS,
  normalizeHandle
} from './src/config.js';
import {
  getApifyToken,
  getApifyUsage,
  kvGet,
  kvSet,
  scrapeInstagramProfiles,
  fetchLatestCompletedDataset
} from './src/apify.js';
import { buildAnalyticsSnapshot } from './src/analytics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));

// In-memory state hydrated from Apify KV Store on startup
let state = {
  ready: false,
  syncInProgress: false,
  lastSyncError: null,
  config: {
    campuses: DEFAULT_CAMPUSES,
    competitors: DEFAULT_COMPETITORS,
    trendSources: DEFAULT_TREND_SOURCES,
    alertRules: { ...DEFAULT_ALERT_RULES }
  },
  rawItems: [],
  runMeta: {},
  history: [],
  snapshot: null,
  apifyUsage: null
};

// Simple LRU-style image cache for Instagram CDN thumbnails/avatars
const imageCache = new Map();
const MAX_IMG_CACHE = 300;
const IMG_TTL_MS = 12 * 60 * 60 * 1000;

function isAllowedImageUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.cdninstagram.com') ||
      host === 'cdninstagram.com' ||
      host.endsWith('.fbcdn.net')
    );
  } catch {
    return false;
  }
}

function recomputeSnapshot() {
  state.snapshot = buildAnalyticsSnapshot({
    rawItems: state.rawItems,
    config: state.config,
    history: state.history,
    runMeta: state.runMeta
  });
}

function appendHistoryPoint() {
  if (!state.snapshot) return;
  const followersByHandle = {};
  for (const c of state.snapshot.campuses) {
    followersByHandle[c.handle] = c.followers;
  }
  for (const c of state.snapshot.competitors) {
    followersByHandle[c.handle] = c.followers;
  }

  const point = {
    at: new Date().toISOString(),
    totalFollowers: state.snapshot.kpis.totalFollowers,
    avgEngagementRate: state.snapshot.kpis.avgEngagementRate,
    postsLast7d: state.snapshot.kpis.totalPostsLast7d,
    followersByHandle
  };

  // Avoid duplicate snapshots within 30 minutes
  const last = state.history[state.history.length - 1];
  if (last && Date.now() - Date.parse(last.at) < 30 * 60 * 1000) {
    state.history[state.history.length - 1] = point;
  } else {
    state.history.push(point);
    if (state.history.length > 45) {
      state.history = state.history.slice(-45);
    }
  }
}

async function hydrateOnStartup() {
  try {
    const [savedConfig, savedRaw, savedHistory, usage] = await Promise.all([
      kvGet('config'),
      kvGet('raw_profiles'),
      kvGet('history'),
      getApifyUsage()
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
      const hadExcluded = cleanedCampuses.length !== savedConfig.campuses.length;
      state.config = {
        campuses: cleanedCampuses,
        competitors: cleanedCompetitors,
        trendSources:
          Array.isArray(savedConfig.trendSources) && savedConfig.trendSources.length
            ? savedConfig.trendSources
            : DEFAULT_TREND_SOURCES,
        alertRules: { ...DEFAULT_ALERT_RULES, ...(savedConfig.alertRules || {}) }
      };
      if (hadExcluded) {
        await kvSet('config', state.config);
      }
    }

    if (Array.isArray(savedHistory)) {
      state.history = savedHistory;
    }

    if (savedRaw && Array.isArray(savedRaw.items) && savedRaw.items.length) {
      state.rawItems = savedRaw.items;
      state.runMeta = savedRaw.runMeta || {};
    } else if (getApifyToken()) {
      // Cold-start fallback: pull latest completed Apify dataset without incurring new run cost
      const latest = await fetchLatestCompletedDataset();
      if (latest && latest.items.length) {
        state.rawItems = latest.items;
        state.runMeta = {
          runId: latest.runId,
          datasetId: latest.datasetId,
          usageUsd: latest.usageUsd,
          finishedAt: latest.finishedAt
        };
        await kvSet('raw_profiles', {
          items: state.rawItems,
          runMeta: state.runMeta
        });
      }
    }

    state.apifyUsage = usage;
    recomputeSnapshot();
    if (state.rawItems.length && !state.history.length) {
      appendHistoryPoint();
      await kvSet('history', state.history);
    }
    state.ready = true;
    console.log(
      `[startup] Hydrated Milan IG Pulse: ${state.rawItems.length} raw profiles, ${state.snapshot?.notifications?.length || 0} notifications.`
    );
  } catch (err) {
    console.error('[startup] Hydration error:', err);
    recomputeSnapshot();
    state.ready = true;
  }
}

// Routes
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    ready: state.ready,
    apifyConfigured: Boolean(getApifyToken()),
    syncInProgress: state.syncInProgress,
    profilesLoaded: state.rawItems.length,
    syncedAt: state.runMeta?.finishedAt || null
  });
});

app.get('/api/dashboard', async (_req, res) => {
  if (!state.ready) {
    await hydrateOnStartup();
  }
  res.json({
    snapshot: state.snapshot,
    config: state.config,
    markets: MARKETS,
    history: state.history.map((h) => ({
      at: h.at,
      totalFollowers: h.totalFollowers,
      avgEngagementRate: h.avgEngagementRate,
      postsLast7d: h.postsLast7d
    })),
    syncInProgress: state.syncInProgress,
    lastSyncError: state.lastSyncError,
    apifyUsage: state.apifyUsage,
    apifyConfigured: Boolean(getApifyToken())
  });
});

app.post('/api/sync', async (req, res) => {
  if (!getApifyToken()) {
    return res.status(400).json({ error: 'Apify API token is not configured on the server.' });
  }
  if (state.syncInProgress) {
    return res.status(409).json({ error: 'A live Apify sync is already running. Please wait a moment.' });
  }

  const requestedHandles = Array.isArray(req.body?.handles)
    ? req.body.handles.map(normalizeHandle).filter(Boolean)
    : null;

  const scope = String(req.body?.scope || 'all').toLowerCase();
  const trendHandles = (state.config.trendSources || DEFAULT_TREND_SOURCES).map((t) => t.handle);
  const allHandles = [
    ...state.config.campuses.map((c) => c.handle),
    ...state.config.competitors.map((c) => c.handle),
    ...trendHandles
  ];
  const targetHandles =
    requestedHandles && requestedHandles.length
      ? requestedHandles
      : scope === 'trends'
        ? trendHandles
        : allHandles;

  state.syncInProgress = true;
  state.lastSyncError = null;

  try {
    const result = await scrapeInstagramProfiles(targetHandles);

    // Merge new raw items with existing ones (so single-competitor or trends-only syncs preserve campus data)
    const mergedMap = new Map();
    for (const item of state.rawItems) {
      const k = (item.username || '').toLowerCase();
      if (k) mergedMap.set(k, item);
    }
    for (const item of result.items) {
      const k = (item.username || '').toLowerCase();
      if (k) mergedMap.set(k, item);
    }

    state.rawItems = [...mergedMap.values()];
    state.runMeta = {
      runId: result.runId,
      datasetId: result.datasetId,
      usageUsd: result.usageUsd,
      finishedAt: result.finishedAt || new Date().toISOString()
    };

    recomputeSnapshot();
    if (scope !== 'trends') {
      appendHistoryPoint();
    }
    state.apifyUsage = await getApifyUsage();

    await Promise.all([
      kvSet('raw_profiles', { items: state.rawItems, runMeta: state.runMeta }),
      kvSet('history', state.history),
      kvSet('config', state.config)
    ]);

    res.json({
      ok: true,
      scope,
      scrapedCount: result.items.length,
      usageUsd: result.usageUsd,
      snapshot: state.snapshot,
      apifyUsage: state.apifyUsage
    });
  } catch (err) {
    state.lastSyncError = err.message;
    console.error('[sync] Error:', err);
    res.status(500).json({ error: err.message });
  } finally {
    state.syncInProgress = false;
  }
});

app.post('/api/trend-sources', async (req, res) => {
  try {
    const handle = normalizeHandle(req.body?.handle);
    if (!handle) {
      return res.status(400).json({ error: 'Please provide a valid Instagram handle or profile URL.' });
    }
    const sources = state.config.trendSources || DEFAULT_TREND_SOURCES;
    if (sources.some((s) => s.handle === handle)) {
      return res.status(409).json({ error: `@${handle} is already in your trend sources.` });
    }
    const validCategories = new Set(['cosmetology', 'esthetician', 'barbering', 'pop_culture']);
    const category = validCategories.has(req.body?.category) ? req.body.category : 'cosmetology';
    const name = String(req.body?.name || `@${handle}`).trim().slice(0, 80);
    const focus = String(req.body?.focus || '').trim().slice(0, 140);

    const source = { handle, name, category, focus };
    state.config.trendSources = [...sources, source];
    await kvSet('config', state.config);

    let scraped = false;
    let warning = null;
    if (req.body?.syncNow !== false && getApifyToken() && !state.syncInProgress) {
      state.syncInProgress = true;
      try {
        const result = await scrapeInstagramProfiles([handle]);
        const validItem = result.items.find((i) => !i.error && i.username);
        if (validItem) {
          const merged = new Map(state.rawItems.map((i) => [(i.username || '').toLowerCase(), i]));
          merged.set(validItem.username.toLowerCase(), validItem);
          state.rawItems = [...merged.values()];
          await kvSet('raw_profiles', { items: state.rawItems, runMeta: state.runMeta });
          scraped = true;
        } else {
          warning = `Added @${handle}, but Instagram returned no public posts (check spelling or privacy).`;
        }
        state.apifyUsage = await getApifyUsage();
      } catch (err) {
        warning = `Added @${handle}, but live fetch failed: ${err.message}`;
      } finally {
        state.syncInProgress = false;
      }
    }

    recomputeSnapshot();
    res.status(201).json({
      ok: true,
      source,
      scraped,
      warning,
      snapshot: state.snapshot,
      config: state.config,
      apifyUsage: state.apifyUsage
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/trend-sources/:handle', async (req, res) => {
  const handle = normalizeHandle(req.params.handle);
  const sources = state.config.trendSources || DEFAULT_TREND_SOURCES;
  const next = sources.filter((s) => s.handle !== handle);
  if (next.length === sources.length) {
    return res.status(404).json({ error: `Trend source @${handle} not found.` });
  }
  state.config.trendSources = next;
  await kvSet('config', state.config);
  recomputeSnapshot();
  res.json({ ok: true, snapshot: state.snapshot, config: state.config });
});

app.post('/api/competitors', async (req, res) => {
  try {
    const handle = normalizeHandle(req.body?.handle);
    if (!handle) {
      return res.status(400).json({ error: 'Please provide a valid Instagram handle or profile URL.' });
    }
    if (state.config.competitors.some((c) => c.handle === handle)) {
      return res.status(409).json({ error: `@${handle} is already in your local competition watchlist.` });
    }
    if (state.config.campuses.some((c) => c.handle === handle)) {
      return res.status(400).json({ error: `@${handle} is already tracked as a Milan Institute campus.` });
    }

    const name = String(req.body?.name || `@${handle}`).trim().slice(0, 80);
    const market = String(req.body?.market || 'Central Valley, CA').trim();
    const stateCode = String(req.body?.state || '').trim() || (market.includes('TX') ? 'TX' : market.includes('CA') ? 'CA' : market.includes('NV') ? 'NV' : 'Local');
    const pairedCampuses = Array.isArray(req.body?.pairedCampuses)
      ? req.body.pairedCampuses.map(normalizeHandle).filter(Boolean)
      : state.config.campuses.filter((c) => c.market === market).map((c) => c.handle);
    const notes = String(req.body?.notes || '').trim().slice(0, 160);

    const competitor = { handle, name, market, state: stateCode, pairedCampuses, notes };
    state.config.competitors.push(competitor);
    await kvSet('config', state.config);

    // Optionally scrape just this new competitor (~$0.0026) so it populates immediately
    let scraped = false;
    let scrapeWarning = null;
    if (req.body?.syncNow !== false && getApifyToken() && !state.syncInProgress) {
      state.syncInProgress = true;
      try {
        const result = await scrapeInstagramProfiles([handle]);
        const validItem = result.items.find((i) => !i.error && i.username);
        if (validItem) {
          const merged = new Map(state.rawItems.map((i) => [(i.username || '').toLowerCase(), i]));
          merged.set(validItem.username.toLowerCase(), validItem);
          state.rawItems = [...merged.values()];
          await kvSet('raw_profiles', { items: state.rawItems, runMeta: state.runMeta });
          scraped = true;
        } else {
          scrapeWarning = `Added @${handle}, but Instagram returned no public profile (check handle spelling or privacy).`;
        }
        state.apifyUsage = await getApifyUsage();
      } catch (err) {
        scrapeWarning = `Added @${handle}, but live fetch failed: ${err.message}`;
      } finally {
        state.syncInProgress = false;
      }
    }

    recomputeSnapshot();
    res.status(201).json({
      ok: true,
      competitor,
      scraped,
      warning: scrapeWarning,
      snapshot: state.snapshot,
      config: state.config,
      apifyUsage: state.apifyUsage
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/competitors/:handle', async (req, res) => {
  const handle = normalizeHandle(req.params.handle);
  const before = state.config.competitors.length;
  state.config.competitors = state.config.competitors.filter((c) => c.handle !== handle);
  if (state.config.competitors.length === before) {
    return res.status(404).json({ error: `Competitor @${handle} not found.` });
  }
  await kvSet('config', state.config);
  recomputeSnapshot();
  res.json({
    ok: true,
    snapshot: state.snapshot,
    config: state.config
  });
});

app.put('/api/rules', async (req, res) => {
  const body = req.body || {};
  const next = {
    breakoutMultiplier: Math.min(10, Math.max(1.2, Number(body.breakoutMultiplier) || DEFAULT_ALERT_RULES.breakoutMultiplier)),
    minBreakoutInteractions: Math.min(500, Math.max(3, Number(body.minBreakoutInteractions) || DEFAULT_ALERT_RULES.minBreakoutInteractions)),
    staleDaysWarning: Math.min(30, Math.max(2, Number(body.staleDaysWarning) || DEFAULT_ALERT_RULES.staleDaysWarning)),
    staleDaysUrgent: Math.min(60, Math.max(5, Number(body.staleDaysUrgent) || DEFAULT_ALERT_RULES.staleDaysUrgent)),
    competitorPromoWindowDays: Math.min(45, Math.max(3, Number(body.competitorPromoWindowDays) || DEFAULT_ALERT_RULES.competitorPromoWindowDays)),
    competitorCadenceGapRatio: Math.min(5, Math.max(1.1, Number(body.competitorCadenceGapRatio) || DEFAULT_ALERT_RULES.competitorCadenceGapRatio))
  };
  if (next.staleDaysUrgent <= next.staleDaysWarning) {
    next.staleDaysUrgent = next.staleDaysWarning + 3;
  }
  state.config.alertRules = next;
  await kvSet('config', state.config);
  recomputeSnapshot();
  res.json({
    ok: true,
    alertRules: next,
    snapshot: state.snapshot
  });
});

app.get('/api/export.csv', (_req, res) => {
  const campuses = state.snapshot?.campuses || [];
  const header = [
    'Campus Name',
    'Instagram Handle',
    'State',
    'Market',
    'Followers',
    'Total Posts',
    'Posts (7d)',
    'Posts (30d)',
    'Posts/Week',
    'Avg Likes',
    'Avg Comments',
    'Avg Interactions',
    'Engagement Rate (%)',
    'Reels Share (%)',
    'Days Since Last Post',
    'Health Status',
    'Profile URL'
  ];

  const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = campuses.map((c) =>
    [
      c.name,
      `@${c.handle}`,
      c.state,
      c.market,
      c.followers,
      c.totalPosts,
      c.postsLast7d,
      c.postsLast30d,
      c.postsPerWeek,
      c.avgLikes,
      c.avgComments,
      c.avgInteractions,
      c.engagementRate,
      c.reelsSharePct,
      c.daysSinceLastPost ?? 'N/A',
      c.healthStatus,
      c.url
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csv = [header.map(escapeCsv).join(','), ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="milan-ig-pulse-report.csv"');
  res.send(csv);
});

const inflightImages = new Map();

async function fetchImageWithRetry(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const upstream = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      });
      clearTimeout(timer);
      if (upstream.ok) {
        const contentType = upstream.headers.get('content-type') || 'image/jpeg';
        const buffer = Buffer.from(await upstream.arrayBuffer());
        return { buffer, contentType, status: 200 };
      }
      if (attempt === 1) return { status: upstream.status };
    } catch {
      clearTimeout(timer);
      if (attempt === 1) return { status: 502 };
    }
  }
  return { status: 502 };
}

app.get('/api/img', async (req, res) => {
  const url = String(req.query.url || '');
  if (!isAllowedImageUrl(url)) {
    return res.status(400).end();
  }

  const cached = imageCache.get(url);
  if (cached && Date.now() - cached.at < IMG_TTL_MS) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=43200');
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
  res.send(result.buffer);
});

// Fallback to index.html for SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Milan IG Pulse listening on http://localhost:${PORT}`);
  hydrateOnStartup();
});
