/**
 * Self-reliant, 100% KEYLESS easyPLAY language rankings generator.
 * Builds feeds/languages/<Name>.json from the public keyless TMDB Stremio catalog
 * addon (tmdb.elfhosted.com, multi-page) supplemented by verified regional Cinemeta/TMDB
 * catalogs for underserved regional languages — requires ZERO personal API keys.
 *
 * Usage:
 *   node scripts/feeds/languages.mjs [Name ...]
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = join(ROOT, 'feeds', 'languages');
const TMDB_ADDON = 'https://tmdb.elfhosted.com';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const CURRENT_YEAR = new Date().getUTCFullYear();
const MAX_PAGES = 3; // 3 x 20 = up to 60 titles per catalog
const PAGE_SIZE = 20;
const LIST_LIMIT = 20;

export const LANGUAGES = [
  'Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Bengali',
  'Marathi', 'Punjabi', 'Urdu', 'Japanese', 'Korean', 'Mandarin',
  'Thai', 'Indonesian', 'Turkish', 'Arabic', 'Russian', 'German',
  'French', 'Italian', 'Spanish', 'Portuguese', 'English'
];

const POLLUTION_NAME_RE =
  /\b(fan[\s-]?film|fan[\s-]?made|parody|abridged|commercial|untitled|behind the scenes|making of|live on stage)\b/i;

const seed = (title, year, aliases = []) => ({ title, year, aliases });

/**
 * Curated keyless regional supplements for languages where tmdb.elfhosted.com's
 * strict vote-count cutoff drops regional TV series or recent releases.
 * Every seed is strictly verified live against Cinemeta/TMDB metadata.
 */
