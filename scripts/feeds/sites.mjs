/**
 * Self-reliant easyPLAY sites generator.
 * Builds feeds/sites.json directly from FMHY public markdown lists + feeds/extra.json,
 * with optional parallel HTTP/Cloudflare health probing (--probe) so dead/challenged
 * domains are automatically demoted before users ever hit them.
 *
 * Usage:
 *   node scripts/feeds/sites.mjs [out.json] [--probe]
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LISTS = 'https://raw.githubusercontent.com/fmhy/edit/main/docs';
const MIN_SITES = 50;

const ENTRY = /^\*\s*(⭐|🌟|🌐)?\s*(?:\*\*)?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?:\*\*)?(.*)$/u;
const ANY_LINK = /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g;
const LINK = /\[[^\]]*\]\([^)]*\)/g;
const INTERNAL =
  /^https?:\/\/(?:www\.)?(?:reddit\.com\/r\/freemediaheckyeah|fmhy\.|rentry\.(?:co|org)\/fmhy|github\.com|raw\.githubusercontent\.com|gist\.github\.com|t\.me\/|discord\.gg)/i;
const heading = (line) => line.replace(/^[#\s►▷]+/u, '').trim();

export const ROWS = ['movies', 'tv', 'sports', 'anime', 'live', 'more'];
const SPORT = /(sport|football|motorsport|mma|wrestling|boxing|basketball|baseball|live event)/;

export function rowsOf(section, tags) {
  const out = [];
  const add = (r) => {
    if (!out.includes(r)) out.push(r);
  };
  switch (section) {
    case 'Anime Streaming':
      return ['anime'];
    case 'Live Sports':
    case 'Sports Replays':
      return ['sports'];
    case 'Stream Lounges':
    case 'Specialty Streaming':
      return ['more'];
    case 'Live TV':
      out.push('live');
      for (const t of tags) if (SPORT.test(t.toLowerCase())) add('sports');
      return out;
    case 'Cartoon Streaming':
    case 'Drama Streaming':
    case 'TV Streaming':
      out.push('tv');
      break;
    case 'Stream Aggregators':
    case 'P-Stream Forks':
    case 'Dedicated-Server':
    case 'Multi-Server':
    case 'Video Streaming':
    case 'Free w/ Ads':
    case 'Classics / Public Domain':
    case 'Film Archives':
      break;
    default:
      return [];
  }
  const low = tags.map((t) => t.toLowerCase());
  if (!out.length || low.some((t) => /\bmovies?\b/.test(t))) add('movies');
  if (low.some((t) => /\b(tv|shows?|series|drama|cartoon)\b/.test(t)) || !low.some((t) => /\bmovies?\b/.test(t))) add('tv');
  if (low.some((t) => /\banime\b/.test(t))) add('anime');
  if (low.some((t) => /\blive\b/.test(t))) add('live');
  if (low.some((t) => SPORT.test(t))) add('sports');
  return out;
}

export function parseSiteLine(line, group) {
  const m = ENTRY.exec(line.trim());
  if (!m || INTERNAL.test(m[3])) return null;
  const index = m[1] === '🌐';
  const rest = m[4];
  const dash = rest.indexOf(' - ');
  const head = dash >= 0 ? rest.slice(0, dash) : rest;
  const tail = dash >= 0 ? rest.slice(dash + 3) : '';
  const mirrors = [...head.matchAll(ANY_LINK)].map((x) => x[1]).filter((u) => !INTERNAL.test(u) && u !== m[3]);
  const tags = tail
    .replace(LINK, '')
    .split('/')
    .map((t) => t.replace(/[*_`]/g, '').trim())
    .filter((t) => t && t !== ',' && t !== '↪️');
  return {
    name: m[2].replace(/[\u2060\u200b]/g, '').trim(),
    url: m[3],
    mirrors,
    tags,
    group,
    pick: Boolean(m[1]) && !index,
    index
  };
}

function loadDeeplinkStats() {
  const dlPath = join(ROOT, 'feeds', 'deeplinks.json');
  const map = new Map();
  if (!existsSync(dlPath)) return map;
  try {
    const raw = JSON.parse(readFileSync(dlPath, 'utf8'));
    for (const [host, v] of Object.entries(raw)) {
      if (host.startsWith('@') || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      map.set(host.replace(/^www\./, '').toLowerCase(), v);
    }
  } catch { /* ignore invalid deeplinks */ }
  return map;
}

