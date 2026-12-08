import { sanitizeInstagramUrl, isAllowedInstagramImageUrl } from './config.js';

function safeNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function round(val, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round((Number(val) || 0) * f) / f;
}

function formatLabel(type) {
  if (type === 'Video') return 'Reel / Video';
  if (type === 'Sidecar') return 'Carousel';
  return 'Photo';
}

function extractHashtags(post) {
  if (Array.isArray(post.hashtags) && post.hashtags.length) {
    return post.hashtags.map((h) => String(h).replace(/^#/, '').toLowerCase()).filter(Boolean);
  }
  const matches = (post.caption || '').match(/#([a-zA-Z0-9_]+)/g) || [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

const ARCHETYPES = [
  {
    id: 'pov_meme',
    label: 'POV / Pop-Culture Hook',
    effort: 'Quick Shoot (10 min)',
    regex: /\b(pov|when your|when the|tell me|me when|be like|era|wrapped|red flag|green flag|hot take|unpopular opinion|core|literally|meme|relatable|bestie|client be like|stylist be like)\b/i,
    recipeByCategory: {
      cosmetology: 'Film a 6–8s clip on the salon floor with bold on-screen text ("POV: Your cosmetology school bestie nails the blowout"). Use the trending audio and tag the student.',
      esthetician: 'Shoot a quick relatable 6s clinic clip ("Esthetician students when a client skips SPF") with trending audio and a lighthearted caption asking followers to comment.',
      barbering: 'Capture a fast 7s barbershop floor reaction ("POV: That fresh Friday taper hits different") with trending sound and a booking CTA in the caption.',
      pop_culture: 'Adapt this pop-culture hook directly to campus life—swap the punchline for student salon moments, kit unboxings, or state-board prep so it feels timely and local.'
    }
  },
  {
    id: 'transformation',
    label: 'Before & After Reveal',
    effort: 'Student Floor (15 min)',
    regex: /\b(before|after|transform|transformation|makeover|glow ?up|reveal|transition|switch up|change|refresh|fresh cut|new hair|balayage|blonde|copper|bob|layers|lash lift|brow lamination)\b/i,
    recipeByCategory: {
      cosmetology: 'Record a 2s "before" clip in the chair, then match-cut or spin-reveal the finished color/cut. List the formula or technique in the caption to drive saves.',
      esthetician: 'Show a clean before/after of a facial glow, lash lift, or brow lamination under ring light. Add a 2-slide carousel or quick Reel transition with "Book with our student clinic."',
      barbering: 'Film a 360° "before" angle, then snap-transition (comb swipe or cape pull) into the crisp finished fade/beard lineup. Close with a tight detail pan.',
      pop_culture: 'Tie this viral look to a trending celebrity or seasonal aesthetic ("Recreating the viral look at Milan [City]"), crediting the student artist and program.'
    }
  },
  {
    id: 'asmr_closeup',
    label: 'Satisfying Close-Up / ASMR',
    effort: 'No Talking Needed',
    regex: /\b(asmr|satisfying|steam|facial|mask|peel|wax|massage|scalp|gloss|glaze|lather|clipper|fade|taper|lineup|razor|crispy|shear|blend|brush|microneedl|dermaplan|hydrafacial)\b/i,
    recipeByCategory: {
      cosmetology: 'Shoot a tight, steady 8–12s close-up of hair glossing, foils, silk-press passes, or shampoo bowl lather. Keep natural salon audio or soft trending sound.',
      esthetician: 'Film a zoomed-in clip of facial steam, jelly-mask peel, gua sha, or dermaplaning glow—no voiceover needed. Caption with 1 skin benefit + student spa booking link.',
      barbering: 'Record crisp close-up clipper blending, razor edge-up, or hot-towel steam with raw clipper/towel ASMR audio—barbering audiences rewatch and share clean lineups.',
      pop_culture: 'Pair a satisfying close-up clinic clip with a trending chill audio track and a short "oddly satisfying campus moments" text overlay.'
    }
  },
  {
    id: 'tutorial_tips',
    label: 'Pro Tip / Mini-Tutorial',
    effort: 'High Saves',
    regex: /\b(how to|tutorial|step|tips?|hack|secret|formula|routine|mistake|myth|guide|save this|pro tip|breakdown|learn|technique|explain|why you|stop doing)\b/i,
    recipeByCategory: {
      cosmetology: 'Have an instructor or senior student share 3 quick steps or a color/styling tip in a 20s Reel or 4-slide Carousel. End with "Save this for your next appointment."',
      esthetician: 'Turn this into a 3-slide "Esthetician Myth vs. Fact" carousel or 15s ingredient explainer filmed in the esthetics lab—great for saves and prospective-student DMs.',
      barbering: 'Film an instructor or student breaking down one guard-size blend or shear-over-comb tip in 15 seconds with on-screen step labels.',
      pop_culture: 'Translate this trending topic into a quick "Beauty School Pro Reacts / Breaks It Down" Reel—positions Milan instructors as local authorities.'
    }
  },
  {
    id: 'seasonal_pop',
    label: 'Seasonal & Culture Moment',
    effort: 'Timely Trend',
    regex: /\b(holiday|winter|christmas|new year|2026|2027|trend|viral|celebrity|red carpet|awards|season|winter skin|gift|festive|glam|obsessed|inspired|trending audio|reel idea|algorithm)\b/i,
    recipeByCategory: {
      cosmetology: 'Film a campus take on this seasonal hair/glam trend (e.g., holiday blowout or winter hair color inspo) with a local city hashtag so nearby clients discover the student salon.',
      esthetician: 'Connect this seasonal moment to winter skincare prep, holiday glow facials, or giftable student spa appointments at your campus.',
      barbering: 'Highlight holiday/event-ready cuts and beard grooming ("Get event-ready at Milan Barber Clinic") using this timely framing.',
      pop_culture: 'Jump on this pop-culture / Instagram trend format within 48 hours—keep it light, film vertically in campus scrubs/aprons, and use 3–5 local + program hashtags.'
    }
  }
];

const DEFAULT_RECIPE = {
  cosmetology: 'Recreate this high-performing format on the student salon floor: open with a strong 2-second visual hook, tag the student stylist, and invite followers to book or tour.',
  esthetician: 'Adapt this angle inside the esthetics treatment room: spotlight a real student service or skincare result with clean lighting and a clear "Learn more / Book" CTA.',
  barbering: 'Recreate this format in the barbering lab: showcase precision student work with tight camera framing, clean lighting, and a quick before/after finish.',
  pop_culture: 'Borrow this trending hook/format and localize it to Milan Institute student life—feature students reacting, showing off their kit, or sharing campus culture.'
};

const CAMPUS_TAGS_BY_CATEGORY = {
  cosmetology: ['#MilanInstitute', '#CosmetologySchool', '#BeautySchoolLife', '#FutureStylist', '#StudentWork'],
  esthetician: ['#MilanInstitute', '#EstheticianSchool', '#EstheticsStudent', '#SkincareRoutine', '#StudentSpa'],
  barbering: ['#MilanInstitute', '#BarberSchool', '#FutureBarber', '#FadeGame', '#BarberLife'],
  pop_culture: ['#MilanInstitute', '#BeautySchool', '#CampusLife', '#TrendingReels', '#CareerGoals']
};

const CATEGORY_LABELS = {
  cosmetology: 'Cosmetology',
  esthetician: 'Esthetician',
  barbering: 'Barbering',
  pop_culture: 'Pop Culture'
};

function classifyArchetype(post, category) {
  const text = `${post.caption || ''} ${(post.hashtags || []).join(' ')}`;
  for (const arch of ARCHETYPES) {
    if (arch.regex.test(text)) {
      return {
        id: arch.id,
        label: arch.label,
        effort: arch.effort,
        recipe: arch.recipeByCategory[category] || DEFAULT_RECIPE[category] || DEFAULT_RECIPE.cosmetology
      };
    }
  }
  return {
    id: 'spotlight',
    label: post.type === 'Video' ? 'High-Reach Reel Format' : post.type === 'Sidecar' ? 'Swipeable Carousel Format' : 'Visual Hook Post',
    effort: 'Campus Floor (15 min)',
    recipe: DEFAULT_RECIPE[category] || DEFAULT_RECIPE.cosmetology
  };
}

export function buildReplicableTrends({ rawItems = [], trendSources = [], nowMs = Date.now() }) {
  const rawByHandle = new Map();
  for (const item of rawItems) {
    const k = (item.username || '').toLowerCase();
    if (k && !item.error) rawByHandle.set(k, item);
  }

  const sourcesStatus = [];
  const allCandidates = [];

  for (const src of trendSources) {
    const handle = (src.handle || '').toLowerCase();
    const raw = rawByHandle.get(handle);
    const followers = raw ? Math.max(0, safeNum(raw.followersCount)) : 0;
    const rawPosts = Array.isArray(raw?.latestPosts) ? raw.latestPosts : [];

    const normalized = rawPosts
      .map((p) => {
        const likesHidden = safeNum(p.likesCount) < 0;
        const likes = likesHidden ? 0 : Math.max(0, safeNum(p.likesCount));
        const comments = Math.max(0, safeNum(p.commentsCount));
        const views = Math.max(0, safeNum(p.videoViewCount || p.videoPlayCount));
        const interactions = likes + comments;
        const ts = p.timestamp ? Date.parse(p.timestamp) : null;
        const ageDays = ts ? Math.max(0, (nowMs - ts) / 86_400_000) : null;
        const hashtags = extractHashtags(p);

        const rawDisplay = p.displayUrl || (Array.isArray(p.images) ? p.images[0] : '') || '';
        const rawAvatar = raw?.profilePicUrlHD || raw?.profilePicUrl || '';
        return {
          id: String(p.id || p.shortCode || `${handle}-${ts || Math.random()}`),
          shortCode: p.shortCode || '',
          url: sanitizeInstagramUrl(
            p.url || (p.shortCode ? `https://www.instagram.com/p/${p.shortCode}/` : ''),
            handle
          ),
          sourceHandle: handle,
          sourceName: src.name || raw?.fullName || `@${handle}`,
          sourceFollowers: followers,
          sourceAvatar: isAllowedInstagramImageUrl(rawAvatar) ? rawAvatar : '',
          category: src.category || 'cosmetology',
          categoryLabel: CATEGORY_LABELS[src.category] || 'Cosmetology',
          type: p.type || 'Image',
          format: formatLabel(p.type || 'Image'),
          caption: (p.caption || '').trim(),
          hashtags,
          likes,
          likesHidden,
          comments,
          views,
          interactions,
          displayUrl: isAllowedInstagramImageUrl(rawDisplay) ? rawDisplay : '',
          timestamp: p.timestamp || null,
          ageDays: ageDays !== null ? round(ageDays, 1) : null,
          isPinned: Boolean(p.isPinned)
        };
      })
      .filter((p) => p.ageDays === null || p.ageDays <= 60);

    const visible = normalized.filter((p) => !p.likesHidden && p.interactions > 0);
    const avgInteractions = visible.length
      ? visible.reduce((s, p) => s + p.interactions, 0) / visible.length
      : 0;

    const rawSrcPic = raw?.profilePicUrlHD || raw?.profilePicUrl || '';
    sourcesStatus.push({
      handle,
      name: src.name,
      category: src.category,
      categoryLabel: CATEGORY_LABELS[src.category] || 'Cosmetology',
      followers,
      loaded: Boolean(raw),
      recentCount: normalized.length,
      profilePicUrl: isAllowedInstagramImageUrl(rawSrcPic) ? rawSrcPic : ''
    });

    for (const p of normalized) {
      // Skip posts with hidden likes AND near-zero comments so we surface proven winners
      if (p.likesHidden && p.comments < 5) continue;
      const vsAvg = avgInteractions > 0 && !p.likesHidden ? round(p.interactions / avgInteractions, 2) : 1;
      const arch = classifyArchetype(p, p.category);

      // Composite replicability score: favors breakout multiplier + Reels/Carousels + recency
      const formatBoost = p.type === 'Video' ? 1.35 : p.type === 'Sidecar' ? 1.15 : 0.9;
      const recencyBoost = p.ageDays !== null ? Math.max(0.55, 1.3 - p.ageDays / 45) : 0.8;
      const engagementSignal = p.likesHidden ? Math.log10(p.comments + 2) * 1.4 : Math.min(4.5, Math.max(0.5, vsAvg));
      const score = round(engagementSignal * formatBoost * recencyBoost, 2);

      // Build copyable starter hashtags combining 2-3 from the trend + Milan campus tags
      const nicheTags = p.hashtags
        .filter((t) => !t.includes(handle.replace(/[^a-z0-9]/g, '')) && t.length <= 24)
        .slice(0, 3)
        .map((t) => `#${t}`);
      const starterHashtags = [...new Set([...(CAMPUS_TAGS_BY_CATEGORY[p.category] || []).slice(0, 3), ...nicheTags])];

      allCandidates.push({
        ...p,
        vsAccountAvg: p.likesHidden ? null : vsAvg,
        archetype: arch.label,
        archetypeId: arch.id,
        effort: arch.effort,
        replicationPlaybook: arch.recipe,
        starterHashtags,
        score
      });
    }
  }

  // Pick top balanced items per category (up to 4 per category, max 2 per single creator for variety)
  const categories = ['cosmetology', 'esthetician', 'barbering', 'pop_culture'];
  const selected = [];
  const categoryCounts = {};

  for (const cat of categories) {
    const pool = allCandidates
      .filter((c) => c.category === cat)
      .sort((a, b) => b.score - a.score || b.interactions - a.interactions);

    const picked = [];
    const perSource = new Map();
    for (const item of pool) {
      if (picked.length >= 4) break;
      const used = perSource.get(item.sourceHandle) || 0;
      if (used >= 2) continue;
      perSource.set(item.sourceHandle, used + 1);
      picked.push(item);
    }
    categoryCounts[cat] = picked.length;
    selected.push(...picked);
  }

  // Sort combined list by score descending for the "All" view
  selected.sort((a, b) => b.score - a.score || (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));

  return {
    items: selected,
    sources: sourcesStatus,
    countsByCategory: {
      all: selected.length,
      ...categoryCounts
    }
  };
}
