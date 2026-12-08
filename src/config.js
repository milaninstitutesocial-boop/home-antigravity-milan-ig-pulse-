export const EXCLUDED_HANDLES = new Set(['milaninstitutefresno.west']);

export const DEFAULT_CAMPUSES = [
  {
    handle: 'milaninstitute',
    name: 'Milan Institute (Main)',
    city: 'Corporate',
    state: 'Brand',
    market: 'National',
    category: 'corporate',
    url: 'https://www.instagram.com/milaninstitute/'
  },
  {
    handle: 'milaninstituteamarillo',
    name: 'Amarillo',
    city: 'Amarillo',
    state: 'TX',
    market: 'Amarillo, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstituteamarillo/'
  },
  {
    handle: 'milaninstitutebakersfield',
    name: 'Bakersfield',
    city: 'Bakersfield',
    state: 'CA',
    market: 'Central Valley, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutebakersfield/'
  },
  {
    handle: 'milaninstitutedenton',
    name: 'Denton',
    city: 'Denton',
    state: 'TX',
    market: 'DFW Metro, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutedenton/'
  },
  {
    handle: 'milaninstitute_elpaso',
    name: 'El Paso',
    city: 'El Paso',
    state: 'TX',
    market: 'El Paso / Las Cruces',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitute_elpaso/'
  },
  {
    handle: 'milaninstitutewestelpaso',
    name: 'West El Paso',
    city: 'El Paso',
    state: 'TX',
    market: 'El Paso / Las Cruces',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutewestelpaso/'
  },
  {
    handle: 'milaninstitutefresno',
    name: 'Fresno',
    city: 'Fresno',
    state: 'CA',
    market: 'Central Valley, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutefresno/'
  },
  {
    handle: 'milaninstitutehouston',
    name: 'Houston',
    city: 'Houston',
    state: 'TX',
    market: 'Houston, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutehouston/'
  },
  {
    handle: 'houstontraining',
    name: 'Houston Training Schools',
    city: 'Houston',
    state: 'TX',
    market: 'Houston, TX',
    category: 'campus',
    url: 'https://www.instagram.com/houstontraining/'
  },
  {
    handle: 'milaninstitute.lascruces',
    name: 'Las Cruces',
    city: 'Las Cruces',
    state: 'NM',
    market: 'El Paso / Las Cruces',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitute.lascruces/'
  },
  {
    handle: 'milaninstitutelasvegas',
    name: 'Las Vegas',
    city: 'Las Vegas',
    state: 'NV',
    market: 'Las Vegas, NV',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutelasvegas/'
  },
  {
    handle: 'milaninstitutemerced',
    name: 'Merced',
    city: 'Merced',
    state: 'CA',
    market: 'Central Valley, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutemerced/'
  },
  {
    handle: 'milaninstitutepalmdesert',
    name: 'Palm Desert',
    city: 'Palm Desert',
    state: 'CA',
    market: 'SoCal / Desert, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutepalmdesert/'
  },
  {
    handle: 'milaninstituteplano',
    name: 'Plano',
    city: 'Plano',
    state: 'TX',
    market: 'DFW Metro, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstituteplano/'
  },
  {
    handle: 'milaninstituterenosparks',
    name: 'Reno-Sparks',
    city: 'Reno / Sparks',
    state: 'NV',
    market: 'Northern Nevada',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstituterenosparks/'
  },
  {
    handle: 'milaninstitute.ingram',
    name: 'San Antonio – Ingram',
    city: 'San Antonio',
    state: 'TX',
    market: 'San Antonio, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitute.ingram/'
  },
  {
    handle: 'milaninstitutesanantonio',
    name: 'San Antonio',
    city: 'San Antonio',
    state: 'TX',
    market: 'San Antonio, TX',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutesanantonio/'
  },
  {
    handle: 'milaninstitutevacaville',
    name: 'Vacaville',
    city: 'Vacaville',
    state: 'CA',
    market: 'NorCal / Solano, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutevacaville/'
  },
  {
    handle: 'milaninstitutevisalia',
    name: 'Visalia',
    city: 'Visalia',
    state: 'CA',
    market: 'Central Valley, CA',
    category: 'campus',
    url: 'https://www.instagram.com/milaninstitutevisalia/'
  }
];

