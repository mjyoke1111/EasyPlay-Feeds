/**
 * Self-reliant easyPLAY deeplink site benchmarker & ranker.
 *
 * Benchmarks every host in feeds/deeplinks.json in two stages:
 *   1. Fast HTTP/HTML probe across all hosts (DNS/TLS reachability, parked domain detection,
 *      Cloudflare challenge detection, TTFB latency, and catalog/template coverage).
 *   2. Real Chromium headless extraction (--playwright) across canonical test fixtures
 *      covering recent movies, classic movies, TV S1E1 episodes, and anime S1E1 episodes.
 *      Validates extracted media streams (#EXTM3U / <MPD / video/* / DOM <video>), measures
 *      time-to-first-playable-stream and peak resolution (4K/1080p/720p), and reorders
 *      feeds/deeplinks.json strictly from fastest + most reliable + broadest catalog down.
 *
 * Usage:
 *   node scripts/feeds/deeplinks.mjs [feeds/deeplinks.json] [--playwright] [--limit=N] [--out=path]
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

try { setDefaultResultOrder('ipv4first'); } catch {}
try { setDefaultAutoSelectFamilyAttemptTimeout(3000); } catch {}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_FILE = join(ROOT, 'feeds', 'deeplinks.json');

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

const CF_CHALLENGE_RE =
  /(cf-mitigated|just a moment\.\.\.|checking your browser|\/cdn-cgi\/challenge-platform|attention required!\s*\|\s*cloudflare|ddos-guard|enable javascript and cookies to continue)/i;

const PARKED_RE =
  /(sedoparking|hugedomains|domain is for sale|buy this domain|afternic|parkingcrew|bodis\.com|dan\.com\/buy|godaddy\.com\/domainsearch|this domain has expired|expired domain)/i;

const SOFT_404_RE =
  /(404\s*(not found|error|page)|page\s*(not found|doesn'?t exist)|nothing was found|video\s*(not found|removed|unavailable))/i;

const MEDIA_URL_RE =
  /(\.(m3u8|mpd|mp4|webm|m4v)(\?|#|$)|m3u8-proxy|hls-proxy|\/hls\/|%2em3u8|%2empd|\/master\.txt|\/playlist\.txt|\/index\.txt|format=m3u8|type=hls|mime=video)/i;

const NOISE_URL_RE =
  /(google-analytics|googletagmanager|doubleclick|googlesyndication|adservice|popads|popcash|exoclick|histats|yandex\.ru\/metrika|facebook\.net|clarity\.ms|\.(png|jpg|jpeg|gif|webp|svg|woff2?|ttf|css)(\?|$))/i;

const CANONICAL_PROBES = [
  { key: 'recentMovie', kind: 'movie', tmdb: '693134', imdb: 'tt15239678', label: 'Dune Part Two (2024)' },
  { key: 'classicMovie', kind: 'movie', tmdb: '603', imdb: 'tt0133093', label: 'The Matrix (1999)' },
  { key: 'tvEpisode', kind: 'episode', tmdb: '1396', imdb: 'tt0903747', season: '1', episode: '1', label: 'Breaking Bad S1E1' },
  { key: 'animeEpisode', kind: 'anime', tmdb: '1429', imdb: 'tt2560140', anilist: '16498', mal: '16498', season: '1', episode: '1', audio: 'sub', label: 'Attack on Titan S1E1' }
];

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

export function buildProbeUrl(host, tpl, probe) {
  let rawPath = '';
  if (probe.kind === 'movie') rawPath = typeof tpl.movie === 'string' ? tpl.movie : '';
  else if (probe.kind === 'episode') rawPath = typeof tpl.episode === 'string' ? tpl.episode : (typeof tpl.tv === 'string' ? tpl.tv : '');
  else if (probe.kind === 'anime') rawPath = typeof tpl.anime === 'string' ? tpl.anime : '';

  if (!rawPath) return null;

  const audioMap = tpl.audio && typeof tpl.audio === 'object' ? tpl.audio : null;
  const audioVal = (audioMap && typeof audioMap.sub === 'string' && audioMap.sub) || probe.audio || 'sub';

  const replaced = rawPath
    .replaceAll('{tmdb}', probe.tmdb || '')
    .replaceAll('{imdb}', probe.imdb || '')
    .replaceAll('{season}', probe.season || '1')
    .replaceAll('{episode}', probe.episode || '1')
    .replaceAll('{anilist}', probe.anilist || '')
    .replaceAll('{mal}', probe.mal || '')
    .replaceAll('{audio}', audioVal);

  if (/\{[^}]+\}/.test(replaced)) return null;
  if (/^https?:\/\//i.test(replaced)) return replaced;
  const cleanHost = host.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const cleanPath = replaced.startsWith('/') ? replaced : `/${replaced}`;
  return `https://${cleanHost}${cleanPath}`;
}

async function readHead(res, maxBytes = 48_000) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    return (await res.text().catch(() => '')).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } catch { /* truncated read acceptable */ }
  try { await reader.cancel(); } catch {}
  return Buffer.concat(chunks).toString('utf8').slice(0, maxBytes);
}

