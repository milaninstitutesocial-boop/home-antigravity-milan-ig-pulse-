const state = {
  data: null,
  activeTab: 'overview',
  regionFilter: 'ALL',
  campusFilter: 'ALL',
  alertFilter: 'all',
  leaderboardSort: 'er',
  dismissedAlerts: new Set(JSON.parse(localStorage.getItem('milan_dismissed_alerts') || '[]')),
  postSearch: '',
  postCampus: 'ALL',
  postFormat: 'ALL',
  postSort: 'interactions',
  campusSearch: '',
  campusHealth: 'ALL',
  trendCategory: 'all',
  trendsExpanded: false,
  trendSourcesOpen: false
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpsUrl(rawUrl, allowedHosts) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || !trimmed.toLowerCase().startsWith('https://')) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
    if (parsed.port && parsed.port !== '443') return '';
    const host = parsed.hostname.toLowerCase();
    if (Array.isArray(allowedHosts) && allowedHosts.length) {
      const ok = allowedHosts.some((rule) =>
        rule.startsWith('.') ? host.endsWith(rule) : host === rule
      );
      if (!ok) return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function safeInstagramUrl(url) {
  return safeHttpsUrl(url, ['instagram.com', 'www.instagram.com']);
}

function imgProxy(url) {
  const safe = safeHttpsUrl(url, ['cdninstagram.com', '.cdninstagram.com', '.fbcdn.net']);
  if (!safe) return '';
  return `/api/img?url=${encodeURIComponent(safe)}`;
}

function fmtNum(n) {
  const num = Number(n) || 0;
  if (num >= 100000) return `${(num / 1000).toFixed(0)}k`;
  if (num >= 10000) return `${(num / 1000).toFixed(1)}k`;
  return num.toLocaleString();
}

function fmtRelative(iso) {
  if (!iso) return 'No posts';
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs)) return '—';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 60) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function fmtDateShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtCentralDateTime(iso) {
  if (!iso) return 'Not yet synced';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

function initials(name) {
  return (name || '?')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'M';
}

function renderAvatar(account) {
  const src = imgProxy(account.profilePicUrl);
  if (src) {
    return `<img class="avatar" src="${esc(src)}" alt="${esc(account.name)}" loading="lazy" data-fallback-kind="avatar" data-fallback-label="${esc(initials(account.name))}" />`;
  }
  return `<div class="avatar-fallback">${esc(initials(account.name))}</div>`;
}

function showToast(msg, kind = 'success') {
  const el = document.getElementById('toast-banner');
  el.textContent = msg;
  el.className = `toast ${kind}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 5000);
}

function matchesRegion(item) {
  if (state.regionFilter === 'ALL') return true;
  if (!item) return true;
  if (item.state === state.regionFilter) return true;
  if (state.regionFilter === 'TX' && item.market?.includes('TX')) return true;
  if (state.regionFilter === 'CA' && item.market?.includes('CA')) return true;
  if (state.regionFilter === 'NV' && item.market?.includes('NV')) return true;
  if (state.regionFilter === 'NM' && (item.market?.includes('Las Cruces') || item.state === 'NM')) return true;
  if (item.state === 'Multi' && ['TX', 'CA', 'NV'].includes(state.regionFilter)) return true;
  return false;
}

function matchesGlobalFilter(item, kind = 'generic') {
  if (!item) return false;
  if (state.campusFilter !== 'ALL') {
    const target = state.campusFilter;
    if (kind === 'campus' || kind === 'post') {
      return item.handle === target;
    }
    if (kind === 'alert') {
      if (item.handle === target) return true;
      if (Array.isArray(item.impactedHandles) && item.impactedHandles.includes(target)) return true;
      return false;
    }
    if (kind === 'competitor') {
      return Array.isArray(item.pairedCampuses) && item.pairedCampuses.includes(target);
    }
    if (kind === 'matchup') {
      return Array.isArray(item.milanCampuses) && item.milanCampuses.some((c) => c.handle === target);
    }
    return item.handle === target;
  }
  return matchesRegion(item);
}

function getSelectedCampusObj() {
  if (state.campusFilter === 'ALL' || !state.data?.snapshot) return null;
  return state.data.snapshot.campuses.find((c) => c.handle === state.campusFilter) || null;
}

function saveDismissed() {
  localStorage.setItem('milan_dismissed_alerts', JSON.stringify([...state.dismissedAlerts]));
}

function statusPill(health) {
  if (health === 'trending') return `<span class="pill pill-positive">Trending</span>`;
  if (health === 'active') return `<span class="pill pill-neutral">Active</span>`;
  if (health === 'warning') return `<span class="pill pill-warning">Due Soon</span>`;
  return `<span class="pill pill-urgent">Needs Post</span>`;
}

function severityMeta(sev) {
  switch (sev) {
    case 'urgent': return { cls: 'sev-urgent', pill: 'pill-urgent', label: 'Urgent', icon: '!' };
    case 'high': return { cls: 'sev-high', pill: 'pill-trend', label: 'Spike', icon: '↑' };
    case 'warning': return { cls: 'sev-warning', pill: 'pill-warning', label: 'Watch', icon: '•' };
    case 'positive': return { cls: 'sev-positive', pill: 'pill-positive', label: 'Win', icon: '★' };
    default: return { cls: 'sev-info', pill: 'pill-comp', label: 'Signal', icon: 'i' };
  }
}

// CSP-safe delegated image error handler (zero inline onerror attributes!)
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    const kind = img.dataset.fallbackKind;
    if (!kind) return;

    if (kind === 'hide') {
      img.style.display = 'none';
      return;
    }

    const fallback = document.createElement('div');
    if (kind === 'avatar') {
      fallback.className = 'avatar-fallback';
      fallback.textContent = img.dataset.fallbackLabel || 'M';
    } else if (kind === 'post-card') {
      fallback.className = 'post-media-fallback';
      const handleEl = document.createElement('strong');
      handleEl.textContent = `@${img.dataset.fallbackHandle || 'milaninstitute'}`;
      const subEl = document.createElement('span');
      subEl.textContent = img.dataset.fallbackSub || 'Open on Instagram ↗';
      fallback.append(handleEl, subEl);
    } else if (kind === 'table-thumb') {
      fallback.className = 'cell-post-thumb-fallback';
      fallback.textContent = img.dataset.fallbackLabel || 'IMG';
    }
    img.replaceWith(fallback);
  },
  true
);

async function loadDashboard() {
  try {
    const res = await fetch('/api/dashboard');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    populateStaticSelects();
    renderAll();
  } catch (err) {
    showToast(`Could not load watchboard data: ${err.message}`, 'error');
  }
}

function populateStaticSelects() {
  const { snapshot } = state.data || {};
  if (!snapshot) return;

  // Populate global Location dropdown grouped cleanly by state
  const globalSelect = document.getElementById('campus-global-filter');
  if (globalSelect) {
    const prevGlobal = state.campusFilter;
    const stateOrder = [
      { code: 'Brand', label: 'Corporate / Brand' },
      { code: 'TX', label: 'Texas Campuses' },
      { code: 'CA', label: 'California Campuses' },
      { code: 'NV', label: 'Nevada Campuses' },
      { code: 'NM', label: 'New Mexico Campuses' }
    ];
    let html = `<option value="ALL">All Locations (${snapshot.campuses.length})</option>`;
    for (const grp of stateOrder) {
      const list = snapshot.campuses
        .filter((c) => c.state === grp.code)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) continue;
      html += `<optgroup label="${esc(grp.label)}">`;
      html += list
        .map((c) => `<option value="${esc(c.handle)}">${esc(c.name)}</option>`)
        .join('');
      html += `</optgroup>`;
    }
    globalSelect.innerHTML = html;
    if ([...globalSelect.options].some((o) => o.value === prevGlobal)) {
      globalSelect.value = prevGlobal;
    }
  }

  // Populate Post Explorer campus dropdown
  const campusSelect = document.getElementById('post-campus-filter');
  const prevVal = campusSelect.value;
  campusSelect.innerHTML =
    `<option value="ALL">All ${snapshot.campuses.length} Campuses</option>` +
    snapshot.campuses
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => `<option value="${esc(c.handle)}">${esc(c.name)} (@${esc(c.handle)})</option>`)
      .join('');
  if ([...campusSelect.options].some((o) => o.value === prevVal)) {
    campusSelect.value = prevVal;
  }
}

function renderAll() {
  if (!state.data?.snapshot) return;
  renderHeaderAndKpis();
  renderOverview();
  renderPostsTab();
  renderCompetitionTab();
  renderCampusesTab();
  renderSettingsTab();
}

function renderHeaderAndKpis() {
  const { snapshot } = state.data;
  const dot = document.getElementById('status-dot');
  const syncText = document.getElementById('last-synced-text');
  const syncMeta = document.getElementById('sync-meta');

  dot.className = 'status-dot';
  const syncedIso = snapshot.runMeta?.syncedAt;
  syncText.textContent = syncedIso
    ? `Last synced: ${fmtCentralDateTime(syncedIso)}`
    : 'Last synced: pending';
  if (syncMeta) {
    syncMeta.title = syncedIso
      ? `Synced ${fmtRelative(syncedIso)} · Auto-syncs daily at 8:00 AM Central Time`
      : 'Auto-syncs daily at 8:00 AM Central Time';
  }

  const globalSelect = document.getElementById('campus-global-filter');
  if (globalSelect) {
    globalSelect.value = state.campusFilter;
    globalSelect.classList.toggle('filtered', state.campusFilter !== 'ALL');
  }

  const selectedCampus = getSelectedCampusObj();
  const campuses = snapshot.campuses.filter((c) => matchesGlobalFilter(c, 'campus'));
  const notifications = snapshot.notifications.filter(
    (n) => !state.dismissedAlerts.has(n.id) && matchesGlobalFilter(n, 'alert')
  );

  const followers = campuses.reduce((s, c) => s + c.followers, 0);
  const erList = campuses.map((c) => c.engagementRate).filter((v) => v > 0).sort((a, b) => a - b);
  const mid = Math.floor(erList.length / 2);
  const medianEr = erList.length
    ? (erList.length % 2 === 1 ? erList[mid] : (erList[mid - 1] + erList[mid]) / 2).toFixed(2)
    : '0.00';
  const posts7d = campuses.reduce((s, c) => s + c.postsLast7d, 0);
  const posts30d = campuses.reduce((s, c) => s + c.postsLast30d, 0);
  const active7d = campuses.filter((c) => c.postsLast7d > 0).length;
  const trendAlerts = notifications.filter((n) => n.category === 'trend').length;
  const compAlerts = notifications.filter((n) => n.category === 'competition').length;

  document.getElementById('kpi-followers').textContent = followers.toLocaleString();
  document.getElementById('kpi-followers-sub').textContent = selectedCampus
    ? `@${selectedCampus.handle} · ${selectedCampus.market}`
    : state.regionFilter === 'ALL'
      ? `Across ${campuses.length} Milan accounts (${snapshot.kpis.campusOnlyFollowers.toLocaleString()} local campuses)`
      : `Across ${campuses.length} account${campuses.length === 1 ? '' : 's'} in ${state.regionFilter}`;

  document.getElementById('kpi-er').textContent = `${medianEr}%`;
  document.getElementById('kpi-er-sub').textContent = selectedCampus
    ? `${selectedCampus.avgInteractions} avg interactions / post`
    : `Median across ${erList.length} active accounts`;

  document.getElementById('kpi-posts').textContent = `${posts7d} / ${posts30d}`;
  document.getElementById('kpi-posts-sub').textContent = selectedCampus
    ? `Last post ${selectedCampus.daysSinceLastPost !== null ? `${Math.round(selectedCampus.daysSinceLastPost)}d ago` : 'N/A'} · ${selectedCampus.reelsSharePct}% Reels`
    : `${active7d} of ${campuses.length} posted in last 7 days`;

  document.getElementById('kpi-alerts').textContent = String(notifications.length);
  document.getElementById('kpi-alerts-sub').textContent = `${trendAlerts} trend · ${compAlerts} local competition`;

  document.getElementById('tab-count-alerts').textContent = String(notifications.length);
  document.getElementById('tab-count-comp').textContent = String(compAlerts);
}

function renderAlertCard(alert) {
  const sev = severityMeta(alert.severity);
  const catPill =
    alert.category === 'competition'
      ? `<span class="pill pill-comp">Local Competition</span>`
      : `<span class="pill pill-trend">Campus Trend</span>`;

  const thumbSrc = imgProxy(alert.postThumbnail);
  const mediaHtml = thumbSrc
    ? `<img class="alert-thumb" src="${esc(thumbSrc)}" alt="" loading="lazy" data-fallback-kind="hide" />`
    : `<div class="alert-icon-badge ${sev.cls}">${sev.icon}</div>`;

  const impactedHtml =
    Array.isArray(alert.impactedCampuses) && alert.impactedCampuses.length
      ? `<span>Impacts: <strong>${esc(alert.impactedCampuses.join(', '))}</strong></span>`
      : '';

  const safeHref = safeInstagramUrl(alert.postUrl);

  return `
    <article class="alert-item" data-alert-id="${esc(alert.id)}">
      ${mediaHtml}
      <div>
        <div class="alert-tags">
          ${catPill}
          <span class="pill ${sev.pill}">${sev.label}</span>
          ${alert.metricBadge ? `<span class="pill pill-neutral mono">${esc(alert.metricBadge)}</span>` : ''}
          ${alert.market ? `<span class="pill pill-neutral">${esc(alert.market)}</span>` : ''}
        </div>
        <h3 class="alert-title">${esc(alert.title)}</h3>
        <p class="alert-summary">${esc(alert.summary)}</p>
        <div class="alert-meta-row">
          <span>@${esc(alert.handle)}</span>
          <span>${fmtRelative(alert.timestamp)}</span>
          ${impactedHtml}
        </div>
      </div>
      <div class="alert-actions">
        ${safeHref ? `<a class="btn btn-secondary" href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">View IG ↗</a>` : ''}
        <button type="button" class="link-btn" data-dismiss-alert="${esc(alert.id)}">Dismiss</button>
      </div>
    </article>
  `;
}

function renderOverview() {
  const { snapshot } = state.data;

  let alerts = snapshot.notifications.filter(
    (n) => !state.dismissedAlerts.has(n.id) && matchesGlobalFilter(n, 'alert')
  );
  if (state.alertFilter === 'trend') alerts = alerts.filter((a) => a.category === 'trend');
  else if (state.alertFilter === 'competition') alerts = alerts.filter((a) => a.category === 'competition');
  else if (state.alertFilter === 'urgent') alerts = alerts.filter((a) => a.severity === 'urgent' || a.severity === 'high');

  const restoreBtn = document.getElementById('restore-dismissed-btn');
  restoreBtn.classList.toggle('hidden', state.dismissedAlerts.size === 0);

  const feedEl = document.getElementById('overview-alert-feed');
  feedEl.innerHTML = alerts.length
    ? alerts.map(renderAlertCard).join('')
    : `<div class="empty-state">No alerts match this location/filter right now.</div>`;

  const campuses = snapshot.campuses.filter((c) => matchesGlobalFilter(c, 'campus')).slice();
  if (state.leaderboardSort === 'er') {
    campuses.sort((a, b) => b.engagementRate - a.engagementRate || b.followers - a.followers);
  } else if (state.leaderboardSort === 'followers') {
    campuses.sort((a, b) => b.followers - a.followers);
  } else if (state.leaderboardSort === 'posts30d') {
    campuses.sort((a, b) => b.postsLast30d - a.postsLast30d || b.engagementRate - a.engagementRate);
  } else if (state.leaderboardSort === 'recency') {
    campuses.sort((a, b) => (b.daysSinceLastPost ?? 9999) - (a.daysSinceLastPost ?? 9999));
  }

  const lbEl = document.getElementById('campus-leaderboard');
  lbEl.innerHTML = campuses
    .map((c, idx) => {
      let mainVal = `${c.engagementRate}%`;
      let subVal = `${fmtNum(c.followers)} flw · ${c.postsLast30d}p/30d`;
      if (state.leaderboardSort === 'followers') {
        mainVal = fmtNum(c.followers);
        subVal = `${c.engagementRate}% ER · ${c.postsLast30d}p/30d`;
      } else if (state.leaderboardSort === 'posts30d') {
        mainVal = `${c.postsLast30d} posts`;
        subVal = `${c.engagementRate}% ER · ${c.daysSinceLastPost !== null ? `${Math.round(c.daysSinceLastPost)}d ago` : '0 posts'}`;
      } else if (state.leaderboardSort === 'recency') {
        mainVal = c.daysSinceLastPost !== null ? `${Math.round(c.daysSinceLastPost)}d quiet` : 'No posts';
        subVal = `${fmtNum(c.followers)} flw · ${c.postsLast30d}p/30d`;
      }
      return `
        <div class="lb-row" data-open-account="${esc(c.handle)}" data-account-role="campus">
          <div class="lb-rank">${idx + 1}</div>
          ${renderAvatar(c)}
          <div style="min-width:0">
            <div class="lb-name">${esc(c.name)}</div>
            <div class="lb-handle">@${esc(c.handle)} · ${esc(c.state)}</div>
          </div>
          <div class="lb-metric">
            <div class="lb-metric-main">${esc(mainVal)}</div>
            <div class="lb-metric-sub">${esc(subVal)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const selectedForTop = getSelectedCampusObj();
  const topPostsPool = selectedForTop ? selectedForTop.posts || [] : snapshot.recentCampusPosts;
  const topPosts = topPostsPool
    .filter((p) => matchesGlobalFilter(p, 'post') && !p.likesHidden)
    .slice()
    .sort((a, b) => b.interactions - a.interactions)
    .slice(0, 6);

  const topPostsEl = document.getElementById('overview-top-posts');
  topPostsEl.innerHTML = topPosts.length
    ? topPosts.map(renderPostCard).join('')
    : `<div class="empty-state">No recent posts with visible metrics for this selection.</div>`;
}

function renderPostCard(p) {
  const multTag =
    p.vsAccountAvg && p.vsAccountAvg >= 1.5
      ? `<span class="post-mult-tag">${p.vsAccountAvg}× avg</span>`
      : '';
  const safeHref = safeInstagramUrl(p.url) || '#';
  const imgSrc = imgProxy(p.displayUrl);
  const fallbackHtml = `<div class="post-media-fallback"><strong>@${esc(p.handle)}</strong><span>Open on Instagram ↗</span></div>`;
  return `
    <article class="post-card">
      <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="post-card-media">
        ${
          imgSrc
            ? `<img src="${esc(imgSrc)}" alt="" loading="lazy" data-fallback-kind="post-card" data-fallback-handle="${esc(p.handle)}" data-fallback-sub="Open on Instagram ↗" />`
            : fallbackHtml
        }
        <span class="post-format-tag">${esc(p.format)}</span>
        ${multTag}
      </a>
      <div class="post-card-body">
        <div class="post-card-author">
          <span>${esc(p.accountName)}</span>
          <span class="mono" style="color:var(--ink-muted);font-weight:500">${fmtRelative(p.timestamp)}</span>
        </div>
        <p class="post-card-caption">${esc(p.caption || '(No caption)')}</p>
        <div class="post-card-stats">
          <span>${p.likesHidden ? 'Likes hidden' : `${fmtNum(p.likes)} likes`} · ${fmtNum(p.comments)} cmts</span>
          <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">IG ↗</a>
        </div>
      </div>
    </article>
  `;
}

function computeFilteredPostInsights(posts, fallbackSnapshot) {
  if (state.campusFilter === 'ALL' && state.regionFilter === 'ALL') {
    return {
      formatPerformance: fallbackSnapshot.formatPerformance,
      postingDays: fallbackSnapshot.postingDays,
      topHashtags: fallbackSnapshot.topHashtags
    };
  }

  const fmtMap = {
    'Reel / Video': { format: 'Reel / Video', count: 0, total: 0, vis: 0 },
    Carousel: { format: 'Carousel', count: 0, total: 0, vis: 0 },
    Photo: { format: 'Photo', count: 0, total: 0, vis: 0 }
  };
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => ({
    day,
    posts: 0,
    total: 0,
    vis: 0
  }));
  const tagMap = new Map();

  for (const p of posts) {
    const fb = fmtMap[p.format] || fmtMap.Photo;
    fb.count += 1;
    if (!p.likesHidden) {
      fb.vis += 1;
      fb.total += p.interactions;
    }
    if (p.timestamp) {
      const idx = new Date(p.timestamp).getUTCDay();
      if (days[idx]) {
        days[idx].posts += 1;
        if (!p.likesHidden) {
          days[idx].vis += 1;
          days[idx].total += p.interactions;
        }
      }
    }
    for (const rawTag of p.hashtags || []) {
      const tag = String(rawTag).toLowerCase();
      if (!tagMap.has(tag)) tagMap.set(tag, { tag, count: 0, total: 0, vis: 0, campuses: new Set() });
      const entry = tagMap.get(tag);
      entry.count += 1;
      entry.campuses.add(p.handle);
      if (!p.likesHidden) {
        entry.vis += 1;
        entry.total += p.interactions;
      }
    }
  }

  const minTagCount = state.campusFilter !== 'ALL' ? 1 : 2;
  return {
    formatPerformance: Object.values(fmtMap).map((b) => ({
      format: b.format,
      count: b.count,
      sharePct: posts.length ? Math.round((b.count / posts.length) * 100) : 0,
      avgInteractions: b.vis ? Math.round((b.total / b.vis) * 10) / 10 : 0
    })),
    postingDays: days.map((d) => ({
      day: d.day,
      posts: d.posts,
      avgInteractions: d.vis ? Math.round((d.total / d.vis) * 10) / 10 : 0
    })),
    topHashtags: [...tagMap.values()]
      .filter((h) => h.count >= minTagCount)
      .map((h) => ({
        tag: `#${h.tag}`,
        count: h.count,
        campusCount: h.campuses.size,
        avgInteractions: h.vis ? Math.round((h.total / h.vis) * 10) / 10 : 0
      }))
      .sort((a, b) => b.avgInteractions - a.avgInteractions || b.count - a.count)
      .slice(0, 14)
  };
}

function renderPostsTab() {
  const { snapshot } = state.data;
  const selectedCampus = getSelectedCampusObj();
  const scopedPosts = selectedCampus
    ? selectedCampus.posts || []
    : snapshot.campuses
        .filter((c) => matchesGlobalFilter(c, 'campus'))
        .flatMap((c) => c.posts || [])
        .sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));
  const insights = computeFilteredPostInsights(scopedPosts, snapshot);

  const maxFmt = Math.max(1, ...insights.formatPerformance.map((f) => f.avgInteractions));
  document.getElementById('format-bars').innerHTML = insights.formatPerformance
    .map(
      (f) => `
      <div>
        <div class="bar-item-head">
          <span>${esc(f.format)} <span style="color:var(--ink-muted);font-weight:500">(${f.count} posts · ${f.sharePct}%)</span></span>
          <span class="mono">${f.avgInteractions} avg eng</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${f.count ? Math.max(4, Math.round((f.avgInteractions / maxFmt) * 100)) : 0}%"></div>
        </div>
      </div>
    `
    )
    .join('');

  const maxDow = Math.max(1, ...insights.postingDays.map((d) => d.avgInteractions));
  document.getElementById('dow-chart').innerHTML = insights.postingDays
    .map((d) => {
      const pct = Math.round((d.avgInteractions / maxDow) * 100);
      const isPeak = d.avgInteractions === maxDow && maxDow > 0;
      return `
        <div class="dow-col" title="${d.posts} posts · ${d.avgInteractions} avg interactions">
          <div class="dow-val">${d.avgInteractions}</div>
          <div class="dow-bar-wrap">
            <div class="dow-bar ${isPeak ? 'peak' : ''}" style="height:${d.posts ? Math.max(6, pct) : 4}%"></div>
          </div>
          <div class="dow-label">${esc(d.day)}</div>
        </div>
      `;
    })
    .join('');

  document.getElementById('hashtag-cloud').innerHTML = insights.topHashtags.length
    ? insights.topHashtags
        .map(
          (h) => `
        <div class="hashtag-pill" title="Used ${h.count} time${h.count === 1 ? '' : 's'}">
          ${esc(h.tag)} <span>${h.avgInteractions} avg</span>
        </div>
      `
        )
        .join('')
    : `<div class="empty-state">No recurring hashtags for this selection yet.</div>`;

  renderReplicableTrends();

  const q = state.postSearch.trim().toLowerCase();
  let posts = scopedPosts.filter((p) => {
    if (state.campusFilter === 'ALL' && state.postCampus !== 'ALL' && p.handle !== state.postCampus) return false;
    if (state.postFormat !== 'ALL' && p.format !== state.postFormat) return false;
    if (q) {
      const hay = `${p.caption} ${p.accountName} ${p.handle} ${p.hashtags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.postSort === 'interactions') {
    posts.sort((a, b) => b.interactions - a.interactions);
  } else if (state.postSort === 'multiplier') {
    posts.sort((a, b) => (b.vsAccountAvg || 0) - (a.vsAccountAvg || 0));
  } else if (state.postSort === 'comments') {
    posts.sort((a, b) => b.comments - a.comments);
  } else {
    posts.sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));
  }

  document.getElementById('post-explorer-count').textContent = `Showing ${posts.length} recent posts across Milan Institute accounts`;

  const tbody = document.getElementById('posts-table-body');
  tbody.innerHTML = posts.length
    ? posts
        .slice(0, 80)
        .map((p) => {
          const thumbSrc = imgProxy(p.displayUrl);
          const safeHref = safeInstagramUrl(p.url) || '#';
          const shortType = p.type === 'Video' ? 'REEL' : p.type === 'Sidecar' ? 'CAR' : 'IMG';
          return `
        <tr>
          <td>
            <div class="cell-post">
              ${
                thumbSrc
                  ? `<img class="cell-post-thumb" src="${esc(thumbSrc)}" alt="" loading="lazy" data-fallback-kind="table-thumb" data-fallback-label="${shortType}" />`
                  : `<div class="cell-post-thumb-fallback">${shortType}</div>`
              }
              <div class="cell-caption">${esc(p.caption || '(No caption)')}</div>
            </div>
          </td>
          <td>
            <button type="button" class="link-btn" style="padding:0;text-align:left" data-open-account="${esc(p.handle)}" data-account-role="campus">
              ${esc(p.accountName)}
            </button>
            <div style="font-size:11.5px;color:var(--ink-muted)">@${esc(p.handle)}</div>
          </td>
          <td><span class="pill pill-neutral">${esc(p.format)}</span></td>
          <td class="num">${p.likesHidden ? '<span style="color:var(--ink-muted)">Hidden</span>' : fmtNum(p.likes)}</td>
          <td class="num">${fmtNum(p.comments)}</td>
          <td class="num">${
            p.vsAccountAvg !== null
              ? `<span class="pill ${p.vsAccountAvg >= 2 ? 'pill-trend' : 'pill-neutral'} mono">${p.vsAccountAvg}×</span>`
              : '—'
          }</td>
          <td style="white-space:nowrap;color:var(--ink-secondary)">${fmtDateShort(p.timestamp)}</td>
          <td><a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">View ↗</a></td>
        </tr>
      `;
        })
        .join('')
    : `<tr><td colspan="8" class="empty-state">No posts match your filters.</td></tr>`;
}

function renderReplicableTrends() {
  const trends = state.data?.snapshot?.replicableTrends;
  const grid = document.getElementById('replicable-trends-grid');
  const sourcesDrawer = document.getElementById('trend-sources-drawer');
  const sourcesList = document.getElementById('trend-sources-list');
  const showMoreWrap = document.getElementById('trends-show-more-wrap');
  const showMoreBtn = document.getElementById('trends-show-more-btn');

  if (!grid || !trends) return;

  if (sourcesDrawer) {
    sourcesDrawer.classList.toggle('hidden', !state.trendSourcesOpen);
  }

  if (sourcesList) {
    sourcesList.innerHTML = (trends.sources || [])
      .map((s) => {
        const href = safeInstagramUrl(`https://www.instagram.com/${s.handle}/`);
        return `
        <a class="source-chip" href="${esc(href || '#')}" target="_blank" rel="noopener noreferrer" title="${esc(s.name)} (${esc(s.categoryLabel)}) · ${fmtNum(s.followers)} followers">
          <span class="cat-dot ${esc(s.category)}"></span>
          <span>@${esc(s.handle)}</span>
        </a>
      `;
      })
      .join('');
  }

  const counts = trends.countsByCategory || {};
  document.querySelectorAll('#trend-cat-filter .seg-btn').forEach((btn) => {
    const cat = btn.dataset.trendCat;
    const baseLabels = {
      all: 'All',
      cosmetology: 'Cosmetology',
      esthetician: 'Esthetician',
      barbering: 'Barbering',
      pop_culture: 'Pop Culture'
    };
    const c = counts[cat];
    btn.textContent = typeof c === 'number' ? `${baseLabels[cat]} (${c})` : baseLabels[cat];
    btn.classList.toggle('active', cat === state.trendCategory);
  });

  const filtered =
    state.trendCategory === 'all'
      ? trends.items || []
      : (trends.items || []).filter((t) => t.category === state.trendCategory);

  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No trends available for this category right now.</div>`;
    showMoreWrap?.classList.add('hidden');
    return;
  }

  const limit = state.trendCategory === 'all' && !state.trendsExpanded ? 6 : filtered.length;
  const visible = filtered.slice(0, limit);

  grid.innerHTML = visible
    .map((t) => {
      const liftLabel =
        t.vsAccountAvg && t.vsAccountAvg >= 1.2
          ? `${t.format} · ${t.vsAccountAvg}× avg`
          : t.format;
      const safeHref = safeInstagramUrl(t.url) || '#';
      const imgSrc = imgProxy(t.displayUrl);
      const fallbackHtml = `<div class="post-media-fallback"><strong>@${esc(t.sourceHandle)}</strong><span>Watch on Instagram ↗</span></div>`;
      return `
        <article class="trend-card" data-trend-id="${esc(t.id)}">
          <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="trend-card-media">
            ${
              imgSrc
                ? `<img src="${esc(imgSrc)}" alt="" loading="lazy" data-fallback-kind="post-card" data-fallback-handle="${esc(t.sourceHandle)}" data-fallback-sub="Watch on Instagram ↗" />`
                : fallbackHtml
            }
            <span class="trend-cat-badge ${esc(t.category)}">${esc(t.categoryLabel)}</span>
            <span class="trend-lift-badge">${esc(liftLabel)}</span>
          </a>
          <div class="trend-card-body">
            <div class="trend-source-row">
              <span class="trend-source-name">${esc(t.sourceName)} <span style="font-weight:500;color:var(--ink-muted)">@${esc(t.sourceHandle)}</span></span>
              <span class="trend-source-meta">${fmtRelative(t.timestamp)}</span>
            </div>
            <div class="trend-archetype-row">
              <span class="pill pill-trend">${esc(t.archetype)}</span>
              <span class="pill pill-neutral">${esc(t.effort)}</span>
            </div>
            <p class="trend-caption">${esc(t.caption || '(Visual trend post)')}</p>
            <div class="playbook-box">
              <div class="playbook-label">How Campuses Can Replicate</div>
              <p class="playbook-text">${esc(t.replicationPlaybook)}</p>
              ${t.starterHashtags?.length ? `<div class="playbook-tags">${esc(t.starterHashtags.join(' '))}</div>` : ''}
            </div>
            <div class="trend-card-foot">
              <span class="trend-stats-mini">${t.likesHidden ? 'Likes hidden' : `${fmtNum(t.likes)} likes`} · ${fmtNum(t.comments)} cmts</span>
              <div class="trend-foot-actions">
                <button type="button" class="btn btn-secondary btn-xs" data-copy-brief="${esc(t.id)}">Copy Brief</button>
                <a class="btn btn-secondary btn-xs" href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">IG ↗</a>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  if (showMoreWrap && showMoreBtn) {
    if (state.trendCategory === 'all' && filtered.length > 6) {
      showMoreWrap.classList.remove('hidden');
      showMoreBtn.textContent = state.trendsExpanded
        ? 'Show fewer trends'
        : `Show all ${filtered.length} replicable trends`;
    } else {
      showMoreWrap.classList.add('hidden');
    }
  }
}

