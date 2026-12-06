/**
 * Self-reliant Easy Play brand collections generator (100% keyless fallback via Cinemeta,
 * or full TMDB discover when TMDB_KEY is provided).
 * Builds feeds/collections.json + feeds/brands/<brand>/<movie|series>-<n>.json from feeds/brands.json.
 *
 * Usage:
 *   node scripts/feeds/brands.mjs [out.json] [dir]
 *   TMDB_KEY=... node scripts/feeds/brands.mjs [out.json] [dir]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/w342';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const PER_FILE = 100;
const key = process.env.TMDB_KEY || '';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP = 1000 / 35;
let nextSlot = 0;
async function slot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + GAP;
  if (at > now) await wait(at - now);
}

/** Curated keyless Cinemeta search seeds per brand so every studio/brand & franchise group works with zero API keys. */
const KEYLESS_SEEDS = {
  disney: [
    ['movie', 'The Lion King'], ['movie', 'Frozen'], ['movie', 'Aladdin'], ['movie', 'Beauty and the Beast'],
    ['movie', 'Moana'], ['movie', 'Zootopia'], ['movie', 'Encanto'], ['movie', 'Tangled'], ['movie', 'Mulan'],
    ['movie', 'Pirates of the Caribbean'], ['series', 'The Owl House'], ['series', 'Gravity Falls']
  ],
  pixar: [
    ['movie', 'Toy Story'], ['movie', 'Cars'], ['movie', 'Finding Nemo'], ['movie', 'The Incredibles'],
    ['movie', 'Monsters, Inc'], ['movie', 'Inside Out'], ['movie', 'Ratatouille'], ['movie', 'WALL-E'],
    ['movie', 'Coco'], ['movie', 'Up'], ['movie', 'Soul'], ['movie', 'Lightyear']
  ],
  marvel: [
    ['movie', 'Avengers'], ['movie', 'Iron Man'], ['movie', 'Spider-Man'], ['movie', 'Guardians of the Galaxy'],
    ['movie', 'X-Men'], ['movie', 'Deadpool'], ['movie', 'Black Panther'], ['movie', 'Doctor Strange'],
    ['movie', 'Thor'], ['movie', 'Captain America'], ['series', 'Loki'], ['series', 'WandaVision']
  ],
  starwars: [
    ['movie', 'Star Wars'], ['movie', 'Empire Strikes Back'], ['movie', 'Rogue One'],
    ['series', 'The Mandalorian'], ['series', 'Andor'], ['series', 'Ahsoka'], ['series', 'Obi-Wan Kenobi'],
    ['movie', 'LEGO Star Wars']
  ],
  natgeo: [
    ['movie', 'Free Solo'], ['movie', 'Fire of Love'], ['series', 'Cosmos'], ['series', 'Brain Games'],
    ['series', 'Life Below Zero'], ['series', 'Secrets of the Whales']
  ],
  nickelodeon: [
    ['series', 'Avatar: The Last Airbender'], ['series', 'SpongeBob SquarePants'], ['series', 'The Legend of Korra'],
    ['series', 'Drake & Josh'], ['series', 'iCarly'], ['movie', 'SpongeBob']
  ],
  cartoonnetwork: [
    ['series', 'Adventure Time'], ['series', 'Regular Show'], ['series', 'Ben 10'],
    ['series', 'Samurai Jack'], ['series', 'Teen Titans'], ['series', 'Steven Universe'], ['series', 'Gumball']
  ],
  dreamworks: [
    ['movie', 'Shrek'], ['movie', 'Puss in Boots'], ['movie', 'How to Train Your Dragon'],
    ['movie', 'Kung Fu Panda'], ['movie', 'Madagascar'], ['movie', 'The Wild Robot'],
    ['movie', 'Megamind'], ['movie', 'The Prince of Egypt'], ['movie', 'Trolls'], ['movie', 'The Bad Guys']
  ],
  illumination: [
    ['movie', 'Despicable Me'], ['movie', 'Minions'], ['movie', 'The Super Mario Bros. Movie'],
    ['movie', 'Sing'], ['movie', 'The Secret Life of Pets'], ['movie', 'The Grinch'], ['movie', 'Migration']
  ],
  paramount: [
    ['movie', 'The Godfather'], ['movie', 'Top Gun'], ['movie', 'Mission: Impossible'],
    ['movie', 'Interstellar'], ['movie', 'Transformers'], ['movie', 'A Quiet Place'], ['movie', 'Sonic the Hedgehog']
  ],
  universal: [
    ['movie', 'Jurassic Park'], ['movie', 'Oppenheimer'], ['movie', 'Fast & Furious'],
    ['movie', 'Back to the Future'], ['movie', 'Jaws'], ['movie', 'Gladiator'], ['movie', 'Wicked']
  ],
  warner: [
    ['movie', 'The Dark Knight'], ['movie', 'Inception'], ['movie', 'Dune'],
    ['movie', 'The Matrix'], ['movie', 'Harry Potter'], ['movie', 'The Lord of the Rings'], ['movie', 'Barbie']
  ],
  sony: [
    ['movie', 'Spider-Man: Into the Spider-Verse'], ['movie', 'Jumanji'], ['movie', 'Ghostbusters'],
    ['movie', 'Men in Black'], ['movie', 'Bad Boys'], ['movie', 'Bullet Train'], ['movie', 'Uncharted']
  ],
  fox: [
    ['movie', 'Avatar'], ['movie', 'Alien'], ['movie', 'Die Hard'],
    ['movie', 'Planet of the Apes'], ['movie', 'Fight Club'], ['movie', 'Titanic'], ['movie', 'Ice Age']
  ],
  lionsgate: [
    ['movie', 'John Wick'], ['movie', 'The Hunger Games'], ['movie', 'Knives Out'],
    ['movie', 'La La Land'], ['movie', 'Saw'], ['movie', 'Now You See Me']
  ],
  a24: [
    ['movie', 'Everything Everywhere All at Once'], ['movie', 'Moonlight'], ['movie', 'Midsommar'],
    ['movie', 'Hereditary'], ['movie', 'Ex Machina'], ['movie', 'Past Lives'], ['movie', 'Uncut Gems'], ['movie', 'Civil War']
  ],
  ghibli: [
    ['movie', 'Spirited Away'], ['movie', 'My Neighbor Totoro'], ['movie', "Howl's Moving Castle"],
    ['movie', 'Princess Mononoke'], ['movie', "Kiki's Delivery Service"], ['movie', 'Ponyo'], ['movie', 'The Boy and the Heron']
  ]
};

