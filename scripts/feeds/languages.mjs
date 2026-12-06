/**
 * Self-reliant, 100% KEYLESS Easy Play language rankings generator.
 * Builds feeds/languages/<Name>.json from the public keyless TMDB Stremio catalog
 * addon (tmdb.elfhosted.com) — requires ZERO personal API keys.
 *
 * Usage:
 *   node scripts/feeds/languages.mjs [Name ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = join(ROOT, 'feeds', 'languages');
const TMDB_ADDON = 'https://tmdb.elfhosted.com';

export const LANGUAGES = [
  'Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Bengali',
  'Marathi', 'Punjabi', 'Urdu', 'Japanese', 'Korean', 'Mandarin',
  'Thai', 'Indonesian', 'Turkish', 'Arabic', 'Russian', 'German',
  'French', 'Italian', 'Spanish', 'Portuguese', 'English'
];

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
  const id = extractImdbId(m);
  if (!id || !m.name) return null;
  const tmdb = String(m.moviedb_id || (String(m.id || '').startsWith('tmdb:') ? String(m.id).slice(5) : '') || '');
  const released = typeof m.released === 'string' ? m.released : '';
  const year = String(m.releaseInfo || m.year || released || '').slice(0, 4);
  return {
    id,
    ...(tmdb ? { tmdb } : {}),
    type,
    name: String(m.name),
    year,
    ...(released ? { released } : {}),
    rating: m.imdbRating ? String(m.imdbRating) : '',
    poster: m.poster ? String(m.poster) : ''
  };
}

export function sortNewest(list) {
  return [...list].sort((a, b) => (b.released || b.year || '').localeCompare(a.released || a.year || ''));
}

async function fetchLangList(type, lang) {
  const extra = `genre=${encodeURIComponent(lang)}`;
  const url = `${TMDB_ADDON}/catalog/${type}/tmdb.language/${extra}.json`;
  try {
    const r = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'EasyPlay-feeds/2.5.2' },
      signal: AbortSignal.timeout(12_000)
    });
    if (!r.ok) return [];
    const data = await r.json();
    const metas = Array.isArray(data.metas) ? data.metas : [];
    const out = [];
    const seen = new Set();
    for (const m of metas) {
      const item = mapMeta(m, type);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  mkdirSync(OUT_DIR, { recursive: true });
  const names = process.argv.slice(2).length ? process.argv.slice(2) : LANGUAGES;
  let updated = 0;
  for (const name of names) {
    const [mPop, sPop] = await Promise.all([
      fetchLangList('movie', name),
      fetchLangList('series', name)
    ]);
    if (!mPop.length && !sPop.length) continue;
    const mNew = sortNewest(mPop);
    const sNew = sortNewest(sPop);
    const outFile = join(OUT_DIR, `${name}.json`);
    writeFileSync(
      outFile,
      JSON.stringify({ movie: { new: mNew, popular: mPop }, series: { new: sNew, popular: sPop } }) + '\n'
    );
    updated += 1;
    console.log(`${name}: ${mPop.length} movies, ${sPop.length} series`);
  }
  console.log(`refreshed ${updated} language feed(s) (keyless)`);
}
