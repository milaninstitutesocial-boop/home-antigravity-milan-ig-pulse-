import {
  DEFAULT_ALERT_RULES,
  DEFAULT_TREND_SOURCES,
  sanitizeInstagramUrl,
  isAllowedInstagramImageUrl
} from './config.js';
import { buildReplicableTrends } from './trends.js';

const PROMO_PATTERNS = [
  { label: 'Enrollment Push', regex: /\b(now enrolling|enroll today|enroll now|next class|class start|start date|apply now|register now|admissions)\b/i },
  { label: 'Open House / Tour', regex: /\b(open house|book a tour|campus tour|schedule a tour|come visit|info session|career fair)\b/i },
  { label: 'Financial Aid / Scholarship', regex: /\b(scholarship|financial aid|fafsa|tuition|grant|funding)\b/i },
  { label: 'Student Salon Promo', regex: /\b(\d+%\s*off|discount|special offer|promo|limited time|book your appointment|student salon|client special|giveaway)\b/i }
];

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatTypeLabel(type) {
  if (type === 'Video') return 'Reel / Video';
  if (type === 'Sidecar') return 'Carousel';
  return 'Photo';
}

function safeNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function round(val, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((Number(val) || 0) * factor) / factor;
}

function extractHashtags(post) {
  if (Array.isArray(post.hashtags) && post.hashtags.length) {
    return post.hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase()).filter(Boolean);
  }
  const caption = post.caption || '';
  const matches = caption.match(/#([a-zA-Z0-9_]+)/g) || [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

function detectPromoSignals(caption) {
  if (!caption) return [];
  const hits = [];
  for (const p of PROMO_PATTERNS) {
    if (p.regex.test(caption)) {
      hits.push(p.label);
    }
  }
  return hits;
}

export function normalizeRawProfile(raw, meta, role, nowMs = Date.now()) {
  const handle = (raw?.username || meta.handle || '').toLowerCase();
  const notFound = !raw || Boolean(raw.error);
  const followers = notFound ? 0 : Math.max(0, safeNum(raw.followersCount));
  const following = notFound ? 0 : Math.max(0, safeNum(raw.followsCount));
  const totalPosts = notFound ? 0 : Math.max(0, safeNum(raw.postsCount));

  const rawPosts = Array.isArray(raw?.latestPosts) ? raw.latestPosts : [];

  const posts = rawPosts
    .map((p) => {
      const likesHidden = safeNum(p.likesCount) < 0;
      const likes = likesHidden ? 0 : Math.max(0, safeNum(p.likesCount));
      const comments = Math.max(0, safeNum(p.commentsCount));
      const views = Math.max(0, safeNum(p.videoViewCount || p.videoPlayCount));
      const interactions = likes + comments;
      const ts = p.timestamp ? Date.parse(p.timestamp) : null;
      const ageDays = ts ? Math.max(0, (nowMs - ts) / 86_400_000) : null;
      const caption = (p.caption || '').trim();
      const hashtags = extractHashtags(p);
      const promoSignals = detectPromoSignals(caption);
      const rawType = p.type || 'Image';

      const rawDisplayUrl = p.displayUrl || (Array.isArray(p.images) ? p.images[0] : '') || '';
      const safeDisplayUrl = isAllowedInstagramImageUrl(rawDisplayUrl) ? rawDisplayUrl : '';
      const safePostUrl = sanitizeInstagramUrl(
        p.url || (p.shortCode ? `https://www.instagram.com/p/${p.shortCode}/` : ''),
        handle
      );

      return {
        id: String(p.id || p.shortCode || `${handle}-${ts || Math.random()}`),
        shortCode: p.shortCode || '',
        url: safePostUrl,
        handle,
        accountName: meta.name || raw?.fullName || handle,
        role,
        market: meta.market || '',
        state: meta.state || '',
        type: rawType,
        format: formatTypeLabel(rawType),
        caption,
        hashtags,
        promoSignals,
        likes,
        likesHidden,
        comments,
        views,
        interactions,
        engagementRate: followers > 0 && !likesHidden ? round((interactions / followers) * 100, 2) : null,
        displayUrl: safeDisplayUrl,
        timestamp: p.timestamp || null,
        ageDays: ageDays !== null ? round(ageDays, 1) : null,
        isPinned: Boolean(p.isPinned),
        videoDuration: p.videoDuration ? round(p.videoDuration, 1) : null
      };
    })
    .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));

  const visibleLikePosts = posts.filter((p) => !p.likesHidden);
  const avgLikes = visibleLikePosts.length
    ? round(visibleLikePosts.reduce((s, p) => s + p.likes, 0) / visibleLikePosts.length, 1)
    : 0;
  const avgComments = posts.length
    ? round(posts.reduce((s, p) => s + p.comments, 0) / posts.length, 1)
    : 0;
  const avgInteractions = visibleLikePosts.length
    ? round(visibleLikePosts.reduce((s, p) => s + p.interactions, 0) / visibleLikePosts.length, 1)
    : avgComments;

  const engagementRate =
    followers > 0 && visibleLikePosts.length > 0
      ? round((avgInteractions / followers) * 100, 2)
      : 0;

  const nonPinnedSorted = posts.filter((p) => !p.isPinned);
  const newestPost = nonPinnedSorted[0] || posts[0] || null;
  const daysSinceLastPost = newestPost?.ageDays ?? null;

  const postsLast7d = posts.filter((p) => p.ageDays !== null && p.ageDays <= 7).length;
  const postsLast14d = posts.filter((p) => p.ageDays !== null && p.ageDays <= 14).length;
  const postsLast30d = posts.filter((p) => p.ageDays !== null && p.ageDays <= 30).length;

  // Estimate posts/week from time span of recent non-pinned posts (or 30d count)
  let postsPerWeek = round(postsLast30d / 4.28, 1);
  if (nonPinnedSorted.length >= 2) {
    const firstTs = Date.parse(nonPinnedSorted[0].timestamp || 0);
    const lastTs = Date.parse(nonPinnedSorted[nonPinnedSorted.length - 1].timestamp || 0);
    const spanWeeks = Math.max(1, (firstTs - lastTs) / (7 * 86_400_000));
    if (postsLast30d === 0 && spanWeeks < 26) {
      postsPerWeek = round(nonPinnedSorted.length / spanWeeks, 1);
    }
  }

  const formatCounts = { Video: 0, Sidecar: 0, Image: 0 };
  for (const p of posts) {
    if (p.type === 'Video') formatCounts.Video += 1;
    else if (p.type === 'Sidecar') formatCounts.Sidecar += 1;
    else formatCounts.Image += 1;
  }
  const reelsSharePct = posts.length ? Math.round((formatCounts.Video / posts.length) * 100) : 0;

  // Annotate each post with multiplier vs this account's own average
  for (const p of posts) {
    p.vsAccountAvg =
      avgInteractions > 0 && !p.likesHidden
        ? round(p.interactions / avgInteractions, 2)
        : null;
  }

  const rawProfilePic = raw?.profilePicUrlHD || raw?.profilePicUrl || '';
  const safeProfilePic = isAllowedInstagramImageUrl(rawProfilePic) ? rawProfilePic : '';

  return {
    handle,
    name: meta.name || raw?.fullName || handle,
    fullName: raw?.fullName || meta.name || handle,
    role,
    city: meta.city || '',
    state: meta.state || '',
    market: meta.market || '',
    category: meta.category || role,
    pairedCampuses: meta.pairedCampuses || [],
    notes: meta.notes || '',
    url: sanitizeInstagramUrl(`https://www.instagram.com/${handle}/`, handle),
    profilePicUrl: safeProfilePic,
    biography: raw?.biography || '',
    verified: Boolean(raw?.verified),
    private: Boolean(raw?.private),
    notFound,
    error: raw?.error || null,
    followers,
    following,
    totalPosts,
    recentPostsCount: posts.length,
    postsLast7d,
    postsLast14d,
    postsLast30d,
    postsPerWeek,
    daysSinceLastPost,
    lastPostAt: newestPost?.timestamp || null,
    avgLikes,
    avgComments,
    avgInteractions,
    engagementRate,
    reelsSharePct,
    formatCounts,
    topPost: posts.slice().sort((a, b) => b.interactions - a.interactions)[0] || null,
    posts
  };
}