function renderCompetitionTab() {
  const { snapshot } = state.data;

  const compAlerts = snapshot.notifications.filter(
    (n) => n.category === 'competition' && !state.dismissedAlerts.has(n.id) && matchesGlobalFilter(n, 'alert')
  );
  const compFeed = document.getElementById('competition-alert-feed');
  compFeed.innerHTML = compAlerts.length
    ? compAlerts.map(renderAlertCard).join('')
    : `<div class="empty-state">No local competition alerts for this selection right now.</div>`;

  const matchups = snapshot.marketMatchups.filter((m) => matchesGlobalFilter(m, 'matchup'));
  const grid = document.getElementById('market-matchups-grid');
  grid.innerHTML = matchups.length
    ? matchups
        .map(
          (m) => `
        <article class="matchup-card">
          <div class="matchup-head">
            <h3>${esc(m.market)}</h3>
            <span class="pill pill-neutral">${m.milanCampuses.length} Milan vs ${m.competitors.length} Rival${m.competitors.length === 1 ? '' : 's'}</span>
          </div>
          <div class="matchup-compare">
            <div>
              <div class="mc-col-label milan">Milan Campuses Avg</div>
              <div class="mc-stat-line">Posts (30d): <strong>${m.milanAvg30d}</strong></div>
              <div class="mc-stat-line">Engagement: <strong>${m.milanAvgEr}%</strong></div>
              <div class="mc-stat-line">Reels Mix: <strong>${m.milanReelsPct}%</strong></div>
            </div>
            <div>
              <div class="mc-col-label rival">Local Competitors Avg</div>
              <div class="mc-stat-line">Posts (30d): <strong>${m.compAvg30d}</strong></div>
              <div class="mc-stat-line">Engagement: <strong>${m.compAvgEr}%</strong></div>
              <div class="mc-stat-line">Reels Mix: <strong>${m.compReelsPct}%</strong></div>
            </div>
          </div>
          <div class="matchup-roster">
            <div style="font-size:11.5px;color:var(--ink-muted);font-weight:600">Milan Campuses:</div>
            <div class="roster-chip-row">
              ${m.milanCampuses
                .map(
                  (c) =>
                    `<button type="button" class="roster-pill" data-open-account="${esc(c.handle)}" data-account-role="campus">${esc(c.name)} (${c.postsLast30d}p)</button>`
                )
                .join('')}
            </div>
            <div style="font-size:11.5px;color:var(--ink-muted);font-weight:600;margin-top:4px">Tracked Rivals:</div>
            <div class="roster-chip-row">
              ${m.competitors
                .map(
                  (c) =>
                    `<button type="button" class="roster-pill" data-open-account="${esc(c.handle)}" data-account-role="competitor">@${esc(c.handle)} (${fmtNum(c.followers)} · ${c.postsLast30d}p)</button>`
                )
                .join('')}
            </div>
          </div>
        </article>
      `
        )
        .join('')
    : `<div class="empty-state">No tracked local market matchups for this location yet.</div>`;

  const comps = snapshot.competitors.filter((c) => matchesGlobalFilter(c, 'competitor'));
  const tbody = document.getElementById('competitors-table-body');
  tbody.innerHTML = comps.length
    ? comps
        .map(
          (c) => `
        <tr class="clickable" data-open-account="${esc(c.handle)}" data-account-role="competitor">
          <td>
            <div class="cell-account">
              ${renderAvatar(c)}
              <div>
                <div style="font-weight:700">${esc(c.name)}</div>
                <div style="font-size:12px;color:var(--ink-muted)">@${esc(c.handle)}</div>
              </div>
            </div>
          </td>
          <td>${esc(c.market)}</td>
          <td class="num">${c.notFound ? 'Not found' : fmtNum(c.followers)}</td>
          <td class="num">${c.postsLast30d}</td>
          <td class="num">${c.avgInteractions}</td>
          <td class="num">${c.engagementRate}%</td>
          <td class="num">${c.reelsSharePct}%</td>
          <td style="white-space:nowrap;color:var(--ink-secondary)">${fmtRelative(c.lastPostAt)}</td>
        </tr>
      `
        )
        .join('')
    : `<tr><td colspan="8" class="empty-state">No competitors paired with this location yet.</td></tr>`;
}