async function cinemetaSearch(type, q) {
  try {
    const u = `${CINEMETA}/catalog/${type}/top/search=${encodeURIComponent(q)}.json`;
    const r = await fetch(u, { signal: AbortSignal.timeout(12_000) });
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.metas) ? data.metas : [];
  } catch {
    return [];
  }
}

function tagGroups(name, type, yearStr, groups) {
  if (!Array.isArray(groups) || !groups.length) return undefined;
  const tags = [];
  const y = Number(String(yearStr || '').slice(0, 4)) || 0;
  for (const g of groups) {
    if (g.kind && g.kind !== (type === 'series' ? 'tv' : 'movie')) continue;
    if (g.from && y && y < g.from) continue;
    if (g.to && y && y > g.to) continue;
    if (g.match) {
      try {
        if (new RegExp(g.match, 'i').test(name)) tags.push(g.id);
      } catch {}
    } else if (g.to && y && y <= g.to) {
      tags.push(g.id);
    } else if (g.from && y && y >= g.from) {
      tags.push(g.id);
    }
  }
  return tags.length ? tags : undefined;
}

async function buildKeylessBrand(b) {
  const seeds = KEYLESS_SEEDS[b.id] || [['movie', b.name]];
  const seen = new Map();
  const batches = await Promise.all(seeds.map(([kind, q]) => cinemetaSearch(kind, q).then((metas) => ({ kind, metas }))));
  for (const { kind, metas } of batches) {
    for (const m of metas.slice(0, 4)) {
      const id = String(m?.imdb_id || m?.id || '').replace(/:.*$/, '');
      if (!id.startsWith('tt') || !m?.name || seen.has(id)) continue;
      const year = String(m.releaseInfo || m.year || '').slice(0, 4);
      const poster = String(m.poster || `https://images.metahub.space/poster/small/${id}/img`);
      const rating = m.imdbRating ? String(m.imdbRating) : '';
      const tmdb = m.moviedb_id ? String(m.moviedb_id) : '';
      const tags = tagGroups(String(m.name), kind, year, b.groups);
      seen.set(id, {
        id,
        ...(tmdb ? { tmdb } : {}),
        type: kind,
        name: String(m.name),
        year,
        rating,
        poster,
        ...(tags ? { tags } : {})
      });
    }
  }
  const titles = [...seen.values()];
  const groups = (b.groups || [])
    .filter((g) => titles.some((t) => (t.tags || []).includes(g.id)))
    .map((g) => ({ id: g.id, name: g.name }));
  return {
    id: b.id,
    name: b.name,
    color: b.color || '#FFFFFF',
    groups,
    titles
  };
}

