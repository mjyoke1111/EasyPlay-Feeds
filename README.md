# Easy Play Feeds

Standalone, automated, **100% keyless** feed generators and JSON index repository for **Easy Play** — segregated cleanly from the Easy Play application repositories.

## Raw Feed Endpoints

| Feed | Raw URL | Refresh Cadence |
| :--- | :--- | :--- |
| **Index** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/index.json` | Manual / on schema change |
| **Streaming Sites** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/sites.json` | Every 12 hours (FMHY + live liveness probe) |
| **Sports Events** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/events.json` | Every 30 minutes (Matchora + CricHD) |
| **Title Deeplinks** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/deeplinks.json` | Maintained JSON map |
| **Brand Collections** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/collections.json` | Daily at 03:30 UTC (100% keyless) |
| **Regional Languages** | `https://raw.githubusercontent.com/mjyoke1111/EasyPlay-Feeds/main/feeds/languages/<Language>.json` | Daily at 03:30 UTC (23 languages, keyless) |

## Usage in Easy Play

Open **Settings → Sources** in Easy Play and click **Add this index** (or paste the Index URL above into **Add an index by link**).

## Local Commands

```bash
node scripts/feeds/sites.mjs feeds/sites.json --probe
node scripts/feeds/events.mjs feeds/events.json
node scripts/feeds/languages.mjs
node scripts/feeds/brands.mjs
```

## License

MIT — see [LICENSE](LICENSE).