const REGIONAL_SEEDS = {
  Marathi: {
    series: [
      seed('Samantar', 2020),
      seed('RaanBaazaar', 2022),
      seed('Shantit Kranti', 2021),
      seed('Gondya Ala Re', 2019),
      seed('Hutatma', 2019),
      seed('Aani Kay Hava', 2019, ['Ani Kay Hava']),
      seed('Kaale Dhande', 2019),
      seed('Pet Puraan', 2022),
      seed('Lampan', 2024),
      seed('Manvat Murders', 2024),
      seed('Andhar Maya', 2025),
      seed('Bigg Boss Marathi', 2018),
      seed('Maharashtrachi Hasya Jatra', 2018, ['Maharashtrachi Hasyajatra']),
      seed('Dil Dosti Duniyadaari', 2015, ['Dil Dosti Duniyadari']),
      seed('Honar Sun Me Hya Gharchi', 2013, ['Honar Soon Mi Hya Gharchi']),
      seed('Ratris Khel Chale', 2016),
      seed('Tujhyat Jeev Rangala', 2016),
      seed('Aai Kuthe Kay Karte', 2019),
      seed('Athang', 2022),
      seed('Devmanus', 2020),
      seed('Tharla Tar Mag', 2022),
      seed('Struggler Saala', 2016),
      seed('Date with Saie', 2018),
      seed('Ek Thi Begum', 2020)
    ],
    movie: [
      seed('Baipan Bhaari Deva', 2023),
      seed('Vaalvi', 2023),
      seed('Naal 2', 2023),
      seed('Jhimma 2', 2023),
      seed('Ole Aale', 2024),
      seed('Nach Ga Ghuma', 2024),
      seed('Paani', 2024),
      seed('Phullwanti', 2024),
      seed('Dharmaveer 2', 2024),
      seed('Sangeet Manapmaan', 2025),
      seed('Dashavatar', 2025),
      seed('Jarann', 2025)
    ]
  },
  Punjabi: {
    series: [
      seed('Chamak', 2023),
      seed('Cat', 2022, ['CAT']),
      seed('Kohrra', 2023),
      seed('Tabbar', 2021),
      seed('Zila Sangrur', 2021),
      seed('Shikaari', 2021),
      seed('Shahi Majra', 2022),
      seed('Vardaat', 2021),
      seed('Yaar Chale Bahar', 2022),
      seed('Yaar Jigree Kasooti Degree', 2018),
      seed('Gangland in Motherland', 2018),
      seed('Kamli Ishq Di', 2020),
      seed('Heer Ranjha', 2020),
      seed('Choti Sarrdaarni', 2019, ['Chotti Sarrdaarni']),
      seed('Udaariyaan', 2021),
      seed('Junooniyatt', 2023),
      seed('Teri Meri Doriyaann', 2023),
      seed('Ikk Kudi Punjab Di', 2023),
      seed('Heer Tey Tedhi Kheer', 2024),
      seed('Dilan De Rishtey Zee Punjabi', 2023)
    ],
    movie: [
      seed('Carry on Jatta', 2012),
      seed('Angrej', 2015),
      seed('Bambukat', 2016),
      seed('Ardaas', 2016),
      seed('Qismat', 2018),
      seed('Chal Mera Putt', 2019),
      seed('Sufna', 2020),
      seed('Honsla Rakh', 2021),
      seed('Carry on Jatta 3', 2023),
      seed('Mastaney', 2023),
      seed('Kali Jotta', 2023),
      seed('Godday Godday Chaa', 2023),
      seed('Jatt & Juliet 3', 2024),
      seed('Shinda Shinda No Papa', 2024),
      seed('Bibi Rajni', 2024),
      seed('Ardaas Sarbat De Bhale Di', 2024),
      seed('Warning 2', 2024),
      seed('Akaal', 2025)
    ]
  },
  Kannada: {
    series: [
      seed('Beast of Bangalore: Indian Predator', 2022),
      seed('Humble Politiciann Nograj', 2022),
      seed('Ekam', 2024),
      seed('Ayyana Mane', 2025),
      seed('Maarigallu', 2025),
      seed('Honeymoon', 2022),
      seed('Malgudi Days', 1986),
      seed('Mayamruga', 1998),
      seed('Bigg Boss Kannada', 2013),
      seed('Silli Lalli', 2003),
      seed('Jothe Jotheyali', 2019),
      seed('Gattimela', 2019),
      seed('Amruthadhare', 2023),
      seed('Shreerastu Shubhamastu', 2022, ['Shrirastu Shubhamastu']),
      seed('Lakshmi Baramma', 2013),
      seed('Paaru', 2018),
      seed('Kamali', 2018),
      seed('Ginirama', 2020, ['Gini Rama']),
      seed('Agnisakshi', 2013),
      seed('Geetha', 2020)
    ]
  },
  Malayalam: {
    series: [
      seed('Kerala Crime Files', 2023),
      seed('Perilloor Premier League', 2024),
      seed('Poacher', 2024),
      seed('Masterpeace', 2023),
      seed('1000 Babies', 2024),
      seed('Jai Mahendran', 2024),
      seed("Nagendran's Honeymoons", 2024),
      seed('Manorathangal', 2024),
      seed('Love Under Construction', 2025),
      seed('Soul Stories', 2024),
      seed('Menaka', 2021),
      seed('Uppum Mulakum', 2015),
      seed('Bigg Boss Malayalam', 2018),
      seed('Thera Para', 2018),
      seed('M80 Moosa', 2014),
      seed('Marimayam', 2011)
    ]
  },
  Telugu: {
    series: [
      seed('Dhootha', 2023),
      seed('Rana Naidu', 2023),
      seed('Save the Tigers', 2023),
      seed("90's - A Middle Class Biopic", 2024, ['90s - A Middle Class Biopic']),
      seed('Kumari Srimathi', 2023),
      seed('Pitta Kathalu', 2021),
      seed('Locked', 2020),
      seed('Parampara', 2021),
      seed('Jhansi', 2022),
      seed('Mansion 24', 2023),
      seed('Vyavastha', 2023),
      seed('Dayaa', 2023),
      seed('Brinda', 2024),
      seed('Yakshini', 2024),
      seed('Kudi Yedamaithe', 2021),
      seed('3 Roses', 2021),
      seed('Sivarapalli', 2025),
      seed('Bigg Boss Telugu', 2017),
      seed('Vikkatakavi', 2024),
      seed('Harikatha', 2024)
    ]
  },
  Bengali: {
    series: [
      seed('Byomkesh', 2014),
      seed('Eken Babu', 2018),
      seed('Montu Pilot', 2019),
      seed('Tansener Tanpura', 2020),
      seed('Taqdeer', 2020),
      seed('Feluda Pherot', 2020),
      seed('Mandaar', 2021),
      seed('Mohanagar', 2021),
      seed('Karagar', 2022),
      seed('Gora', 2022),
      seed('Kaiser', 2022),
      seed('Indubala Bhaater Hotel', 2023),
      seed('Parnashavarir Shaap', 2023),
      seed('Abar Proloy', 2023),
      seed('Chhotolok', 2023),
      seed('Nikosh Chhaya', 2024),
      seed('Kaantaye Kaantaye', 2024)
    ]
  },
  Urdu: {
    series: [
      seed('Dastaan', 2010),
      seed('Humsafar', 2011),
      seed('Zindagi Gulzar Hai', 2012),
      seed('Pyarey Afzal', 2013),
      seed('Yakeen Ka Safar', 2017),
      seed('Suno Chanda', 2018),
      seed('Mere Paas Tum Ho', 2019),
      seed('Ehd-e-Wafa', 2019),
      seed('Churails', 2020),
      seed('Parizaad', 2021),
      seed('Tere Bin', 2022),
      seed('Kabli Pulao', 2023),
      seed('Ishq Murshid', 2023),
      seed('Barzakh', 2024),
      seed('Kabhi Main Kabhi Tum', 2024),
      seed('Gentleman', 2024),
      seed('Meem Se Mohabbat', 2024),
      seed('DuniyaPur', 2024)
    ]
  },
  Tamil: {
    series: [
      seed('Queen', 2019),
      seed('Auto Shankar', 2019),
      seed('Time Enna Boss', 2020),
      seed('November Story', 2021),
      seed('Suzhal: The Vortex', 2022, ['Suzhal - The Vortex']),
      seed('Vilangu', 2022),
      seed('Vadhandhi: The Fable of Velonie', 2022),
      seed('Ayali', 2023),
      seed('Sweet Kaaram Coffee', 2023),
      seed('Mathagam', 2023),
      seed('Label', 2023),
      seed('Inspector Rishi', 2024),
      seed('Snakes and Ladders', 2024),
      seed('Chutney Sambar', 2024),
      seed('Goli Soda Rising', 2024),
      seed('Thalaimai Seyalagam', 2024),
      seed('Heart Beat', 2024)
    ]
  },
  Indonesian: {
    series: [
      seed('Layangan Putus', 2021),
      seed('Pertaruhan the Series', 2022),
      seed('Mendua', 2022),
      seed('Cigarette Girl', 2023, ['Gadis Kretek']),
      seed('Tira', 2023),
      seed('Teluh Darah', 2023),
      seed('Katarsis', 2023),
      seed('Induk Gajah', 2023),
      seed('Open BO', 2023),
      seed("Joko Anwar's Nightmares and Daydreams", 2024),
      seed('Ratu Adil', 2024),
      seed('Ellyas Pical', 2024),
      seed('Pay Later', 2024)
    ]
  }
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function normTitle(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[·•–—/:.'’`"!?*(),]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titlesMatch(candName, s) {
  const cn = normTitle(candName);
  if (!cn) return false;
  const targets = [s.title, ...(s.aliases || [])];
  for (const t of targets) {
    const tn = normTitle(t);
    if (!tn) continue;
    if (cn === tn || cn.replace(/^(?:the|a|an)\s+/, '') === tn.replace(/^(?:the|a|an)\s+/, '')) return true;
  }
  return false;
}

function parseYear(val) {
  const m = /(\d{4})/.exec(String(val || ''));
  if (!m) return 0;
  const y = Number(m[1]);
  return y >= 1920 && y <= CURRENT_YEAR + 2 ? y : 0;
}

function parseRating(val) {
  const s = String(val ?? '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(s)) return '';
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 10) return '';
  return n.toFixed(1);
}

function parseReleased(releasedRaw, yearStr) {
  const raw = String(releasedRaw || '').trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso) return iso[1];
  return yearStr && /^\d{4}$/.test(yearStr) ? yearStr : '';
}

function extractImdbId(m) {
  if (typeof m?.imdb_id === 'string' && /^tt\d+$/i.test(m.imdb_id.trim())) return m.imdb_id.trim();
  if (typeof m?.id === 'string' && /^tt\d+$/i.test(m.id.trim())) return m.id.trim();
  if (Array.isArray(m?.links)) {
    for (const l of m.links) {
      if (!l || typeof l !== 'object') continue;
      const match = /imdb\.com\/title\/(tt\d+)/i.exec(String(l.url || ''));
      if (match) return match[1];
    }
  }
  return '';
}

export function mapMeta(m, type) {
  if (!m || typeof m !== 'object') return null;
  if (m.id === 'tmdb:no-content') return null;
  const id = extractImdbId(m);
  if (!id || !m.name) return null;
  const name = String(m.name).trim();
  if (!name || POLLUTION_NAME_RE.test(name)) return null;
  const y = parseYear(m.releaseInfo || m.year || m.released);
  if (!y) return null;
  const year = String(y);
  const tmdb = String(m.moviedb_id || (String(m.id || '').startsWith('tmdb:') ? String(m.id).slice(5) : '') || '');
  const released = parseReleased(m.released, year);
  const rating = parseRating(m.imdbRating);
  const poster = String(m.poster || `https://images.metahub.space/poster/small/${id}/img`).trim();
  if (!/^https?:\/\//i.test(poster)) return null;
  return {
    id,
    ...(tmdb ? { tmdb } : {}),
    type,
    name,
    year,
    released,
    rating,
    poster
  };
}

export function sortNewest(list) {
  return [...list].sort(
    (a, b) =>
      (b.released || b.year || '').localeCompare(a.released || a.year || '') ||
      (Number(b.rating) || 0) - (Number(a.rating) || 0) ||
      a.name.localeCompare(b.name)
  );
}

function writeJsonAtomic(outPath, payload) {
  const tmp = `${outPath}.tmp-${process.pid}`;
  writeFileSync(tmp, payload);
  renameSync(tmp, outPath);
}

async function fetchJson(url, timeoutMs = 12_000, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'EasyPlay-feeds/3.3' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) return null;
    } catch {
      /* transient failure */
    }
    if (attempt < retries) await wait(450 * (attempt + 1));
  }
  return null;
}