async function fetchSnippet(url, headers = {}, timeoutMs = 5500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'user-agent': CHROME_UA,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9',
        ...headers
      }
    });
    const text = await readHead(res);
    const ms = Math.round(performance.now() - t0);
    return {
      ok: res.ok,
      status: res.status,
      url: res.url || url,
      contentType: (res.headers.get('content-type') || '').toLowerCase(),
      cfMitigated: res.headers.get('cf-mitigated') || '',
      ms,
      text
    };
  } catch (err) {
    return { ok: false, status: 0, url, contentType: '', cfMitigated: '', ms: Math.round(performance.now() - t0), text: '', error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeVideoHeight(width, height) {
  const w = Number.isFinite(width) && width > 0 ? width : 0;
  const h = Number.isFinite(height) && height > 0 ? height : 0;
  if (w >= 3800 || h >= 2100) return 2160;
  if (w >= 2500 || h >= 1400) return 1440;
  if (w >= 1900 || h >= 1060) return 1080;
  if (w >= 1260 || h >= 700) return 720;
  if (h >= 460) return 480;
  return h > 0 ? h : 0;
}

const MODERN_4K_CODEC_RE = /(?:hev1|hvc1|av01|vp09)/i;

function inferHeightFromBandwidth(bw, modernCodec) {
  if (!Number.isFinite(bw) || bw <= 0) return 0;
  if (bw >= (modernCodec ? 5_500_000 : 9_000_000)) return 2160;
  if (bw >= (modernCodec ? 3_800_000 : 6_000_000)) return 1440;
  if (bw >= 2_500_000) return 1080;
  if (bw >= 1_000_000) return 720;
  return 480;
}

export function parseMaxResolution(playlistText, fallbackHeight = 0) {
  let maxH = fallbackHeight || 0;
  if (typeof playlistText !== 'string' || !playlistText) return maxH;

  // HLS #EXT-X-STREAM-INF lines: capture both WxH and fall back to bitrate+codec when RESOLUTION is omitted.
  const lines = playlistText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!/^#EXT-X-STREAM-INF:/i.test(line)) continue;
    const resMatch = /RESOLUTION\s*=\s*"?(\d{3,4})\s*[xX]\s*(\d{3,4})"?/i.exec(line);
    if (resMatch) {
      const h = normalizeVideoHeight(Number(resMatch[1]), Number(resMatch[2]));
      if (h > maxH && h <= 4320) maxH = h;
      continue;
    }
    const peakBw = Number(/(?:^|,\s*)BANDWIDTH\s*=\s*(\d+)/i.exec(line)?.[1] ?? 0);
    const avgBw = Number(/(?:^|,\s*)AVERAGE-BANDWIDTH\s*=\s*(\d+)/i.exec(line)?.[1] ?? 0);
    const codecs = /CODECS\s*=\s*"([^"]+)"/i.exec(line)?.[1] ?? '';
    const h = inferHeightFromBandwidth(Math.max(peakBw, avgBw), MODERN_4K_CODEC_RE.test(codecs));
    if (h > maxH && h <= 4320) maxH = h;
  }

  for (const m of playlistText.matchAll(/RESOLUTION\s*=\s*"?(\d{3,4})\s*[xX]\s*(\d{3,4})"?/gi)) {
    const h = normalizeVideoHeight(Number(m[1]), Number(m[2]));
    if (h > maxH && h <= 4320) maxH = h;
  }

  // DASH <Representation ... width="..." height="..."> pairs.
  for (const m of playlistText.matchAll(/<Representation\b([^>]*)>/gi)) {
    const attrs = m[1] || '';
    const w = Number(/\bwidth\s*=\s*["']?(\d{3,4})["']?/i.exec(attrs)?.[1] ?? 0);
    const rh = Number(/\bheight\s*=\s*["']?(\d{3,4})["']?/i.exec(attrs)?.[1] ?? 0);
    if (w > 0 || rh > 0) {
      const h = normalizeVideoHeight(w, rh);
      if (h > maxH && h <= 4320) maxH = h;
    }
  }

  for (const m of playlistText.matchAll(/\bheight=["']?(\d{3,4})["']?/gi)) {
    const h = Number(m[1]);
    if (Number.isFinite(h) && h > maxH && h <= 4320) maxH = h;
  }
  return maxH;
}

async function verifyMediaCandidate(mediaUrl, referer) {
  const headers = {};
  if (referer) {
    headers.referer = referer;
    try { headers.origin = new URL(referer).origin; } catch {}
  }
  const r = await fetchSnippet(mediaUrl, headers, 4500);
  if (r.status >= 400 || r.status === 0) return { valid: false, status: r.status, height: 0 };

  const head = r.text.trimStart();
  const isHls = head.startsWith('#EXTM3U') || r.contentType.includes('mpegurl');
  const isDash = head.includes('<MPD') || r.contentType.includes('dash+xml');
  const isVideo = r.contentType.startsWith('video/') || (r.contentType === 'application/octet-stream' && /\.(mp4|webm|m4v)(\?|$)/i.test(mediaUrl));

  if (!isHls && !isDash && !isVideo) {
    return { valid: false, status: r.status, height: 0 };
  }
  return {
    valid: true,
    status: r.status,
    height: parseMaxResolution(r.text, isVideo ? 720 : 0)
  };
}

async function stage1HttpProbe(host, tpl) {
  const rootUrl = `https://${host.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}/`;
  const root = await fetchSnippet(rootUrl, {}, 5000);
  const rootCf = Boolean(root.cfMitigated || CF_CHALLENGE_RE.test(root.text));
  const rootParked = PARKED_RE.test(root.text);

  if (rootParked) {
    return { host, rootMs: root.ms, httpOk: false, parked: true, cloudflare: false, dead: true, probeCount: 0, httpHits: 0 };
  }

  const probeTargets = [];
  for (const p of CANONICAL_PROBES) {
    if (p.key === 'classicMovie' && !tpl.movie) continue;
    const u = buildProbeUrl(host, tpl, p);
    if (u) probeTargets.push({ ...p, url: u });
  }
  if (!probeTargets.length && typeof tpl.tv === 'string') {
    const u = buildProbeUrl(host, { movie: tpl.tv }, CANONICAL_PROBES[2]);
    if (u) probeTargets.push({ key: 'tvInfo', kind: 'tv', url: u });
  }

  const sampled = await Promise.all(
    probeTargets.slice(0, 3).map(async (pt) => {
      const r = await fetchSnippet(pt.url, { referer: rootUrl }, 5000);
      const cf = Boolean(r.cfMitigated || CF_CHALLENGE_RE.test(r.text));
      const parked = PARKED_RE.test(r.text);
      const soft404 = r.status === 200 && r.text.length > 0 && r.text.length < 18000 && SOFT_404_RE.test(r.text) && !/<(video|iframe)/i.test(r.text);
      const ok = r.ok && !cf && !parked && !soft404;
      const directHtmlHint = ok && (MEDIA_URL_RE.test(r.text) || /<video[\s>]/i.test(r.text));
      return { pt, ok, cf, parked, ms: r.ms, directHtmlHint };
    })
  );

  const anyCf = rootCf || sampled.some((s) => s.cf);
  const anyParked = rootParked || sampled.some((s) => s.parked);
  const httpHits = sampled.filter((s) => s.ok).length;
  const avgHttpMs = sampled.length
    ? Math.round(sampled.reduce((a, b) => a + b.ms, 0) / sampled.length)
    : root.ms;
  const rootAlive = root.status > 0 && root.status < 500 && !anyParked;

  return {
    host,
    rootMs: root.ms,
    avgHttpMs,
    httpOk: root.ok || httpHits > 0,
    rootAlive,
    parked: anyParked,
    cloudflare: anyCf,
    dead: anyParked || (!rootAlive && httpHits === 0),
    directHtmlHint: sampled.some((s) => s.directHtmlHint),
    probeCount: probeTargets.length,
    httpHits,
    probeTargets
  };
}

async function resolvePlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE || '',
    'playwright-core',
    'playwright',
    '/content/EasyPlay/node_modules/playwright-core/index.mjs',
    '/home/ubuntu/workspace/EasyPlay/node_modules/playwright-core/index.mjs'
  ].filter(Boolean);

  for (const mod of candidates) {
    try {
      const spec = mod.startsWith('/') ? pathToFileURL(mod).href : mod;
      const loaded = await import(spec);
      if (loaded?.chromium) return loaded.chromium;
      if (loaded?.default?.chromium) return loaded.default.chromium;
    } catch { /* try next */ }
  }
  return null;
}

function findChromeExecutable(chromium) {
  const fromEnv = [process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, process.env.CHROME_PATH].filter(Boolean);
  for (const p of fromEnv) if (existsSync(p)) return p;
  try {
    const p = chromium.executablePath();
    if (p && existsSync(p)) return p;
  } catch {}
  for (const p of [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/home/ubuntu/.cache/ms-playwright/chromium-1255/chrome-linux-arm64/chrome'
  ]) {
    if (existsSync(p)) return p;
  }
  return undefined;
}

async function probeTargetWithBrowser(browser, host, pt) {
  const context = await browser.newContext({
    userAgent: CHROME_UA,
    viewport: { width: 1280, height: 720 },
    ignoreHTTPSErrors: true
  });
  const captured = [];
  let sawCf = false;
  let parked = false;
  const t0 = performance.now();

  try {
    const page = await context.newPage();
    await page.route('**/*', (route) => {
      const u = route.request().url();
      const rt = route.request().resourceType();
      if (!MEDIA_URL_RE.test(u) && (NOISE_URL_RE.test(u) || rt === 'font' || rt === 'image')) {
        return route.abort().catch(() => {});
      }
      return route.continue().catch(() => {});
    });

    const recordCandidate = (url, referer = pt.url, ct = '') => {
      if (!url || !/^https?:\/\//i.test(url) || NOISE_URL_RE.test(url)) return;
      if (MEDIA_URL_RE.test(url) || ct.includes('mpegurl') || ct.includes('dash+xml') || ct.startsWith('video/')) {
        if (!captured.some((c) => c.url === url)) {
          captured.push({ url, referer, ms: Math.round(performance.now() - t0) });
        }
      }
    };

    page.on('request', (req) => recordCandidate(req.url(), req.headers().referer || pt.url));
    page.on('response', async (res) => {
      const u = res.url();
      const hdrs = res.headers();
      const ct = (hdrs['content-type'] || '').toLowerCase();
      if (hdrs['cf-mitigated']) sawCf = true;
      recordCandidate(u, pt.url, ct);
    });

    await page.goto(pt.url, { waitUntil: 'domcontentloaded', timeout: 8500 }).catch(() => {});

    // Give SPA embedder / player a short window, clicking central play control if helpful
    for (let step = 0; step < 5; step++) {
      if (captured.length > 0) break;
      await page.waitForTimeout(900);
      if (step === 1) {
        for (const f of page.frames()) {
          await f.evaluate(() => {
            const btn = document.querySelector('button[aria-label*="play" i], .play, .btn-play, #play, [class*="play" i]');
            if (btn instanceof HTMLElement) btn.click();
            for (const v of document.querySelectorAll('video')) {
              if (v instanceof HTMLVideoElement) { v.muted = true; void v.play().catch(() => {}); }
            }
          }).catch(() => {});
        }
      }
    }

    // Check DOM frames for <video> tags or CF/parked markers
    let domHeight = 0;
    let domPlaying = false;
    for (const f of page.frames()) {
      const info = await f.evaluate(() => {
        const bodyText = (document.body?.innerText || '').slice(0, 3000);
        const vids = [...document.querySelectorAll('video')].map((v) => ({
          src: v.currentSrc || v.src || '',
          w: v.videoWidth || 0,
          h: v.videoHeight || 0,
          rs: v.readyState || 0
        }));
        return { title: document.title || '', bodyText, vids };
      }).catch(() => null);
      if (!info) continue;
      if (CF_CHALLENGE_RE.test(info.title + ' ' + info.bodyText)) sawCf = true;
      if (PARKED_RE.test(info.bodyText)) parked = true;
      for (const v of info.vids) {
        if (v.src.startsWith('http')) recordCandidate(v.src, f.url() || pt.url);
        if (v.w > 0 || v.rs >= 2) {
          domPlaying = true;
          if (v.h > domHeight) domHeight = v.h;
        }
      }
    }

    // Verify captured media candidates actively
    let validStream = false;
    let bestHeight = domHeight;
    let streamMs = 0;

    for (const cand of captured.slice(0, 3)) {
      const check = await verifyMediaCandidate(cand.url, cand.referer);
      if (check.valid) {
        validStream = true;
        streamMs = cand.ms;
        if (check.height > bestHeight) bestHeight = check.height;
        break;
      }
    }

    if (!validStream && domPlaying) {
      validStream = true;
      streamMs = Math.round(performance.now() - t0);
    }

    return {
      key: pt.key,
      validStream,
      streamMs: validStream ? streamMs : Math.round(performance.now() - t0),
      maxHeight: bestHeight,
      cloudflare: sawCf && !validStream,
      parked
    };
  } finally {
    await context.close().catch(() => {});
  }
}

export function computeHostScore(metrics, tpl) {
  if (metrics.dead || metrics.parked) return 0;

  let score = 0;
  const hasEpisode = typeof tpl.episode === 'string' && tpl.episode.length > 0;
  const hasMovie = typeof tpl.movie === 'string' && tpl.movie.length > 0;
  const hasAnime = typeof tpl.anime === 'string' && tpl.anime.length > 0;
  const templateBreadth = (hasMovie ? 1 : 0) + (hasEpisode ? 1 : 0) + (hasAnime ? 1 : 0);

  if (metrics.cloudflare && !metrics.directExtract) {
    return Math.min(115, 40 + templateBreadth * 20 + (metrics.httpHits > 0 ? 15 : 0));
  }

  if (metrics.directExtract) {
    score += 420;
    const ms = Math.max(1, metrics.avgMs || 5000);
    const speedBonus = ms <= 800 ? 160 : Math.max(0, Math.round(160 - ((ms - 800) * 160) / 8200));
    score += speedBonus;
    score += Math.round((metrics.catalogCoverage || 0) * 140);
    const h = metrics.maxHeight || 0;
    if (h >= 1600) score += 280;
    else if (h >= 1440) score += 190;
    else if (h >= 1080) score += 130;
    else if (h >= 720) score += 65;
    else if (h >= 480) score += 25;
  } else if (metrics.httpOk) {
    const ms = Math.max(1, metrics.avgMs || 3500);
    score += 140;
    score += Math.max(0, Math.round(100 - Math.min(ms, 4500) / 45));
    score += Math.round((metrics.catalogCoverage || 0) * 60);
    score += templateBreadth * 12;
    if (metrics.directHtmlHint) score += 25;
  } else {
    score += 40 + templateBreadth * 10;
  }

  return Math.max(0, Math.min(1000, Math.round(score)));
}

async function runPool(items, concurrency, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) break;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function benchmarkDeeplinks(rawData, opts = {}) {
  const usePlaywright = Boolean(opts.playwright);
  const limit = Number(opts.limit || 0);
  const specialKeys = [];
  const hostEntries = [];

  for (const [k, v] of Object.entries(rawData)) {
    if (k.startsWith('@') || !v || typeof v !== 'object' || Array.isArray(v)) {
      specialKeys.push([k, v]);
    } else {
      hostEntries.push([k, v]);
    }
  }

  const targetSlice = limit > 0 ? hostEntries.slice(0, limit) : hostEntries;
  console.log(`[deeplinks] Stage 1 HTTP/HTML probe across ${targetSlice.length} hosts...`);
  const stage1 = await runPool(targetSlice, 14, async ([host, tpl]) => stage1HttpProbe(host, tpl));

  const stage1Map = new Map(stage1.map((s) => [s.host, s]));
  const aliveHosts = stage1.filter((s) => !s.dead).map((s) => s.host);
  console.log(`[deeplinks] Stage 1 complete: ${aliveHosts.length} reachable, ${stage1.length - aliveHosts.length} dead/parked, ${stage1.filter((s) => s.cloudflare).length} CF-flagged`);

  const stage2Map = new Map();
  if (usePlaywright) {
    const chromium = await resolvePlaywright();
    if (!chromium) {
      throw new Error('Playwright module not found (install playwright-core or set PLAYWRIGHT_MODULE)');
    }
    const execPath = findChromeExecutable(chromium);
    console.log(`[deeplinks] Stage 2 Chromium benchmark starting (${aliveHosts.length} hosts, exec=${execPath || 'bundled'})...`);
    const browser = await chromium.launch({
      headless: true,
      executablePath: execPath,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--autoplay-policy=no-user-gesture-required']
    });
    try {
      const toTest = targetSlice.filter(([h]) => !stage1Map.get(h)?.dead);
      await runPool(toTest, 5, async ([host, tpl], idx) => {
        const s1 = stage1Map.get(host);
        const targets = (s1?.probeTargets || []).slice(0, 4);
        const results = [];
        for (const pt of targets) {
          const r = await probeTargetWithBrowser(browser, host, pt);
          results.push(r);
        }
        const okResults = results.filter((r) => r.validStream);
        const avgMs = okResults.length
          ? Math.round(okResults.reduce((a, b) => a + b.streamMs, 0) / okResults.length)
          : (s1?.avgHttpMs || s1?.rootMs || 0);
        const maxHeight = results.reduce((m, r) => Math.max(m, r.maxHeight || 0), 0);
        const anyParked = results.some((r) => r.parked);
        const cfBlocked = results.length > 0 && okResults.length === 0 && results.every((r) => r.cloudflare);
        stage2Map.set(host, {
          directExtract: okResults.length > 0,
          extractHits: okResults.length,
          extractTested: results.length,
          avgMs,
          maxHeight,
          parked: anyParked,
          cloudflare: okResults.length > 0 ? false : (cfBlocked || Boolean(s1?.cloudflare))
        });
        if ((idx + 1) % 20 === 0 || idx === toTest.length - 1) {
          console.log(`[deeplinks] Stage 2 progress: ${idx + 1}/${toTest.length}`);
        }
      });
    } finally {
      await browser.close().catch(() => {});
    }
  }

  const ranked = hostEntries.map(([host, tpl], origIdx) => {
    const s1 = stage1Map.get(host);
    const s2 = stage2Map.get(host);
    if (!s1 && !s2) {
      return { host, entry: tpl, score: tpl.score ?? 100, origIdx };
    }

    const dead = Boolean(s1?.dead || s2?.parked);
    const cloudflare = s2 ? s2.cloudflare : Boolean(s1?.cloudflare);
    const directExtract = s2 ? s2.directExtract : false;
    const avgMs = s2 ? s2.avgMs : (s1?.avgHttpMs || s1?.rootMs || 0);
    const maxHeight = s2?.maxHeight || 0;
    const denom = s2 ? Math.max(1, s2.extractTested) : Math.max(1, s1?.probeCount || 1);
    const numer = s2 ? s2.extractHits : (s1?.httpHits || 0);
    const catalogCoverage = dead ? 0 : Number(Math.min(1, numer / denom).toFixed(2));

    const metrics = {
      dead,
      parked: Boolean(s1?.parked || s2?.parked),
      cloudflare,
      directExtract,
      httpOk: Boolean(s1?.httpOk),
      httpHits: s1?.httpHits || 0,
      directHtmlHint: Boolean(s1?.directHtmlHint),
      avgMs,
      maxHeight,
      catalogCoverage
    };

    const score = computeHostScore(metrics, tpl);
    const stable = usePlaywright
      ? Boolean(directExtract && !dead && !cloudflare && avgMs > 0 && avgMs < 8500)
      : Boolean(!dead && !cloudflare && s1?.httpOk && (s1?.httpHits || 0) > 0 && avgMs < 3500);

    const updated = { ...tpl };
    delete updated.dead;
    delete updated.cloudflare;
    delete updated.maxHeight;
    updated.stable = stable;
    updated.directExtract = directExtract;
    updated.score = score;
    if (avgMs > 0) updated.avgMs = avgMs;
    if (maxHeight > 0) updated.maxHeight = maxHeight;
    updated.catalogCoverage = catalogCoverage;
    if (cloudflare) updated.cloudflare = true;
    if (dead) updated.dead = true;

    return { host, entry: updated, score, directExtract, stable, avgMs, origIdx };
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (Boolean(b.directExtract) !== Boolean(a.directExtract)) return b.directExtract ? 1 : -1;
    if (Boolean(b.stable) !== Boolean(a.stable)) return b.stable ? 1 : -1;
    return (a.avgMs || 99999) - (b.avgMs || 99999) || a.origIdx - b.origIdx;
  });

  const out = {};
  for (const r of ranked) out[r.host] = r.entry;
  for (const [k, v] of specialKeys) out[k] = v;
  return { out, ranked };
}

async function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => !a.startsWith('-'));
  const inFile = resolve(fileArg || DEFAULT_FILE);
  const outArg = args.find((a) => a.startsWith('--out='));
  const outFile = outArg ? resolve(outArg.slice(6)) : inFile;
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.slice(8)) : 0;
  const playwright = args.includes('--playwright');

  const raw = JSON.parse(readFileSync(inFile, 'utf8'));
  const { out, ranked } = await benchmarkDeeplinks(raw, { playwright, limit });
  writeJsonAtomic(outFile, out);

  const directCount = ranked.filter((r) => r.entry.directExtract).length;
  const stableCount = ranked.filter((r) => r.entry.stable).length;
  const cfCount = ranked.filter((r) => r.entry.cloudflare).length;
  const deadCount = ranked.filter((r) => r.entry.dead).length;
  console.log(`\n[deeplinks] Ranked ${ranked.length} hosts -> ${outFile}`);
  console.log(`[deeplinks] Summary: directExtract=${directCount} stable=${stableCount} cloudflare=${cfCount} dead=${deadCount}`);
  console.log('[deeplinks] Top 20 hosts:');
  for (const r of ranked.slice(0, 20)) {
    const e = r.entry;
    console.log(
      `  score=${String(e.score).padStart(4)} direct=${String(Boolean(e.directExtract)).padEnd(5)} stable=${String(Boolean(e.stable)).padEnd(5)} ms=${String(e.avgMs || '-').padStart(5)} cov=${String(e.catalogCoverage ?? '-').padStart(4)} h=${String(e.maxHeight || '-').padStart(4)}  ${r.host}`
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