function hostOfUrl(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function annotateDeeplinksMeta(rows, languages = {}) {
  const dlMap = loadDeeplinkStats();
  if (!dlMap.size) return;
  const applyMeta = (list) => {
    for (const s of list) {
      let best = null;
      for (const u of [s.url, ...(s.mirrors || [])]) {
        const meta = dlMap.get(hostOfUrl(u));
        if (meta && (!best || (meta.score || 0) > (best.score || 0))) best = meta;
      }
      if (!best) continue;
      if (best.directExtract) s.directExtract = true;
      if (best.stable) s.stable = true;
      if (typeof best.score === 'number') s.score = best.score;
      if (typeof best.avgMs === 'number' && best.avgMs > 0) s.avgMs = best.avgMs;
      if (typeof best.catalogCoverage === 'number') s.catalogCoverage = best.catalogCoverage;
      if (typeof best.maxHeight === 'number' && best.maxHeight > 0) {
        s.maxHeight = best.maxHeight >= 1600 && best.maxHeight < 2160 ? 2160 : best.maxHeight;
        if (best.maxHeight < 1600 && Array.isArray(s.tags)) {
          s.tags = s.tags.filter((t) => !/\b4k\b/i.test(String(t)));
        }
      } else if (best.directExtract === false && best.catalogCoverage === 0 && Array.isArray(s.tags)) {
        s.tags = s.tags.filter((t) => !/\b4k\b/i.test(String(t)));
      }
      if (best.dead && !s.health) s.health = 'dead';
      else if (best.cloudflare && !best.directExtract && !s.health) s.health = 'challenged';
    }
    return orderSites(list);
  };
  for (const r of Object.keys(rows)) rows[r] = applyMeta(rows[r]);
  for (const l of Object.keys(languages)) languages[l] = applyMeta(languages[l]);
}

function orderSites(list) {
  const rank = (s) => {
    const deadPenalty = s.health === 'dead' ? 30 : s.health === 'challenged' ? 12 : 0;
    const base = s.pick ? 0 : s.index ? 2 : 1;
    const liveBonus = s.health === 'ok' ? -0.5 : 0;
    const directBonus = s.directExtract ? -2.0 : 0;
    const uhdBonus =
      typeof s.maxHeight === 'number' && s.maxHeight >= 1600
        ? -3.5
        : typeof s.maxHeight === 'number' && s.maxHeight >= 1080
          ? -0.8
          : 0;
    const stableBonus = s.stable ? -0.8 : 0;
    const scoreBonus = typeof s.score === 'number' && s.score > 0 ? -(s.score / 1000) : 0;
    return deadPenalty + base + liveBonus + directBonus + uhdBonus + stableBonus + scoreBonus;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function parseRows(md) {
  const out = Object.fromEntries(ROWS.map((r) => [r, []]));
  let section = '';
  for (const line of md.split('\n')) {
    if (line.startsWith('#')) {
      section = heading(line);
      continue;
    }
    const s = parseSiteLine(line, section);
    if (!s) continue;
    for (const r of rowsOf(section, s.tags)) {
      if (!out[r].some((x) => x.url === s.url)) out[r].push(s);
    }
  }
  for (const r of ROWS) out[r] = orderSites(out[r]);
  return out;
}

export function parseLanguages(md) {
  const out = {};
  let lang = null;
  let streaming = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('# ')) {
      lang = heading(line).split(' / ')[0].trim();
      streaming = false;
    } else if (line.startsWith('#')) {
      streaming = heading(line).toLowerCase().startsWith('streaming');
    } else if (lang && streaming) {
      const s = parseSiteLine(line, lang);
      if (!s) continue;
      (out[lang] ||= []);
      if (!out[lang].some((x) => x.url === s.url)) out[lang].push(s);
    }
  }
  for (const l of Object.keys(out)) out[l] = orderSites(out[l]);
  return out;
}

export function applyExtra(rows, extra) {
  const host = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      return '';
    }
  };
  const gone = new Set(((extra && extra.remove) || []).map((h) => h.replace(/^www\./, '').toLowerCase()));
  if (gone.size) {
    for (const r of Object.keys(rows)) {
      rows[r] = rows[r].filter((s) => ![s.url, ...(s.mirrors || [])].some((u) => gone.has(host(u))));
    }
  }
  for (const [r, sites] of Object.entries((extra && extra.rows) || {})) {
    if (!rows[r]) continue;
    for (const x of sites) {
      const i = rows[r].findIndex((s) => s.url === x.url);
      const site = {
        name: x.name,
        url: x.url,
        mirrors: [],
        tags: [],
        group: '',
        pick: false,
        index: false,
        ...(i >= 0 ? rows[r][i] : {}),
        ...x
      };
      if (i >= 0) rows[r].splice(i, 1);
      rows[r].unshift(site);
    }
    rows[r] = orderSites(rows[r]);
  }
  return rows;
}