async function fetchTmdbLangPages(type, lang) {
  const out = [];
  const seen = new Set();
  for (let page = 0; page < MAX_PAGES; page++) {
    const skip = page * PAGE_SIZE;
    const extra = skip > 0 ? `genre=${encodeURIComponent(lang)}&skip=${skip}` : `genre=${encodeURIComponent(lang)}`;
    const url = `${TMDB_ADDON}/catalog/${type}/tmdb.language/${extra}.json`;
    const data = await fetchJson(url, 12_000, 2);
    const metas = Array.isArray(data?.metas) ? data.metas.filter((m) => m && m.id !== 'tmdb:no-content') : [];
    if (!metas.length) break;
    for (const m of metas) {
      const item = mapMeta(m, type);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push({ item, popRank: out.length });
      }
    }
    if (metas.length < PAGE_SIZE) break;
  }
  return out;
}

async function resolveRegionalSeed(type, s) {
  const pickBest = (metas) => {
    const hits = [];
    for (const m of metas) {
      const id = extractImdbId(m);
      if (!id || !m?.name) continue;
      if (POLLUTION_NAME_RE.test(String(m.name))) continue;
      if (!titlesMatch(m.name, s)) continue;
      const y = parseYear(m.releaseInfo || m.year || m.released);
      if (!y || Math.abs(y - s.year) > 1) continue;
      hits.push({ id, m, diff: Math.abs(y - s.year) });
    }
    hits.sort((a, b) => a.diff - b.diff);
    return hits[0] || null;
  };

  let hit = null;
  const cSearch = await fetchJson(`${CINEMETA}/catalog/${type}/top/search=${encodeURIComponent(s.title)}.json`, 10_000, 1);
  if (Array.isArray(cSearch?.metas)) hit = pickBest(cSearch.metas);

  if (!hit) {
    const tSearch = await fetchJson(`${TMDB_ADDON}/catalog/${type}/tmdb.search/search=${encodeURIComponent(s.title)}.json`, 10_000, 1);
    if (Array.isArray(tSearch?.metas)) hit = pickBest(tSearch.metas);
  }
  if (!hit) return null;

  const full = await fetchJson(`${CINEMETA}/meta/${type}/${hit.id}.json`, 10_000, 1);
  const meta = full?.meta ? { ...hit.m, ...full.meta, id: hit.id, imdb_id: hit.id } : hit.m;
  return mapMeta(meta, type);
}

