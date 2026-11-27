import { addDays, dateKey, getSchoolDate, getUpcomingWeekdays, isoDate } from '../public/dates.js';

const NEIS_ENDPOINT = 'https://open.neis.go.kr/hub/mealServiceDietInfo';
const mealCache = new Map();
const ALLERGEN_SUFFIX = /\s*\(\s*(\d+(?:\s*\.\s*\d+)*)\s*\.?\s*\)\s*$/;

async function fetchLunches(from, to, apiKey) {
  const url = new URL(NEIS_ENDPOINT);
  url.search = new URLSearchParams({
    Type: 'json',
    pIndex: '1',
    pSize: '20',
    ATPT_OFCDC_SC_CODE: 'B10',
    SD_SCHUL_CODE: '7010536',
    MMEAL_SC_CODE: '2',
    MLSV_FROM_YMD: dateKey(from),
    MLSV_TO_YMD: dateKey(to),
  });
  if (apiKey) url.searchParams.set('KEY', apiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`NEIS HTTP ${response.status}`);

  const data = await response.json();
  if (data.RESULT?.CODE === 'INFO-200') return [];

  const rows = data.mealServiceDietInfo?.find(section => Array.isArray(section.row))?.row;
  if (!Array.isArray(rows)) throw new Error(`NEIS response ${data.RESULT?.CODE ?? 'unknown'}`);
  return rows;
}

async function fetchPreviewLunches(from, to) {
  // NEIS caps keyless responses at five lunch rows per query.
  const split = addDays(from, 4);
  if (split >= to) return fetchLunches(from, to);

  const secondStart = addDays(split, 1);
  const rows = await Promise.all([fetchLunches(from, split), fetchLunches(secondStart, to)]);
  return rows.flat();
}

async function loadLunches(from, to, apiKey) {
  const rows = apiKey ? await fetchLunches(from, to, apiKey) : await fetchPreviewLunches(from, to);
  const lunches = new Map();

  for (const row of rows) {
    if (row.MMEAL_SC_CODE !== '2' || typeof row.DDISH_NM !== 'string') continue;

    const dishes = [];
    const allergens = [];
    for (const line of row.DDISH_NM.split(/<br\s*\/?\s*>|\r?\n/gi)) {
      const suffix = line.match(ALLERGEN_SUFFIX);
      const dish = (suffix ? line.slice(0, suffix.index) : line).trim();
      if (!dish) continue;
      dishes.push(dish);
      allergens.push(suffix ? suffix[1].split('.').map(Number) : []);
    }
    const calories = typeof row.CAL_INFO === 'string' ? row.CAL_INFO.replace(/kcal/i, 'kcal') : '';
    if (dishes.length) lunches.set(row.MLSV_YMD, { dishes, allergens, calories });
  }

  return Object.fromEntries(lunches);
}

function getCachedLunches(from, to, apiKey) {
  const key = `${apiKey ? 'live' : 'preview'}:${isoDate(from)}:${isoDate(to)}`;
  const cached = mealCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;

  if (mealCache.size >= 52) mealCache.delete(mealCache.keys().next().value);
  const entry = { expiresAt: Infinity };
  mealCache.set(key, entry);
  entry.lunches = loadLunches(from, to, apiKey)
    .then(lunches => {
      const ttl = Object.keys(lunches).length ? 3_600_000 : 300_000;
      entry.expiresAt = Date.now() + ttl;
      return lunches;
    })
    .catch(error => {
      if (mealCache.get(key) === entry) mealCache.delete(key);
      throw error;
    });
  return entry;
}

export async function handleMeals(request, { apiKey, allowSamples = false } = {}) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'GET' } });
  }
  if (!apiKey && !allowSamples) {
    return Response.json({ error: 'Meal service is not configured' }, { status: 503 });
  }

  const week = new URL(request.url).searchParams.get('week');
  const from = week === null ? getSchoolDate() : new Date(`${week}T00:00:00Z`);
  if (week !== null && (from.getUTCDay() !== 1 || isoDate(from) !== week)) {
    return Response.json({ error: 'week must be a Monday in YYYY-MM-DD format' }, { status: 400 });
  }
  const to = week === null ? getUpcomingWeekdays(from).at(-1) : addDays(from, 4);

  try {
    const entry = getCachedLunches(from, to, apiKey);
    const lunches = await entry.lunches;
    const seconds = Math.max(0, Math.floor((entry.expiresAt - Date.now()) / 1000));
    return Response.json(lunches, {
      headers: { 'Cache-Control': `public, max-age=${Math.min(60, seconds)}, s-maxage=${seconds}` },
    });
  } catch {
    return Response.json({ error: 'Could not retrieve NEIS meals' }, { status: 502 });
  }
}