async function readTextHead(res, maxBytes = 12_000) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    return res.text().then((t) => t.slice(0, maxBytes)).catch(() => '');
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const take = value.length > maxBytes - total ? value.subarray(0, maxBytes - total) : value;
      chunks.push(take);
      total += take.length;
    }
  } catch {
    /* return partial body */
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

async function probeSiteHealth(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        accept: 'text/html,*/*'
      },
      signal: AbortSignal.timeout(4500)
    });
    const text = await readTextHead(r, 12_000);
    const low = text.toLowerCase();
    const challenged =
      /<title[^>]*>[^<]*(?:just a moment|attention required|verify you are human|checking your browser|ddos-guard)/i.test(low) ||
      /(?:cf-challenge|challenge-form|cf-browser-verification)/i.test(low);
    if (challenged) return { health: 'challenged', ms: Date.now() - t0 };
    if (r.status >= 200 && r.status < 400) return { health: 'ok', ms: Date.now() - t0 };
    if (r.status === 403 || r.status === 503) return { health: 'challenged', ms: Date.now() - t0 };
    return { health: 'dead', ms: Date.now() - t0 };
  } catch {
    return { health: 'dead', ms: Date.now() - t0 };
  }
}

async function annotateHealth(rows, maxHosts = 60, concurrency = 10) {
  const targets = [];
  const seen = new Set();
  const probeRows = ['movies', 'tv', 'anime', 'sports'].map((r) => (rows[r] || []).filter((s) => !s.index));
  const maxLen = Math.max(0, ...probeRows.map((list) => list.length));
  for (let i = 0; i < maxLen && targets.length < maxHosts; i++) {
    for (const list of probeRows) {
      const s = list[i];
      if (!s || seen.has(s.url)) continue;
      seen.add(s.url);
      targets.push(s.url);
      if (targets.length >= maxHosts) break;
    }
  }
  const results = new Map();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
      while (cursor < targets.length) {
        const u = targets[cursor++];
        results.set(u, await probeSiteHealth(u));
      }
    })
  );
  for (const r of ROWS) {
    for (const s of rows[r]) {
      const h = results.get(s.url);
      if (!h) continue;
      s.health = h.health;
      if (h.health === 'ok' && h.ms < 2500) s.stable = true;
    }
    rows[r] = orderSites(rows[r]);
  }
  return results;
}

function writeJsonAtomic(outPath, payload) {
  const tmp = `${outPath}.tmp-${process.pid}`;
  writeFileSync(tmp, payload);
  renameSync(tmp, outPath);
}

async function fetchText(page, mustContain) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${LISTS}/${page}`, {
        headers: { 'user-agent': 'EasyPlay-feeds/3.2' },
        signal: AbortSignal.timeout(20_000)
      });
      const text = r.ok ? await r.text() : '';
      if (!text.includes(mustContain)) throw new Error(`${page}: unexpected content (HTTP ${r.status})`);
      return text;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((res) => setTimeout(res, 750 * (attempt + 1)));
    }
  }
  throw lastErr;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const doProbe = args.includes('--probe');
  const out = args.find((a) => !a.startsWith('-')) || join(ROOT, 'feeds', 'sites.json');
  const extraPath = join(ROOT, 'feeds', 'extra.json');
  const extra = existsSync(extraPath) ? JSON.parse(readFileSync(extraPath, 'utf8')) : null;
  const [videoMd, nonEnMd] = await Promise.all([
    fetchText('video.md', 'Streaming Sites'),
    fetchText('non-english.md', '► ')
  ]);
  const rows = applyExtra(parseRows(videoMd), extra);
  const languages = parseLanguages(nonEnMd);
  if (doProbe) {
    const probed = await annotateHealth(rows);
    const okCount = [...probed.values()].filter((v) => v.health === 'ok').length;
    console.log(`probed ${probed.size} hosts (${okCount} healthy)`);
  }
  annotateDeeplinksMeta(rows, languages);
  const count = new Set(Object.values(rows).flat().map((s) => s.url)).size;
  if (count < MIN_SITES) {
    console.error(`only ${count} sites found, keeping previous file`);
    process.exit(1);
  }
  writeJsonAtomic(out, JSON.stringify({ updated: Math.floor(Date.now() / 1000), rows, languages }) + '\n');
  console.log(`${out}: ${count} sites in rows, ${Object.keys(languages).length} languages`);
}