export const DEFAULT_COMPETITORS = [
  {
    handle: 'pmtsfresno',
    name: 'Paul Mitchell The School Fresno',
    market: 'Central Valley, CA',
    state: 'CA',
    pairedCampuses: ['milaninstitutefresno', 'milaninstitutevisalia', 'milaninstitutemerced'],
    notes: 'Direct local beauty & cosmetology rival in Fresno'
  },
  {
    handle: 'sjvcollege',
    name: 'San Joaquin Valley College (SJVC)',
    market: 'Central Valley, CA',
    state: 'CA',
    pairedCampuses: ['milaninstitutefresno', 'milaninstitutebakersfield', 'milaninstitutevisalia', 'milaninstitutemerced'],
    notes: 'Regional career college across Fresno, Bakersfield, Visalia'
  },
  {
    handle: 'pmtslasvegas',
    name: 'Paul Mitchell The School Las Vegas',
    market: 'Las Vegas, NV',
    state: 'NV',
    pairedCampuses: ['milaninstitutelasvegas'],
    notes: 'Primary beauty school competitor in Las Vegas'
  },
  {
    handle: 'pmtssanantonio',
    name: 'Paul Mitchell The School San Antonio',
    market: 'San Antonio, TX',
    state: 'TX',
    pairedCampuses: ['milaninstitutesanantonio', 'milaninstitute.ingram'],
    notes: 'Direct beauty school competitor in San Antonio'
  },
  {
    handle: 'pmtsdallas',
    name: 'Paul Mitchell The School Dallas',
    market: 'DFW Metro, TX',
    state: 'TX',
    pairedCampuses: ['milaninstituteplano', 'milaninstitutedenton'],
    notes: 'Direct DFW beauty school competitor near Plano & Denton'
  },
  {
    handle: 'pmtshouston',
    name: 'Paul Mitchell The School Houston',
    market: 'Houston, TX',
    state: 'TX',
    pairedCampuses: ['milaninstitutehouston', 'houstontraining'],
    notes: 'Direct beauty school competitor in Houston'
  },
  {
    handle: 'ogleschool',
    name: 'Ogle School (TX)',
    market: 'Texas Multi-Market',
    state: 'TX',
    pairedCampuses: ['milaninstitutedenton', 'milaninstituteplano', 'milaninstitutesanantonio', 'milaninstitute.ingram', 'milaninstitutehouston'],
    notes: 'Major Texas beauty school rival in DFW, San Antonio & Houston'
  },
  {
    handle: 'avedaarts',
    name: 'Aveda Arts & Sciences Institutes',
    market: 'Texas Multi-Market',
    state: 'TX',
    pairedCampuses: ['milaninstitutesanantonio', 'milaninstitutehouston', 'milaninstituteplano'],
    notes: 'Premium beauty institute competing across TX markets'
  },
  {
    handle: 'ueicollege',
    name: 'UEI College',
    market: 'Multi-State Career',
    state: 'Multi',
    pairedCampuses: ['milaninstitutefresno', 'milaninstitutebakersfield', 'milaninstitutelasvegas', 'milaninstitutehouston', 'milaninstituteplano'],
    notes: 'Vocational & healthcare career school rival in CA, NV, TX'
  }
];

