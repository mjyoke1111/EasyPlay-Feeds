/**
 * Self-reliant easyPLAY live sports events generator.
 * Builds feeds/events.json directly from Matchora's public schedule API + CricHD.
 *
 * Usage:
 *   node scripts/feeds/events.mjs [out.json]
 */
import { renameSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MATCHORA = 'https://matchora.st/api/v1/schedule?watchable=1';
const CRICHD = 'https://crichd.at/';
const MIN_EVENTS = 5;

const HOURS = {
  Soccer: 2,
  'Ice Hockey': 2.75,
  Basketball: 2.5,
  'American Football': 3.5,
  Cricket: 4,
  Rugby: 2,
  Snooker: 4,
  Motorsport: 3,
  Fighting: 4,
  Darts: 4,
  Baseball: 3.5,
  Tennis: 3
};

export const FAVORITES = {
  IN: ['Cricket'],
  PK: ['Cricket'],
  BD: ['Cricket'],
  LK: ['Cricket'],
  NP: ['Cricket'],
  AF: ['Cricket'],
  AU: ['Cricket', 'Rugby'],
  NZ: ['Rugby', 'Cricket'],
  ZA: ['Rugby', 'Cricket'],
  US: ['American Football', 'Basketball', 'Baseball', 'Ice Hockey'],
  CA: ['Ice Hockey', 'Basketball', 'American Football']
};

const country = (flag) => {
  const c = [...String(flag || '')].map((x) => x.codePointAt(0) - 0x1f1e6);
  return c.length === 2 && c.every((n) => n >= 0 && n < 26) ? String.fromCharCode(65 + c[0], 65 + c[1]) : '';
};

const decodeHtml = (s) =>
  String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

export function parseMatchora(json, now) {
  const out = [];
  for (const e of json?.events || []) {
    if (!e.home || !e.kickoff || !e.page_url || e.finished) continue;
    const end = e.kickoff + Math.round((HOURS[e.sport] || 3) * 3600);
    const countries = [...new Set((e.channels || []).map((c) => country(c.flag)).filter(Boolean))].sort();
    out.push({
      title: e.away ? `${e.home} vs ${e.away}` : e.home,
      league: e.league || '',
      sport: e.sport || '',
      start: e.kickoff,
      end: e.live ? Math.max(end, now + 1800) : end,
      logos: [e.home_badge, e.away_badge].filter(Boolean),
      popularity: Number(e.viewers || 0),
      countries,
      links: [{ name: 'Matchora', url: e.page_url }]
    });
  }
  return out;
}

const keyOf = (e) =>
  e.title
    .toLowerCase()
    .replace(/\b(cricket|fc|cf|women|men)\b/g, '')
    .split(/\s+vs\.?\s+/)
    .map((t) => t.replace(/[^a-z0-9]+/g, ' ').trim())
    .sort()
    .join('|');

export function mergeEvents(...lists) {
  const out = [];
  for (const e of lists.flat()) {
    const same = out.find(
      (o) =>
        o.sport === e.sport &&
        keyOf(o) === keyOf(e) &&
        (Math.abs(o.start - e.start) < 3 * 3600 || (e.start <= o.start && o.start < e.end))
    );
    if (!same) {
      out.push({ ...e, links: [...e.links] });
      continue;
    }
    for (const l of e.links) if (!same.links.some((x) => x.url === l.url)) same.links.push(l);
    if (!same.logos.length) same.logos = e.logos;
    same.popularity = Math.max(same.popularity, e.popularity);
    same.countries = [...new Set([...same.countries, ...e.countries])].sort();
  }
  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}

const PLAYS = /(^|\.)trend8\.st$/;

const safeUrl = (raw, base) => {
  try {
    return new URL(decodeHtml(raw), base).href;
  } catch {
    return '';
  }
};

function parseCricHdList(html, base = CRICHD) {
  const out = [];
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*class="[^"]*match[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const matchUrl = safeUrl(m[1], base);
    if (!matchUrl) continue;
    const chunk = m[2];
    const teams = [...chunk.matchAll(/<img[^>]+src="([^"]+)"[^>]*alt="([^"]+)"/gi)].map((t) => ({
      logo: safeUrl(t[1], base),
      name: decodeHtml(t[2])
    }));
    const ts = Number((chunk.match(/data-(?:time|start|kickoff)="(\d{9,13})"/) || [])[1] || 0);
    if (teams.length < 2 || !ts) continue;
    const start = ts > 1e11 ? Math.floor(ts / 1000) : ts;
    out.push({
      title: teams.map((s) => s.name).join(' vs '),
      league: '',
      sport: 'Cricket',
      start,
      end: start + 4 * 3600,
      logos: teams.map((s) => s.logo).filter(Boolean),
      popularity: 0,
      countries: [],
      links: [{ name: 'CricHD', url: matchUrl }]
    });
  }
  return out;
}

function parseCricHdStreams(html) {
  const out = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
      decodeHtml(c[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
    );
    const src = (row[1].match(/<a href="[^"]*[?&]src=([^"]+)"/i) || [])[1];
    if (!src || cells.length < 2) continue;
    let url;
    try {
      url = new URL(decodeURIComponent(decodeHtml(src)));
    } catch {
      continue;
    }
    if (!PLAYS.test(url.hostname) || out.some((l) => l.url === url.href)) continue;
    out.push({ name: `CricHD: ${cells[1] || 'Stream'}`, url: url.href });
  }
  return out;
}

function writeJsonAtomic(outPath, payload) {
  const tmp = `${outPath}.tmp-${process.pid}`;
  writeFileSync(tmp, payload);
  renameSync(tmp, outPath);
}

async function fetchText(url) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'EasyPlay-feeds/3.2 (https://github.com/mjyoke1111/EasyPlay-Feeds)' },
        signal: AbortSignal.timeout(25_000)
      });
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return await r.text();
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = process.argv[2] || join(ROOT, 'feeds', 'events.json');
  const now = Math.floor(Date.now() / 1000);
  const lists = await Promise.all(
    [
      fetchText(MATCHORA).then((t) => parseMatchora(JSON.parse(t), now)),
      fetchText(CRICHD).then(async (t) => {
        const candidates = parseCricHdList(t);
        const list = [];
        let cursor = 0;
        const workers = Array.from({ length: Math.min(4, candidates.length) }, async () => {
          while (cursor < candidates.length) {
            const e = candidates[cursor++];
            e.links = await fetchText(e.links[0].url).then(parseCricHdStreams, () => []);
            if (e.links.length) list.push(e);
          }
        });
        await Promise.all(workers);
        return list;
      })
    ].map((p) =>
      p.catch((e) => {
        console.error(String(e));
        return [];
      })
    )
  );
  const events = mergeEvents(...lists).filter((e) => e.end > now);
  if (events.length < MIN_EVENTS) {
    console.error(`only ${events.length} events found, keeping previous file`);
    process.exit(1);
  }
  writeJsonAtomic(out, JSON.stringify({ updated: now, favorites: FAVORITES, events }) + '\n');
  console.log(`${events.length} events (${lists.map((l) => l.length).join(' + ')}) -> ${out}`);
}