export async function tmdb(path, params = {}) {
  if (!key) throw new Error('TMDB_KEY env var is required');
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  const bearer = key.length > 40;
  if (!bearer) u.searchParams.set('api_key', key);
  for (let i = 0; ; i++) {
    await slot();
    try {
      const r = await fetch(u, {
        ...(bearer ? { headers: { Authorization: `Bearer ${key}` } } : {}),
        signal: AbortSignal.timeout(15_000)
      });
      if (r.status === 429 && i < 6) {
        await wait(1200 * (i + 1));
        continue;
      }
      if (!r.ok) throw new Error(`TMDB ${r.status} for ${path}`);
      return r.json();
    } catch (e) {
      if (i >= 4) throw e;
      await wait(600 * (i + 1));
    }
  }
}

export async function discover(kind, params, maxPages = 5) {
  const out = [];
  for (let p = 1; p <= maxPages; p++) {
    const data = await tmdb(`/discover/${kind}`, { ...params, page: p });
    const list = data.results || [];
    if (!list.length) break;
    out.push(...list);
    if (p >= (data.total_pages || 1)) break;
  }
  return out;
}

export async function toTitle(kind, item, knownImdb) {
  const id = String(item.id || '');
  if (!id || !item.poster_path) return null;
  const imdb =
    knownImdb ||
    (await tmdb(`/${kind}/${id}/external_ids`)
      .then((d) => d.imdb_id || '')
      .catch(() => ''));
  if (!imdb || !imdb.startsWith('tt')) return null;
  const date = kind === 'movie' ? item.release_date || '' : item.first_air_date || '';
  return {
    id: imdb,
    tmdb: id,
    type: kind === 'movie' ? 'movie' : 'series',
    name: item.title || item.name || '',
    year: date.slice(0, 4),
    rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
    poster: `${IMG}${item.poster_path}`
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const outPath = process.argv[2] || join(ROOT, 'feeds', 'collections.json');
  const brandsDir = process.argv[3] || join(ROOT, 'feeds', 'brands');
  const spec = JSON.parse(readFileSync(join(ROOT, 'feeds', 'brands.json'), 'utf8'));
  const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : { platforms: {} };
  const platforms = { ...(prev.platforms || {}) };

  for (const [platId, platObj] of Object.entries(spec.platforms || {})) {
    const list = Array.isArray(platObj) ? platObj : (platObj?.brands || []);
    const built = [];
    for (const b of list) {
      let brandOut;
      if (key) {
        const seen = new Map();
        const pages = Math.min(b.pages || 3, 5);
        for (const q of b.queries || []) {
          const kind = q.kind === 'tv' ? 'tv' : 'movie';
          const params = { sort_by: 'popularity.desc' };
          if (q.with_companies) params.with_companies = q.with_companies;
          if (q.with_networks) params.with_networks = q.with_networks;
          const raw = await discover(kind, params, pages);
          for (const r of raw) {
            const t = await toTitle(kind, r);
            if (!t || seen.has(t.id)) continue;
            if (q.match && !new RegExp(q.match, 'i').test(t.name)) continue;
            const tags = tagGroups(t.name, t.type, t.year, b.groups);
            seen.set(t.id, { ...t, ...(tags ? { tags } : {}) });
          }
        }
        const titles = [...seen.values()];
        const groups = (b.groups || [])
          .filter((g) => titles.some((t) => (t.tags || []).includes(g.id)))
          .map((g) => ({ id: g.id, name: g.name }));
        brandOut = { id: b.id, name: b.name, color: b.color || '#FFFFFF', groups, titles };
      } else {
        brandOut = await buildKeylessBrand(b);
      }
      if (!brandOut.titles.length) continue;
      const dir = join(brandsDir, b.id);
      mkdirSync(dir, { recursive: true });
      const movies = brandOut.titles.filter((x) => x.type === 'movie');
      const series = brandOut.titles.filter((x) => x.type === 'series');
      for (const [k, arr] of [['movie', movies], ['series', series]]) {
        for (let i = 0; i < arr.length; i += PER_FILE) {
          writeFileSync(join(dir, `${k}-${i / PER_FILE + 1}.json`), JSON.stringify(arr.slice(i, i + PER_FILE)) + '\n');
        }
      }
      built.push(brandOut);
    }
    if (built.length) platforms[platId] = { brands: built };
  }
  writeFileSync(outPath, JSON.stringify({ updated: Math.floor(Date.now() / 1000), platforms }) + '\n');
  console.log(`wrote ${outPath} (${Object.keys(platforms).length} platforms)`);
}