export const DEFAULT_TREND_SOURCES = [
  {
    handle: 'behindthechair_com',
    name: 'Behind The Chair',
    category: 'cosmetology',
    focus: 'Viral salon transformations, hair color formulas & stylist humor'
  },
  {
    handle: 'modernsalon',
    name: 'Modern Salon',
    category: 'cosmetology',
    focus: 'Trending haircuts, styling Reels & salon education'
  },
  {
    handle: 'dermalogica',
    name: 'Dermalogica',
    category: 'esthetician',
    focus: 'Pro skincare routines, facial demos & skin health education'
  },
  {
    handle: 'skinscriptrx',
    name: 'Skin Script',
    category: 'esthetician',
    focus: 'Esthetician facial treatments, peels & treatment-room techniques'
  },
  {
    handle: 'barbershopconnect',
    name: 'Barbershop Connect',
    category: 'barbering',
    focus: 'Crisp fades, lineup transitions & viral barber reels'
  },
  {
    handle: 'wahlpro',
    name: 'Wahl Pro',
    category: 'barbering',
    focus: 'Clipper techniques, barber tutorials & before/after cuts'
  },
  {
    handle: 'andisclippers',
    name: 'Andis Clippers',
    category: 'barbering',
    focus: 'Grooming trends, precision detailing & barber culture'
  },
  {
    handle: 'creators',
    name: 'Instagram Creators',
    category: 'pop_culture',
    focus: 'Official IG trending Reel formats, prompts & platform tips'
  },
  {
    handle: 'latermedia',
    name: 'Later Social',
    category: 'pop_culture',
    focus: 'Weekly trending Reels audio, meme templates & social hooks'
  },
  {
    handle: 'allure',
    name: 'Allure',
    category: 'pop_culture',
    focus: 'Pop-culture beauty moments, celebrity looks & viral products'
  },
  {
    handle: 'popsugarbeauty',
    name: 'POPSUGAR Beauty',
    category: 'pop_culture',
    focus: 'Viral beauty trends, pop-culture aesthetics & Gen-Z hooks'
  }
];

export const DEFAULT_ALERT_RULES = {
  breakoutMultiplier: 2.0,
  minBreakoutInteractions: 10,
  staleDaysWarning: 7,
  staleDaysUrgent: 14,
  competitorPromoWindowDays: 14,
  competitorCadenceGapRatio: 1.8
};

export const MARKETS = [
  'Central Valley, CA',
  'San Antonio, TX',
  'Houston, TX',
  'DFW Metro, TX',
  'Las Vegas, NV',
  'El Paso / Las Cruces',
  'Northern Nevada',
  'Amarillo, TX',
  'SoCal / Desert, CA',
  'NorCal / Solano, CA',
  'Texas Multi-Market',
  'Multi-State Career',
  'National'
];

export function normalizeHandle(input) {
  if (!input || typeof input !== 'string') return '';
  let cleaned = input.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '');
  cleaned = cleaned.replace(/^(www\.)?instagram\.com\//i, '');
  cleaned = cleaned.replace(/^@/, '');
  cleaned = cleaned.split(/[/?#]/)[0];
  return cleaned.replace(/[^a-z0-9._]/g, '');
}

export function sanitizeHttpsUrl(rawUrl, allowedHosts = null) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (!trimmed.toLowerCase().startsWith('https://')) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;

    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
      return null;
    }

    if (Array.isArray(allowedHosts) && allowedHosts.length) {
      const ok = allowedHosts.some((rule) =>
        rule.startsWith('.') ? host.endsWith(rule) : host === rule
      );
      if (!ok) return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function sanitizeInstagramUrl(rawUrl, fallbackHandle = '') {
  const safe = sanitizeHttpsUrl(rawUrl, ['instagram.com', 'www.instagram.com']);
  if (safe) return safe;
  const h = normalizeHandle(fallbackHandle);
  return h ? `https://www.instagram.com/${h}/` : null;
}

export function isAllowedInstagramImageUrl(rawUrl) {
  return Boolean(
    sanitizeHttpsUrl(rawUrl, ['cdninstagram.com', '.cdninstagram.com', '.fbcdn.net'])
  );
}