async function enrichReleasedDates(items, type) {
  const needDate = items.filter((it) => !/^\d{4}-\d{2}-\d{2}$/.test(it.released || ''));
  if (!needDate.length) return;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, needDate.length) }, async () => {
    while (cursor < needDate.length) {
      const it = needDate[cursor++];
      const data = await fetchJson(`${CINEMETA}/meta/${type}/${it.id}.json`, 6_000, 0);
      const rel = parseReleased(data?.meta?.released, '');
      if (rel && /^\d{4}-\d{2}-\d{2}$/.test(rel)) it.released = rel;
      if (!it.rating && data?.meta?.imdbRating) {
        const r = parseRating(data.meta.imdbRating);
        if (r) it.rating = r;
      }
    }
  });
  await Promise.all(workers);
}

/**
 * Split a merged catalog pool into genuinely distinct `new` (recent releases sorted newest-first)
 * and `popular` (highest popularity / rating) arrays.
 */
export function splitNewAndPopular(entries, limit = LIST_LIMIT) {
  if (!entries.length) return { newList: [], popularList: [] };

  // Popular: preserve TMDB popularity order first, then highest-rated supplemented titles
  const popularSorted = [...entries].sort((a, b) => {
    if (a.fromTmdb !== b.fromTmdb) return a.fromTmdb ? -1 : 1;
    if (a.fromTmdb && b.fromTmdb) return a.popRank - b.popRank;
    return (Number(b.item.rating) || 0) - (Number(a.item.rating) || 0) ||
      (b.item.released || b.item.year).localeCompare(a.item.released || a.item.year);
  });
  const popularList = popularSorted.slice(0, limit).map((e) => e.item);

  // New: filter strictly by recent release window (>= currentYear - 3), widening only if sparse
  const allItems = entries.map((e) => e.item);
  let recent = allItems.filter((it) => Number(it.year) >= CURRENT_YEAR - 3);
  if (recent.length < 6) {
    recent = allItems.filter((it) => Number(it.year) >= CURRENT_YEAR - 5);
  }
  if (recent.length < 4) {
    recent = allItems;
  }

  let newList = sortNewest(recent).slice(0, limit);

  // If the entire pool is small and all recent, differentiate `new` (strictly newest window)
  // vs `popular` (top-rated/popular) so identical sets are avoided whenever possible.
  const popSet = new Set(popularList.map((x) => x.id));
  const sameSet = newList.length === popSet.size && newList.every((x) => popSet.has(x.id));
  if (sameSet && newList.length > 6) {
    const strictRecent = newList.filter((it) => Number(it.year) >= CURRENT_YEAR - 2);
    if (strictRecent.length >= 4 && strictRecent.length < newList.length) {
      newList = strictRecent;
    } else {
      newList = newList.slice(0, Math.max(5, Math.floor(newList.length * 0.75)));
    }
  }

  return { newList, popularList };
}

