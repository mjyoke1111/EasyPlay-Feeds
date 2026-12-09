# easyPLAY Feeds

Standalone, automated, **100% keyless** feed generators and JSON index repository for [**easyPLAY**](https://mjyoke1111.github.io/EasyPlay/) — segregated cleanly from the easyPLAY application repositories.

## Raw Feed Endpoints

| Feed | Raw URL | Refresh Cadence |
| :--- | :--- | :--- |
| **Index** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/index.json` | Manual / on schema change |
| **Streaming Sites** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/sites.json` | Every 12 hours (FMHY + live liveness probe) |
| **Sports Events** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/events.json` | Every 30 minutes (Matchora + CricHD) |
| **Title Deeplinks** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/deeplinks.json` | Maintained JSON map |
| **Brand Collections** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/collections.json` | Daily at 03:30 UTC (100% keyless) |
| **Regional Languages** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/languages/<Language>.json` | Daily at 03:30 UTC (23 languages, keyless) |

## Usage in easyPLAY

Open [easyPLAY](https://mjyoke1111.github.io/EasyPlay/) → **Settings → Sources** and click **Add this index** (or paste the Index URL above into **Add an index by link**). For self-hosting your own feeds fork, see [Self-Hosting: Pointing easyPLAY at your own feeds](https://github.com/mjyoke1111/EasyPlay/blob/main/docs/SELF-HOSTING.md#pointing-it-at-your-own-feeds).

## Reliability & CI Validation

- **Resilient fetchers (`EasyPlay-feeds/3.3`)**: Exponential backoff retries on transient HTTP/network errors, bounded concurrency for regional language & brand metadata hydration, strict title/year/genre/runtime verification against Cinemeta & TMDB metadata (zero fan-film/parody pollution), stale shard pruning, and crash-safe atomic writes (`.tmp` + rename) so existing feeds are never corrupted on partial failures.
- **Automated schema & parity verification**: Both `feeds-refresh.yml` (with `all`, `sites`, `events`, `languages`, and `brands` dispatch modes) and push/PR `validate.yml` verify script syntax (`node --check`), JSON structure, `brands.json` / `collections.json` / `brands/*/*.json` group coverage & pollution guards, `extra.json`, non-empty `languages/*.json` movie & series catalogs, URL schemes, and exact `index.json` === `feeds/index.json` parity.

## Local Commands

```bash
node scripts/feeds/sites.mjs feeds/sites.json --probe
node scripts/feeds/events.mjs feeds/events.json
node scripts/feeds/languages.mjs
node scripts/feeds/brands.mjs
```

## License

MIT — see [LICENSE](LICENSE).
