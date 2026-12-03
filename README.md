# UCL East · V3 Final Integration

One app with four entry points, **Guide**, **Play**, **Sensory Map** and **Community**, built on Pan's V3 first-person game and its visual language.

| Entry | What it is | Source |
| --- | --- | --- |
| Guide (`/guide`) | The UCL East guide used in V3 (55 entries, 10 tips, glossary, crisis line), in English and Chinese, linked to the map and game | Pan's V3 content files, read at runtime |
| Play (`/play/`) | Pan's V3 game, unchanged gameplay, scenes, assets, audio, settings and safety controls | `public/play/` (V3 source) |
| Sensory Map (`/map`, `/navigate`, `/place/…`, `/route/…`, `/reflect`) | Sensory filters, real map, calmest/quickest route selection, checkpoints, walk feedback and ratings | Tony's Neuro Nook (`dev/phase-2`, `88d4906`) |
| Community (`/community`, `/saved`) | Questions, tips, experiences, route reviews, drafts, replies and reports, plus tips saved in the V3 ending | Tony's Neuro Nook + V3 bridge |

See [docs/INTEGRATION.md](docs/INTEGRATION.md) for the architecture, QR/deep links and the exact V3 changes, [CHANGELOG.md](CHANGELOG.md) and [CREDITS.md](CREDITS.md).

## Run locally

Requires Node.js 20.19+ (tested on 24) and npm.

```sh
npm install
npm run dev          # http://localhost:8080
```

| Task | Command |
| --- | --- |
| Type check | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` |
| Browser tests (Playwright, system Chrome) | `npm run e2e` |
| Production build | `npm run build` → `dist/` |
| Serve the production build | `npm run preview` → http://localhost:4173 |
| Browser tests against the build | `E2E_BASE_URL=http://localhost:4173 npm run e2e` |
| Screenshots of key screens | `node scripts/screenshots.mjs <label>` → `.preview/<label>/` |

`PW_CHANNEL=msedge` switches the browser. The map basemap loads OpenFreeMap tiles over the network and falls back to a schematic map offline.

## Deploy (single static deployment)

The build is fully static: the React app at the root and the V3 game copied verbatim to `dist/play/`. No server, database or API key.

**Cloudflare Pages** (V3's existing host)

1. Create or open the Pages project and connect this repository, or upload `dist/` directly.
2. Build command: `npm run build` · Output directory: `dist` · Environment variable `NODE_VERSION=22`.
3. No redirect rules are needed. Pages serves `/play/` from `play/index.html`, redirects `/play` to `/play/`, and, because there is no top-level `404.html`, serves `index.html` for app routes such as `/map` or `/community/…`.

Direct upload from a machine with Wrangler: `npx wrangler pages deploy dist --project-name <project>` (account login required; no credentials are stored in this repository).

**Other static hosts** need one SPA fallback rule: serve `/index.html` for unknown paths, without overriding real files (for Netlify: `/* /index.html 200` in `_redirects`).

**After deploying:** open `/`, `/play/?lang=en-GB`, `/?lang=en-GB&play=cafe` (must land in the game), `/map` and `/qr/marshgate-cafe`, then confirm the Appendix G.1 links and QR codes open this version.

## Repository layout

```
index.html            App shell (+ forwarding of legacy V3 root links to /play/)
src/routes/           Pages: hub, guide, map, navigate, place, route, reflect, community, qr, credits…
src/integration/      Glue: shared language, V3 launch links, guide loader, QR resolver, V3 tip bridge
src/components/       Neuro Nook components (re-themed with V3 tokens)
public/play/          Pan's V3 game (static ES modules, assets, audio, content)
e2e/                  Playwright tests · src/**/*.test.ts Vitest tests
docs/                 Integration notes, provenance of both sources, Neuro Nook docs
```

`references/` (local copies of both source projects) is git-ignored and is never committed.
