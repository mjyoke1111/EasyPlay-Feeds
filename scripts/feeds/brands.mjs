/**
 * Self-reliant Easy Play TMDB brand collections generator.
 * Builds feeds/collections.json + feeds/brands/<brand>/<movie|series>-<n>.json from feeds/brands.json.
 * Requires a free TMDB API key in TMDB_KEY env var.
 *
 * Usage:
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
const MIN = 10;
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
    date,
    rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
    votes: Number(item.vote_count || 0),
    poster: `${IMG}${item.poster_path}`
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!key) {
    console.log('TMDB_KEY not set — skipping brands refresh');
    process.exit(0);
  }
  const outPath = process.argv[2] || join(ROOT, 'feeds', 'collections.json');
  const brandsDir = process.argv[3] || join(ROOT, 'feeds', 'brands');
  const spec = JSON.parse(readFileSync(join(ROOT, 'feeds', 'brands.json'), 'utf8'));
  const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : { platforms: {} };
  const platforms = { ...(prev.platforms || {}) };

  for (const [platId, list] of Object.entries(spec.platforms || {})) {
    const built = [];
    for (const b of list) {
      const seen = new Map();
      const pages = Math.min(b.pages || 5, 10);
      for (const kind of ['movie', 'tv']) {
        const params = { sort_by: 'popularity.desc' };
        if (b.companies?.length) params.with_companies = b.companies.join('|');
        if (kind === 'tv' && b.networks?.length) params.with_networks = b.networks.join('|');
        if (!params.with_companies && !params.with_networks) continue;
        const raw = await discover(kind, params, pages);
        for (const r of raw) {
          const t = await toTitle(kind, r);
          if (t && !seen.has(t.id)) seen.set(t.id, t);
        }
      }
      const all = [...seen.values()];
      if (all.length < MIN) continue;
      const movies = all.filter((x) => x.type === 'movie');
      const series = all.filter((x) => x.type === 'series');
      const dir = join(brandsDir, b.id);
      mkdirSync(dir, { recursive: true });
      for (const [k, arr] of [
        ['movie', movies],
        ['series', series]
      ]) {
        for (let i = 0; i < arr.length; i += PER_FILE) {
          writeFileSync(join(dir, `${k}-${i / PER_FILE + 1}.json`), JSON.stringify(arr.slice(i, i + PER_FILE)) + '\n');
        }
      }
      built.push({
        id: b.id,
        name: b.name,
        total: all.length,
        popular: all.slice(0, 20),
        new: [...all].sort((a, z) => (z.date || '').localeCompare(a.date || '')).slice(0, 20),
        top: [...all].filter((x) => x.votes >= 50).sort((a, z) => Number(z.rating) - Number(a.rating)).slice(0, 20)
      });
    }
    if (built.length) platforms[platId] = built;
  }
  writeFileSync(outPath, JSON.stringify({ updated: Math.floor(Date.now() / 1000), platforms }) + '\n');
  console.log(`wrote ${outPath}`);
}