export function buildAnalyticsSnapshot({
  rawItems = [],
  config,
  history = [],
  runMeta = {}
}) {
  const nowMs = Date.now();
  const rules = { ...DEFAULT_ALERT_RULES, ...(config.alertRules || {}) };
  const rawByHandle = new Map();
  for (const item of rawItems) {
    const key = (item.username || '').toLowerCase();
    if (key) rawByHandle.set(key, item);
  }

  // Previous snapshot for follower deltas
  const prevSnapshot = history.length >= 2 ? history[history.length - 2] : history[0] || null;
  const prevFollowersMap = prevSnapshot?.followersByHandle || {};

  const campuses = (config.campuses || []).map((meta) => {
    const profile = normalizeRawProfile(rawByHandle.get(meta.handle.toLowerCase()), meta, 'campus', nowMs);
    const prevF = prevFollowersMap[profile.handle];
    profile.followerDelta = typeof prevF === 'number' ? profile.followers - prevF : null;
    return profile;
  });

  const competitors = (config.competitors || []).map((meta) => {
    const profile = normalizeRawProfile(rawByHandle.get(meta.handle.toLowerCase()), meta, 'competitor', nowMs);
    const prevF = prevFollowersMap[profile.handle];
    profile.followerDelta = typeof prevF === 'number' ? profile.followers - prevF : null;
    return profile;
  });

  const allCampusPosts = campuses
    .flatMap((c) => c.posts)
    .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));

  const allCompetitorPosts = competitors
    .flatMap((c) => c.posts)
    .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));

  // Assign health status to each Milan campus
  for (const c of campuses) {
    const hasBreakout = c.posts.some(
      (p) =>
        p.ageDays !== null &&
        p.ageDays <= 21 &&
        !p.likesHidden &&
        p.interactions >= rules.minBreakoutInteractions &&
        p.vsAccountAvg !== null &&
        p.vsAccountAvg >= rules.breakoutMultiplier
    );
    c.hasBreakout = hasBreakout;

    if (c.totalPosts === 0 || c.daysSinceLastPost === null || c.daysSinceLastPost >= rules.staleDaysUrgent) {
      c.healthStatus = 'urgent';
    } else if (c.daysSinceLastPost >= rules.staleDaysWarning) {
      c.healthStatus = 'warning';
    } else if (hasBreakout) {
      c.healthStatus = 'trending';
    } else {
      c.healthStatus = 'active';
    }
  }

  // Format performance across Milan network
  const formatStatsMap = {
    'Reel / Video': { format: 'Reel / Video', count: 0, totalInteractions: 0, visibleCount: 0, totalComments: 0 },
    Carousel: { format: 'Carousel', count: 0, totalInteractions: 0, visibleCount: 0, totalComments: 0 },
    Photo: { format: 'Photo', count: 0, totalInteractions: 0, visibleCount: 0, totalComments: 0 }
  };
  for (const p of allCampusPosts) {
    const bucket = formatStatsMap[p.format] || formatStatsMap.Photo;
    bucket.count += 1;
    bucket.totalComments += p.comments;
    if (!p.likesHidden) {
      bucket.visibleCount += 1;
      bucket.totalInteractions += p.interactions;
    }
  }
  const formatPerformance = Object.values(formatStatsMap).map((b) => ({
    format: b.format,
    count: b.count,
    sharePct: allCampusPosts.length ? Math.round((b.count / allCampusPosts.length) * 100) : 0,
    avgInteractions: b.visibleCount ? round(b.totalInteractions / b.visibleCount, 1) : 0,
    avgComments: b.count ? round(b.totalComments / b.count, 1) : 0
  }));

  // Hashtag performance across Milan network
  const hashtagMap = new Map();
  for (const p of allCampusPosts) {
    for (const tag of p.hashtags) {
      if (!hashtagMap.has(tag)) {
        hashtagMap.set(tag, { tag, count: 0, interactions: 0, visibleCount: 0, campuses: new Set() });
      }
      const entry = hashtagMap.get(tag);
      entry.count += 1;
      entry.campuses.add(p.handle);
      if (!p.likesHidden) {
        entry.interactions += p.interactions;
        entry.visibleCount += 1;
      }
    }
  }
  const topHashtags = [...hashtagMap.values()]
    .filter((h) => h.count >= 2)
    .map((h) => ({
      tag: `#${h.tag}`,
      count: h.count,
      campusCount: h.campuses.size,
      avgInteractions: h.visibleCount ? round(h.interactions / h.visibleCount, 1) : 0
    }))
    .sort((a, b) => b.avgInteractions - a.avgInteractions || b.count - a.count)
    .slice(0, 14);

  // Posting Day-of-Week performance (Milan posts)
  const dowBuckets = DAY_NAMES.map((day, idx) => ({
    day,
    dayIndex: idx,
    posts: 0,
    totalInteractions: 0,
    visibleCount: 0
  }));
  for (const p of allCampusPosts) {
    if (!p.timestamp) continue;
    const d = new Date(p.timestamp);
    const idx = d.getUTCDay();
    dowBuckets[idx].posts += 1;
    if (!p.likesHidden) {
      dowBuckets[idx].totalInteractions += p.interactions;
      dowBuckets[idx].visibleCount += 1;
    }
  }
  const postingDays = dowBuckets.map((b) => ({
    day: b.day,
    posts: b.posts,
    avgInteractions: b.visibleCount ? round(b.totalInteractions / b.visibleCount, 1) : 0
  }));

  // ==========================
  // NOTIFICATION ENGINE
  // ==========================
  const notifications = [];

  // 1. TREND: Breakout / Viral Milan Posts (recent 21 days), deduped by shortCode for collab posts
  const seenBreakoutCodes = new Set();
  const breakoutCampusPosts = allCampusPosts
    .filter(
      (p) =>
        p.ageDays !== null &&
        p.ageDays <= 21 &&
        !p.likesHidden &&
        p.interactions >= rules.minBreakoutInteractions &&
        p.vsAccountAvg !== null &&
        p.vsAccountAvg >= rules.breakoutMultiplier
    )
    .sort((a, b) => b.interactions - a.interactions || b.vsAccountAvg - a.vsAccountAvg)
    .filter((p) => {
      if (!p.shortCode) return true;
      if (seenBreakoutCodes.has(p.shortCode)) return false;
      seenBreakoutCodes.add(p.shortCode);
      return true;
    })
    .slice(0, 7);

  for (const p of breakoutCampusPosts) {
    notifications.push({
      id: `trend-breakout-${p.id}`,
      category: 'trend',
      type: 'breakout_post',
      severity: 'high',
      title: `${p.accountName} post spiking at ${p.vsAccountAvg}× campus average`,
      summary: `A ${p.format.toLowerCase()} posted ${p.ageDays <= 1 ? 'today' : `${Math.round(p.ageDays)}d ago`} earned ${p.likes.toLocaleString()} likes & ${p.comments} comments (${p.interactions.toLocaleString()} total interactions). Consider boosting or replicating across other campuses.`,
      handle: p.handle,
      accountName: p.accountName,
      market: p.market,
      state: p.state,
      postUrl: p.url,
      postThumbnail: p.displayUrl,
      timestamp: p.timestamp,
      metricBadge: `${p.vsAccountAvg}× avg · ${p.interactions.toLocaleString()} eng`
    });
  }

  // 2. TREND: Format Winner Insight
  const pluralizeFormat = (fmt) => {
    if (fmt === 'Reel / Video') return 'Reels / Videos';
    if (fmt === 'Carousel') return 'Carousels';
    return 'Photos';
  };
  const sortedFormats = formatPerformance.filter((f) => f.count >= 5).sort((a, b) => b.avgInteractions - a.avgInteractions);
  if (sortedFormats.length >= 2 && sortedFormats[1].avgInteractions > 0) {
    const winner = sortedFormats[0];
    const runnerUp = sortedFormats[sortedFormats.length - 1];
    const lift = round(winner.avgInteractions / runnerUp.avgInteractions, 1);
    if (lift >= 1.2) {
      notifications.push({
        id: `trend-format-${winner.format.toLowerCase().replace(/\W+/g, '')}`,
        category: 'trend',
        type: 'format_trend',
        severity: 'positive',
        title: `${pluralizeFormat(winner.format)} are outperforming ${pluralizeFormat(runnerUp.format)} by ${lift}×`,
        summary: `Across all ${campuses.length} Milan accounts, ${pluralizeFormat(winner.format)} average ${winner.avgInteractions} interactions vs ${runnerUp.avgInteractions} for ${pluralizeFormat(runnerUp.format)} (${winner.sharePct}% of recent feed mix).`,
        handle: 'milaninstitute',
        accountName: 'Milan Network',
        market: 'National',
        state: 'Brand',
        postUrl: null,
        timestamp: new Date(nowMs).toISOString(),
        metricBadge: `${lift}× format lift`
      });
    }
  }

  // 3. TREND: Top Engagement Rate Campus Spotlight (campuses with >= 30 followers)
  const rankedCampuses = campuses
    .filter((c) => c.category === 'campus' && c.followers >= 30 && c.engagementRate > 0)
    .sort((a, b) => b.engagementRate - a.engagementRate);

  if (rankedCampuses.length) {
    const leader = rankedCampuses[0];
    notifications.push({
      id: `trend-leader-${leader.handle}`,
      category: 'trend',
      type: 'campus_leader',
      severity: 'positive',
      title: `${leader.name} leads all campuses at ${leader.engagementRate}% engagement rate`,
      summary: `@${leader.handle} averages ${leader.avgInteractions} interactions per post across ${leader.followers.toLocaleString()} followers (${leader.postsLast30d} posts in the last 30 days).`,
      handle: leader.handle,
      accountName: leader.name,
      market: leader.market,
      state: leader.state,
      postUrl: leader.topPost?.url || leader.url,
      postThumbnail: leader.topPost?.displayUrl || '',
      timestamp: leader.lastPostAt || new Date(nowMs).toISOString(),
      metricBadge: `${leader.engagementRate}% ER`
    });
  }

  // 4. TREND: Stale / Inactive Campus Posting Alerts
  const zeroPostCampuses = campuses.filter((c) => c.totalPosts === 0);
  for (const c of zeroPostCampuses) {
    notifications.push({
      id: `trend-inactive-${c.handle}`,
      category: 'trend',
      type: 'inactive_account',
      severity: 'urgent',
      title: `${c.name} (@${c.handle}) has 0 published posts`,
      summary: `This campus profile currently has ${c.followers} followers and zero grid posts. Publishing an introductory Reel or campus tour carousel will activate the feed.`,
      handle: c.handle,
      accountName: c.name,
      market: c.market,
      state: c.state,
      postUrl: c.url,
      timestamp: new Date(nowMs).toISOString(),
      metricBadge: '0 posts'
    });
  }

  const urgentStale = campuses
    .filter((c) => c.totalPosts > 0 && c.daysSinceLastPost !== null && c.daysSinceLastPost >= rules.staleDaysUrgent)
    .sort((a, b) => b.daysSinceLastPost - a.daysSinceLastPost);

  for (const c of urgentStale.slice(0, 6)) {
    notifications.push({
      id: `trend-stale-${c.handle}`,
      category: 'trend',
      type: 'posting_gap',
      severity: 'urgent',
      title: `${c.name} hasn't posted in ${Math.round(c.daysSinceLastPost)} days`,
      summary: `Last grid post on @${c.handle} was ${Math.round(c.daysSinceLastPost)} days ago. Accounts dark for ${rules.staleDaysUrgent}+ days lose Instagram discovery reach in local feeds.`,
      handle: c.handle,
      accountName: c.name,
      market: c.market,
      state: c.state,
      postUrl: c.url,
      timestamp: c.lastPostAt || new Date(nowMs).toISOString(),
      metricBadge: `${Math.round(c.daysSinceLastPost)}d quiet`
    });
  }

  const warningStale = campuses
    .filter(
      (c) =>
        c.totalPosts > 0 &&
        c.daysSinceLastPost !== null &&
        c.daysSinceLastPost >= rules.staleDaysWarning &&
        c.daysSinceLastPost < rules.staleDaysUrgent
    )
    .sort((a, b) => b.daysSinceLastPost - a.daysSinceLastPost);

  if (warningStale.length) {
    notifications.push({
      id: 'trend-stale-warning-group',
      category: 'trend',
      type: 'posting_gap',
      severity: 'warning',
      title: `${warningStale.length} campus account${warningStale.length > 1 ? 's' : ''} due for a new post (${rules.staleDaysWarning}–${rules.staleDaysUrgent - 1}d)`,
      summary: `Needs a fresh post soon: ${warningStale.map((c) => `${c.name} (${Math.round(c.daysSinceLastPost)}d)`).join(', ')}.`,
      handle: warningStale[0].handle,
      accountName: warningStale.map((c) => c.name).join(', '),
      market: warningStale[0].market,
      state: warningStale[0].state,
      impactedHandles: warningStale.map((c) => c.handle),
      postUrl: warningStale[0].url,
      timestamp: new Date(nowMs).toISOString(),
      metricBadge: `${warningStale.length} campuses`
    });
  }

  // 5. TREND: Follower Growth Spikes (when history exists)
  const growthLeaders = campuses
    .filter((c) => typeof c.followerDelta === 'number' && c.followerDelta >= 5)
    .sort((a, b) => b.followerDelta - a.followerDelta)
    .slice(0, 3);
  for (const c of growthLeaders) {
    notifications.push({
      id: `trend-growth-${c.handle}`,
      category: 'trend',
      type: 'follower_growth',
      severity: 'positive',
      title: `${c.name} gained +${c.followerDelta} followers since previous sync`,
      summary: `@${c.handle} reached ${c.followers.toLocaleString()} total followers.`,
      handle: c.handle,
      accountName: c.name,
      market: c.market,
      state: c.state,
      impactedHandles: [c.handle],
      postUrl: c.url,
      timestamp: new Date(nowMs).toISOString(),
      metricBadge: `+${c.followerDelta} followers`
    });
  }

  // 6. LOCAL COMPETITION: Viral / High-Performing Competitor Posts
  const campusByHandle = new Map(campuses.map((c) => [c.handle, c]));

  const rivalViralPosts = allCompetitorPosts
    .filter(
      (p) =>
        p.ageDays !== null &&
        p.ageDays <= 21 &&
        !p.likesHidden &&
        p.interactions >= 20 &&
        p.vsAccountAvg !== null &&
        p.vsAccountAvg >= 1.6
    )
    .sort((a, b) => b.vsAccountAvg - a.vsAccountAvg || b.interactions - a.interactions)
    .slice(0, 8);

  for (const p of rivalViralPosts) {
    const comp = competitors.find((c) => c.handle === p.handle);
    const pairedHandles = (comp?.pairedCampuses || []).filter((h) => campusByHandle.has(h));
    const impactedNames = pairedHandles.map((h) => campusByHandle.get(h)?.name).filter(Boolean);

    notifications.push({
      id: `comp-viral-${p.id}`,
      category: 'competition',
      type: 'competitor_viral',
      severity: 'high',
      title: `Local Rival Spike: ${p.accountName} hit ${p.interactions} interactions (${p.vsAccountAvg}× avg)`,
      summary: `Posted ${p.ageDays <= 1 ? 'today' : `${Math.round(p.ageDays)}d ago`} (${p.format}) in ${p.market}${impactedNames.length ? ` — impacts Milan ${impactedNames.join(', ')}` : ''}. "${p.caption.slice(0, 115)}${p.caption.length > 115 ? '…' : ''}"`,
      handle: p.handle,
      accountName: p.accountName,
      market: p.market,
      state: p.state,
      impactedCampuses: impactedNames,
      impactedHandles: pairedHandles,
      postUrl: p.url,
      postThumbnail: p.displayUrl,
      timestamp: p.timestamp,
      metricBadge: `${p.vsAccountAvg}× rival avg`
    });
  }

  // 7. LOCAL COMPETITION: Enrollment / Promo Campaign Detection
  const rivalPromoPosts = allCompetitorPosts
    .filter(
      (p) =>
        p.ageDays !== null &&
        p.ageDays <= rules.competitorPromoWindowDays &&
        p.promoSignals.length > 0
    )
    .slice(0, 8);

  for (const p of rivalPromoPosts) {
    const comp = competitors.find((c) => c.handle === p.handle);
    const pairedHandles = (comp?.pairedCampuses || []).filter((h) => campusByHandle.has(h));
    const impactedNames = pairedHandles.map((h) => campusByHandle.get(h)?.name).filter(Boolean);

    notifications.push({
      id: `comp-promo-${p.id}`,
      category: 'competition',
      type: 'competitor_promo',
      severity: 'warning',
      title: `${p.promoSignals[0]} detected from ${p.accountName} (${p.market})`,
      summary: `Spotted ${p.ageDays <= 1 ? 'today' : `${Math.round(p.ageDays)}d ago`}${impactedNames.length ? ` near Milan ${impactedNames.join(', ')}` : ''}: "${p.caption.slice(0, 130)}${p.caption.length > 130 ? '…' : ''}"`,
      handle: p.handle,
      accountName: p.accountName,
      market: p.market,
      state: p.state,
      impactedCampuses: impactedNames,
      impactedHandles: pairedHandles,
      promoTags: p.promoSignals,
      postUrl: p.url,
      postThumbnail: p.displayUrl,
      timestamp: p.timestamp,
      metricBadge: p.promoSignals[0]
    });
  }

  // 8. LOCAL COMPETITION: Cadence Gap Alerts (Competitor out-posting paired Milan campuses)
  for (const comp of competitors) {
    if (comp.notFound || comp.postsLast30d < 3) continue;
    const paired = (comp.pairedCampuses || [])
      .map((h) => campusByHandle.get(h))
      .filter(Boolean);
    if (!paired.length) continue;

    const avgMilan30d = paired.reduce((s, c) => s + c.postsLast30d, 0) / paired.length;
    if (comp.postsLast30d >= Math.max(4, avgMilan30d * rules.competitorCadenceGapRatio)) {
      notifications.push({
        id: `comp-cadence-${comp.handle}`,
        category: 'competition',
        type: 'competitor_cadence',
        severity: 'warning',
        title: `${comp.name} is out-posting local Milan campuses (${comp.postsLast30d} vs ${round(avgMilan30d, 1)} posts/30d)`,
        summary: `In ${comp.market}, @${comp.handle} published ${comp.postsLast30d} posts in the last 30 days (${comp.reelsSharePct}% Reels) vs an average of ${round(avgMilan30d, 1)} across Milan ${paired.map((c) => c.name).join(', ')}.`,
        handle: comp.handle,
        accountName: comp.name,
        market: comp.market,
        state: comp.state,
        impactedCampuses: paired.map((c) => c.name),
        impactedHandles: paired.map((c) => c.handle),
        postUrl: comp.url,
        timestamp: comp.lastPostAt || new Date(nowMs).toISOString(),
        metricBadge: `${comp.postsLast30d} posts/30d`
      });
    }
  }

  // Sort notifications by severity priority, then recency
  const severityWeight = { urgent: 4, high: 3, warning: 2, positive: 1, info: 0 };
  notifications.sort((a, b) => {
    const sw = (severityWeight[b.severity] ?? 0) - (severityWeight[a.severity] ?? 0);
    if (sw !== 0) return sw;
    return (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0);
  });

  // Market-by-Market Head-to-Head Matchups
  const marketGroups = new Map();
  for (const comp of competitors) {
    if (!marketGroups.has(comp.market)) {
      marketGroups.set(comp.market, {
        market: comp.market,
        state: comp.state,
        milanCampuses: [],
        competitors: []
      });
    }
    const group = marketGroups.get(comp.market);
    group.competitors.push(comp);
    for (const h of comp.pairedCampuses || []) {
      const m = campusByHandle.get(h);
      if (m && !group.milanCampuses.some((x) => x.handle === m.handle)) {
        group.milanCampuses.push(m);
      }
    }
  }

  const marketMatchups = [...marketGroups.values()].map((g) => {
    const milanAvg30d = g.milanCampuses.length
      ? round(g.milanCampuses.reduce((s, c) => s + c.postsLast30d, 0) / g.milanCampuses.length, 1)
      : 0;
    const compAvg30d = g.competitors.length
      ? round(g.competitors.reduce((s, c) => s + c.postsLast30d, 0) / g.competitors.length, 1)
      : 0;
    const milanAvgEr = g.milanCampuses.length
      ? round(g.milanCampuses.reduce((s, c) => s + c.engagementRate, 0) / g.milanCampuses.length, 2)
      : 0;
    const compAvgEr = g.competitors.length
      ? round(g.competitors.reduce((s, c) => s + c.engagementRate, 0) / g.competitors.length, 2)
      : 0;
    const milanReelsPct = g.milanCampuses.length
      ? Math.round(g.milanCampuses.reduce((s, c) => s + c.reelsSharePct, 0) / g.milanCampuses.length)
      : 0;
    const compReelsPct = g.competitors.length
      ? Math.round(g.competitors.reduce((s, c) => s + c.reelsSharePct, 0) / g.competitors.length)
      : 0;

    return {
      market: g.market,
      state: g.state,
      milanAvg30d,
      compAvg30d,
      milanAvgEr,
      compAvgEr,
      milanReelsPct,
      compReelsPct,
      milanCampuses: g.milanCampuses.map((c) => ({
        handle: c.handle,
        name: c.name,
        followers: c.followers,
        postsLast30d: c.postsLast30d,
        engagementRate: c.engagementRate,
        avgInteractions: c.avgInteractions,
        reelsSharePct: c.reelsSharePct,
        daysSinceLastPost: c.daysSinceLastPost,
        profilePicUrl: c.profilePicUrl
      })),
      competitors: g.competitors.map((c) => ({
        handle: c.handle,
        name: c.name,
        followers: c.followers,
        postsLast30d: c.postsLast30d,
        engagementRate: c.engagementRate,
        avgInteractions: c.avgInteractions,
        reelsSharePct: c.reelsSharePct,
        daysSinceLastPost: c.daysSinceLastPost,
        profilePicUrl: c.profilePicUrl,
        notes: c.notes,
        topPost: c.topPost
      }))
    };
  });

  // Network KPIs
  const totalFollowers = campuses.reduce((s, c) => s + c.followers, 0);
  const campusOnlyFollowers = campuses
    .filter((c) => c.category === 'campus')
    .reduce((s, c) => s + c.followers, 0);
  const activeLast7d = campuses.filter((c) => c.postsLast7d > 0).length;
  const totalPostsLast7d = campuses.reduce((s, c) => s + c.postsLast7d, 0);
  const totalPostsLast30d = campuses.reduce((s, c) => s + c.postsLast30d, 0);
  const campusesWithEr = campuses.filter((c) => c.engagementRate > 0);
  const avgEngagementRate = campusesWithEr.length
    ? round(campusesWithEr.reduce((s, c) => s + c.engagementRate, 0) / campusesWithEr.length, 2)
    : 0;

  const trendAlertCount = notifications.filter((n) => n.category === 'trend').length;
  const competitionAlertCount = notifications.filter((n) => n.category === 'competition').length;

  const replicableTrends = buildReplicableTrends({
    rawItems,
    trendSources: Array.isArray(config.trendSources) && config.trendSources.length
      ? config.trendSources
      : DEFAULT_TREND_SOURCES,
    nowMs
  });

  return {
    generatedAt: new Date(nowMs).toISOString(),
    runMeta: {
      syncedAt: runMeta.finishedAt || new Date(nowMs).toISOString()
    },
    kpis: {
      totalAccounts: campuses.length,
      totalFollowers,
      campusOnlyFollowers,
      avgEngagementRate,
      activeLast7d,
      totalPostsLast7d,
      totalPostsLast30d,
      competitorCount: competitors.length,
      totalAlerts: notifications.length,
      trendAlertCount,
      competitionAlertCount,
      urgentCount: notifications.filter((n) => n.severity === 'urgent' || n.severity === 'high').length
    },
    campuses,
    competitors,
    recentCampusPosts: allCampusPosts.slice(0, 120),
    recentCompetitorPosts: allCompetitorPosts.slice(0, 60),
    notifications,
    marketMatchups,
    formatPerformance,
    topHashtags,
    postingDays,
    replicableTrends,
    alertRules: rules
  };
}