function renderCampusesTab() {
  const { snapshot } = state.data;
  const q = state.campusSearch.trim().toLowerCase();

  const campuses = snapshot.campuses.filter((c) => {
    if (!matchesGlobalFilter(c, 'campus')) return false;
    if (state.campusHealth !== 'ALL' && c.healthStatus !== state.campusHealth) return false;
    if (q) {
      const hay = `${c.name} ${c.handle} ${c.market} ${c.state}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const tbody = document.getElementById('campuses-table-body');
  tbody.innerHTML = campuses.length
    ? campuses
        .map(
          (c) => `
        <tr class="clickable" data-open-account="${esc(c.handle)}" data-account-role="campus">
          <td>
            <div class="cell-account">
              ${renderAvatar(c)}
              <div>
                <div style="font-weight:700">${esc(c.name)}</div>
                <div style="font-size:12px;color:var(--ink-muted)">@${esc(c.handle)}</div>
              </div>
            </div>
          </td>
          <td>${esc(c.market)}</td>
          <td>${statusPill(c.healthStatus)}</td>
          <td class="num">${c.followers.toLocaleString()}</td>
          <td class="num">${c.totalPosts.toLocaleString()}</td>
          <td class="num">${c.postsLast7d} / ${c.postsLast30d}</td>
          <td class="num">${c.avgLikes}</td>
          <td class="num">${c.avgComments}</td>
          <td class="num">${c.engagementRate}%</td>
          <td class="num">${c.reelsSharePct}%</td>
          <td style="white-space:nowrap;color:var(--ink-secondary)">${c.daysSinceLastPost !== null ? `${Math.round(c.daysSinceLastPost)}d ago` : 'Never'}</td>
        </tr>
      `
        )
        .join('')
    : `<tr><td colspan="11" class="empty-state">No campuses match this filter.</td></tr>`;
}

function renderSettingsTab() {
  const { snapshot, history } = state.data;
  const rules = snapshot.alertRules || {};
  const trendSourcesCount = snapshot.replicableTrends?.sources?.length || 0;

  document.getElementById('status-overview-panel').innerHTML = `
    <div class="usage-row">
      <span>Access Mode</span>
      <strong class="mono">Read-Only (HTTPS Protected)</strong>
    </div>
    <div class="usage-row">
      <span>Auto-Sync Schedule</span>
      <strong class="mono">Daily at 8:00 AM Central (CT)</strong>
    </div>
    <div class="usage-row">
      <span>Last Synced</span>
      <strong class="mono">${snapshot.runMeta?.syncedAt ? fmtCentralDateTime(snapshot.runMeta.syncedAt) : '—'}</strong>
    </div>
    <div class="usage-row">
      <span>Milan Institute Accounts</span>
      <strong class="mono">${snapshot.campuses.length} active</strong>
    </div>
    <div class="usage-row">
      <span>Local Competitor Accounts</span>
      <strong class="mono">${snapshot.competitors.length} tracked</strong>
    </div>
    <div class="usage-row">
      <span>Instagram Trend Sources</span>
      <strong class="mono">${trendSourcesCount} creators</strong>
    </div>
    <div class="usage-row">
      <span>Saved History Snapshots</span>
      <strong class="mono">${history?.length || 0}</strong>
    </div>
  `;

  document.getElementById('active-rules-panel').innerHTML = `
    <div class="usage-row">
      <span>Breakout Post Multiplier</span>
      <strong class="mono">${rules.breakoutMultiplier ?? 2.0}× campus avg</strong>
    </div>
    <div class="usage-row">
      <span>Min Interactions for Breakout</span>
      <strong class="mono">${rules.minBreakoutInteractions ?? 10} interactions</strong>
    </div>
    <div class="usage-row">
      <span>Quiet Campus Warning</span>
      <strong class="mono">${rules.staleDaysWarning ?? 7} days</strong>
    </div>
    <div class="usage-row">
      <span>Quiet Campus Urgent</span>
      <strong class="mono">${rules.staleDaysUrgent ?? 14} days</strong>
    </div>
    <div class="usage-row">
      <span>Competitor Promo Lookback</span>
      <strong class="mono">${rules.competitorPromoWindowDays ?? 14} days</strong>
    </div>
    <div class="usage-row">
      <span>Rival Out-Posting Alert Ratio</span>
      <strong class="mono">${rules.competitorCadenceGapRatio ?? 1.8}×</strong>
    </div>
  `;
}

function openAccountDrawer(handle, role) {
  const { snapshot } = state.data || {};
  if (!snapshot) return;
  const pool = role === 'competitor' ? snapshot.competitors : snapshot.campuses;
  const acct =
    pool.find((a) => a.handle === handle) ||
    snapshot.campuses.find((a) => a.handle === handle) ||
    snapshot.competitors.find((a) => a.handle === handle);
  if (!acct) return;

  const safeHref = safeInstagramUrl(acct.url) || '#';

  document.getElementById('drawer-header-content').innerHTML = `
    ${renderAvatar(acct)}
    <div>
      <h2 style="margin:0;font-size:17px">${esc(acct.name)}</h2>
      <div style="font-size:12.5px;color:var(--ink-muted)">
        <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">@${esc(acct.handle)} ↗</a>
        · ${esc(acct.market)}
      </div>
    </div>
  `;

  document.getElementById('drawer-body').innerHTML = `
    <div class="drawer-stats">
      <div class="drawer-stat-box">
        <div class="lbl">Followers</div>
        <div class="val">${fmtNum(acct.followers)}</div>
      </div>
      <div class="drawer-stat-box">
        <div class="lbl">Eng Rate</div>
        <div class="val">${acct.engagementRate}%</div>
      </div>
      <div class="drawer-stat-box">
        <div class="lbl">Posts (30d)</div>
        <div class="val">${acct.postsLast30d}</div>
      </div>
      <div class="drawer-stat-box">
        <div class="lbl">Reels Mix</div>
        <div class="val">${acct.reelsSharePct}%</div>
      </div>
    </div>
    ${acct.biography ? `<div class="drawer-bio">${esc(acct.biography)}</div>` : ''}
    ${acct.notes ? `<p style="font-size:12.5px;color:var(--ink-secondary);margin:0 0 14px"><strong>Watchlist note:</strong> ${esc(acct.notes)}</p>` : ''}
    <h3 style="margin:0 0 12px;font-size:14px">Recent Posts (${acct.posts.length})</h3>
    <div class="drawer-posts">
      ${
        acct.posts.length
          ? acct.posts.map(renderPostCard).join('')
          : `<div class="empty-state" style="grid-column:1/-1">No public grid posts available for this account yet.</div>`
      }
    </div>
  `;

  document.getElementById('drawer-backdrop').classList.remove('hidden');
  document.getElementById('account-drawer').classList.remove('hidden');
}

function closeDrawer() {
  document.getElementById('drawer-backdrop').classList.add('hidden');
  document.getElementById('account-drawer').classList.add('hidden');
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });
}

document.addEventListener('click', async (e) => {
  const tabBtn = e.target.closest('.tab-btn');
  if (tabBtn) {
    switchTab(tabBtn.dataset.tab);
    return;
  }

  const jumpBtn = e.target.closest('[data-jump-tab]');
  if (jumpBtn) {
    switchTab(jumpBtn.dataset.jumpTab);
    return;
  }

  const regionChip = e.target.closest('.region-filter .chip');
  if (regionChip) {
    state.regionFilter = regionChip.dataset.state;
    state.campusFilter = 'ALL';
    state.postCampus = 'ALL';
    const postSelect = document.getElementById('post-campus-filter');
    if (postSelect) postSelect.value = 'ALL';
    document.querySelectorAll('.region-filter .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.state === state.regionFilter);
    });
    renderAll();
    return;
  }

  const alertSeg = e.target.closest('#alert-filter-group .seg-btn');
  if (alertSeg) {
    state.alertFilter = alertSeg.dataset.alertFilter;
    document.querySelectorAll('#alert-filter-group .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.alertFilter === state.alertFilter);
    });
    renderOverview();
    return;
  }

  const trendCatBtn = e.target.closest('#trend-cat-filter .seg-btn');
  if (trendCatBtn) {
    state.trendCategory = trendCatBtn.dataset.trendCat;
    state.trendsExpanded = false;
    renderReplicableTrends();
    return;
  }

  if (e.target.closest('#toggle-trend-sources-btn')) {
    state.trendSourcesOpen = !state.trendSourcesOpen;
    renderReplicableTrends();
    return;
  }

  if (e.target.closest('#trends-show-more-btn')) {
    state.trendsExpanded = !state.trendsExpanded;
    renderReplicableTrends();
    return;
  }

  const copyBriefBtn = e.target.closest('[data-copy-brief]');
  if (copyBriefBtn) {
    const id = copyBriefBtn.dataset.copyBrief;
    const item = (state.data?.snapshot?.replicableTrends?.items || []).find((t) => t.id === id);
    if (item) {
      const safeRef = safeInstagramUrl(item.url) || '';
      const brief = [
        `MILAN CAMPUS TREND BRIEF (${item.categoryLabel} · ${item.format})`,
        `Trend Format: ${item.archetype} (${item.effort})`,
        `Reference Post: ${safeRef} (@${item.sourceHandle})`,
        ``,
        `How to Film / Replicate:`,
        item.replicationPlaybook,
        ``,
        `Starter Hashtags: ${(item.starterHashtags || []).join(' ')}`
      ].join('\n');
      try {
        await navigator.clipboard.writeText(brief);
        const orig = copyBriefBtn.textContent;
        copyBriefBtn.textContent = 'Copied ✓';
        setTimeout(() => {
          copyBriefBtn.textContent = orig;
        }, 2000);
        showToast('Campus filming brief copied to clipboard — ready to paste to your campus team!');
      } catch {
        showToast('Could not access clipboard in this browser.', 'error');
      }
    }
    return;
  }

  const dismissBtn = e.target.closest('[data-dismiss-alert]');
  if (dismissBtn) {
    state.dismissedAlerts.add(dismissBtn.dataset.dismissAlert);
    saveDismissed();
    renderAll();
    return;
  }

  if (e.target.id === 'restore-dismissed-btn') {
    state.dismissedAlerts.clear();
    saveDismissed();
    renderAll();
    return;
  }

  const openAcct = e.target.closest('[data-open-account]');
  if (openAcct && !e.target.closest('a')) {
    openAccountDrawer(openAcct.dataset.openAccount, openAcct.dataset.accountRole);
    return;
  }

  if (e.target.id === 'drawer-backdrop' || e.target.id === 'drawer-close-btn') {
    closeDrawer();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDrawer();
});

document.getElementById('campus-global-filter')?.addEventListener('change', (e) => {
  state.campusFilter = e.target.value;
  const selected = getSelectedCampusObj();
  if (selected) {
    state.regionFilter = 'ALL';
    state.postCampus = selected.handle;
    const postSelect = document.getElementById('post-campus-filter');
    if (postSelect) postSelect.value = selected.handle;
    document.querySelectorAll('.region-filter .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.state === selected.state);
    });
  } else {
    state.regionFilter = 'ALL';
    state.postCampus = 'ALL';
    const postSelect = document.getElementById('post-campus-filter');
    if (postSelect) postSelect.value = 'ALL';
    document.querySelectorAll('.region-filter .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.state === 'ALL');
    });
  }
  renderAll();
});

document.getElementById('leaderboard-sort').addEventListener('change', (e) => {
  state.leaderboardSort = e.target.value;
  renderOverview();
});

document.getElementById('post-search').addEventListener('input', (e) => {
  state.postSearch = e.target.value;
  renderPostsTab();
});

document.getElementById('post-campus-filter').addEventListener('change', (e) => {
  state.postCampus = e.target.value;
  renderPostsTab();
});

document.getElementById('post-format-filter').addEventListener('change', (e) => {
  state.postFormat = e.target.value;
  renderPostsTab();
});

document.getElementById('post-sort').addEventListener('change', (e) => {
  state.postSort = e.target.value;
  renderPostsTab();
});

document.getElementById('campus-search').addEventListener('input', (e) => {
  state.campusSearch = e.target.value;
  renderCampusesTab();
});

document.getElementById('campus-health-filter').addEventListener('change', (e) => {
  state.campusHealth = e.target.value;
  renderCampusesTab();
});

loadDashboard();
