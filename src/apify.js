import fs from 'node:fs';
import path from 'node:path';

const APIFY_BASE = 'https://api.apify.com/v2';
const KV_STORE_NAME = 'milan-ig-pulse-state';
const PROFILE_ACTOR = 'apify~instagram-profile-scraper';
const LOCAL_DATA_DIR = path.resolve(process.cwd(), 'data');

export function getApifyToken() {
  return (
    process.env.APIFY_TOKEN ||
    process.env.APIFY_API_TOKEN ||
    process.env.apify_api_token ||
    ''
  ).trim();
}

function authHeaders(extra = {}) {
  const token = getApifyToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra
  };
}

function ensureLocalDir() {
  if (!fs.existsSync(LOCAL_DATA_DIR)) {
    fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  }
}

export function readLocalJson(filename) {
  try {
    const filePath = path.join(LOCAL_DATA_DIR, filename);
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export function writeLocalJson(filename, data) {
  try {
    ensureLocalDir();
    const filePath = path.join(LOCAL_DATA_DIR, filename);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.warn(`[local-cache] Failed to write ${filename}:`, err.message);
  }
}

let cachedKvStoreId = null;

export async function getOrCreateKvStoreId() {
  if (cachedKvStoreId) return cachedKvStoreId;
  const token = getApifyToken();
  if (!token) return null;

  const res = await fetch(`${APIFY_BASE}/key-value-stores?name=${encodeURIComponent(KV_STORE_NAME)}`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Apify KV store lookup failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  cachedKvStoreId = json.data?.id || null;
  return cachedKvStoreId;
}

export async function kvGet(key) {
  const token = getApifyToken();
  if (!token) return readLocalJson(`${key}.json`);

  try {
    const storeId = await getOrCreateKvStoreId();
    if (!storeId) return readLocalJson(`${key}.json`);
    const res = await fetch(`${APIFY_BASE}/key-value-stores/${storeId}/records/${encodeURIComponent(key)}`, {
      headers: authHeaders()
    });
    if (res.status === 404) return readLocalJson(`${key}.json`);
    if (!res.ok) return readLocalJson(`${key}.json`);
    const data = await res.json();
    writeLocalJson(`${key}.json`, data);
    return data;
  } catch (err) {
    console.warn(`[apify-kv] Read ${key} fallback to local:`, err.message);
    return readLocalJson(`${key}.json`);
  }
}

export async function kvSet(key, value) {
  writeLocalJson(`${key}.json`, value);
  const token = getApifyToken();
  if (!token) return false;

  try {
    const storeId = await getOrCreateKvStoreId();
    if (!storeId) return false;
    const res = await fetch(`${APIFY_BASE}/key-value-stores/${storeId}/records/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(value)
    });
    return res.ok;
  } catch (err) {
    console.warn(`[apify-kv] Write ${key} failed:`, err.message);
    return false;
  }
}

export async function getApifyUsage() {
  const token = getApifyToken();
  if (!token) {
    return { connected: false, error: 'Missing APIFY_TOKEN / apify_api_token' };
  }
  try {
    const [meRes, limitsRes] = await Promise.all([
      fetch(`${APIFY_BASE}/users/me`, { headers: authHeaders() }),
      fetch(`${APIFY_BASE}/users/me/limits`, { headers: authHeaders() })
    ]);
    const me = meRes.ok ? await meRes.json() : null;
    const limits = limitsRes.ok ? await limitsRes.json() : null;
    return {
      connected: Boolean(me?.data?.username),
      username: me?.data?.username || null,
      plan: me?.data?.plan?.id || 'FREE',
      monthlyUsageUsd: Number(limits?.data?.current?.monthlyUsageUsd ?? 0),
      maxMonthlyUsageUsd: Number(limits?.data?.limits?.maxMonthlyUsageUsd ?? 7)
    };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

export async function scrapeInstagramProfiles(usernames) {
  const token = getApifyToken();
  if (!token) {
    throw new Error('Apify API token is not configured on the server.');
  }
  const uniqueHandles = [...new Set(usernames.map((u) => u.trim().toLowerCase()).filter(Boolean))];
  if (!uniqueHandles.length) {
    throw new Error('No Instagram handles provided to scrape.');
  }

  // Start the Apify actor run and wait up to 120 seconds
  const startRes = await fetch(`${APIFY_BASE}/acts/${PROFILE_ACTOR}/runs?waitForFinish=120`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      usernames: uniqueHandles,
      includeAboutSection: false
    })
  });

  if (!startRes.ok) {
    const body = await startRes.text();
    throw new Error(`Apify actor start failed (${startRes.status}): ${body.slice(0, 300)}`);
  }

  let run = (await startRes.json()).data;
  const runId = run?.id;

  // Poll if still running past initial wait
  const deadline = Date.now() + 180_000;
  while (run && ['READY', 'RUNNING'].includes(run.status) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3500));
    const pollRes = await fetch(`${APIFY_BASE}/actor-runs/${runId}`, { headers: authHeaders() });
    if (pollRes.ok) {
      run = (await pollRes.json()).data;
    }
  }

  if (!run || run.status !== 'SUCCEEDED') {
    throw new Error(`Apify run ${runId || ''} finished with status: ${run?.status || 'UNKNOWN'}`);
  }

  const dsRes = await fetch(
    `${APIFY_BASE}/datasets/${run.defaultDatasetId}/items?format=json&clean=true`,
    { headers: authHeaders() }
  );
  if (!dsRes.ok) {
    throw new Error(`Failed to fetch Apify dataset ${run.defaultDatasetId}`);
  }
  const items = await dsRes.json();

  return {
    runId: run.id,
    datasetId: run.defaultDatasetId,
    usageUsd: Number(run.usageTotalUsd ?? 0),
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    items: Array.isArray(items) ? items : []
  };
}

export async function fetchLatestCompletedDataset() {
  const token = getApifyToken();
  if (!token) return null;
  try {
    const runsRes = await fetch(
      `${APIFY_BASE}/actor-runs?limit=15&desc=true`,
      { headers: authHeaders() }
    );
    if (!runsRes.ok) return null;
    const runsData = await runsRes.json();
    const succeeded = (runsData?.data?.items || []).find(
      (r) => r.status === 'SUCCEEDED' && r.defaultDatasetId
    );
    if (!succeeded) return null;

    const dsRes = await fetch(
      `${APIFY_BASE}/datasets/${succeeded.defaultDatasetId}/items?format=json&clean=true`,
      { headers: authHeaders() }
    );
    if (!dsRes.ok) return null;
    const items = await dsRes.json();
    if (!Array.isArray(items) || !items.length) return null;

    return {
      runId: succeeded.id,
      datasetId: succeeded.defaultDatasetId,
      usageUsd: Number(succeeded.usageTotalUsd ?? 0),
      startedAt: succeeded.startedAt,
      finishedAt: succeeded.finishedAt || succeeded.startedAt,
      items
    };
  } catch {
    return null;
  }
}