async function buildLangType(type, lang) {
  const tmdbEntries = await fetchTmdbLangPages(type, lang);
  const entries = tmdbEntries.map((e) => ({ ...e, fromTmdb: true }));
  const seen = new Set(entries.map((e) => e.item.id));

  const seeds = REGIONAL_SEEDS[lang]?.[type] || [];
  if (seeds.length) {
    let cursor = 0;
    const resolved = [];
    const workers = Array.from({ length: Math.min(6, seeds.length) }, async () => {
      while (cursor < seeds.length) {
        const s = seeds[cursor++];
        const item = await resolveRegionalSeed(type, s);
        if (item) resolved.push(item);
      }
    });
    await Promise.all(workers);
    for (const item of resolved) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        entries.push({ item, popRank: entries.length + 1000, fromTmdb: false });
      }
    }
  }

  // Enrich exact ISO release dates (YYYY-MM-DD) for recent titles before final newest-first sorting
  const recentCandidates = entries
    .map((e) => e.item)
    .filter((it) => Number(it.year) >= CURRENT_YEAR - 3);
  await enrichReleasedDates(recentCandidates.slice(0, 30), type);

  const { newList, popularList } = splitNewAndPopular(entries, LIST_LIMIT);
  // Also enrich exact ISO dates for any remaining popular items lacking YYYY-MM-DD
  await enrichReleasedDates(popularList, type);

  return { new: newList, popular: popularList, poolSize: entries.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  mkdirSync(OUT_DIR, { recursive: true });
  const names = process.argv.slice(2).length ? process.argv.slice(2) : LANGUAGES;
  let updatedCount = 0;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, names.length) }, async () => {
    while (cursor < names.length) {
      const name = names[cursor++];
      const [movie, series] = await Promise.all([
        buildLangType('movie', name),
        buildLangType('series', name)
      ]);
      if (!movie.popular.length && !series.popular.length) continue;
      const outFile = join(OUT_DIR, `${name}.json`);
      const payload = {
        updated: Math.floor(Date.now() / 1000),
        movie: { new: movie.new, popular: movie.popular },
        series: { new: series.new, popular: series.popular }
      };
      writeJsonAtomic(outFile, JSON.stringify(payload) + '\n');
      updatedCount += 1;
      console.log(
        `${name}: movie(new=${movie.new.length}, pop=${movie.popular.length}, pool=${movie.poolSize}) ` +
        `series(new=${series.new.length}, pop=${series.popular.length}, pool=${series.poolSize})`
      );
    }
  });
  await Promise.all(workers);
  console.log(`refreshed ${updatedCount} language feed(s) (keyless)`);
}
