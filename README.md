# NeuralCartographer

> **Seeded procedural world sketches for game, story, and design prototyping.**

[![CI](https://github.com/shivang-jindal/NeuralCartographer/actions/workflows/ci.yml/badge.svg)](https://github.com/shivang-jindal/NeuralCartographer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-4-lightgrey)](https://expressjs.com/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff)](https://vite.dev/)

---

## What it is

NeuralCartographer is a deterministic world generator you can browse, compare,
and stress-test. Every world is a pure function of its seed: tectonics, climate,
biomes, hydrology, settlements, and the stories inside them all derive from the
same 64-bit value. Share the seed and anyone reconstructs the same universe.

The repository is a complete open-source product:

- **Client** — React 18, Vite 6, TypeScript, Tailwind v4, React Router, TanStack Query
- **Server** — Express 4, Zod-validated API, structured logging, security middleware
- **Shared** — one Zod schema and constant catalogue for runtime and types
- **Engine** — pure functions, no database required, fully reproducible

### World projects

Create named world projects with a reproducible scenario seed and design notes, rename or
re-seed them later, and delete individual scenario runs. Select a project seed in the
simulator or generator, save either a fresh scenario report or the exact simulation result
on screen, and hand a project seed back to the generator from the project list.
The server stores these records in `.data/workspaces.json` (override with
`WORKSPACE_FILE`). Saving requires sign-in (Google only) and each project is
scoped to the account that created it; the file is still single-installation
storage, not cloud sync. Back it up with the rest of the server data.
Simulation outputs are deterministic model results for exploration, not
observations of real planets.

### Sign-in and saved data

Google is the only sign-in method: the browser obtains a Firebase ID token
from a Google popup, and the API verifies it against Google's published keys
(signature, audience, issuer, `google.com` provider, verified email) before
creating or linking an account. Sessions are opaque random tokens in an
HTTP-only cookie; only their SHA-256 hashes are stored.

This is a public simulator, so **the generator is not gated**. Overview,
catalogue, world generation, simulation, climate lookup, assistant and share
links work anonymously. Only saved projects require an account, and another
account gets a 404 for a project it does not own, never a peek. Accounts and
sessions live in `.data/auth.json` next to the workspace file (override with
`AUTH_FILE`), which keeps the repo's no-database architecture intact.

Configure the Firebase project id on the API (`FIREBASE_PROJECT_ID`) and the
public web config for the client (`VITE_FIREBASE_*`). Without them the Google
button is disabled with an honest note instead of failing after a click.

---

## Current implementation and limits

The World Generator creates a deterministic 32 × 16 fictional grid using a seeded rule-based process with broad latitude, rainfall, and elevation parameters. Each grid also gets a steepest-descent drainage pass (flow accumulation, river cells, coastline flags) and up to six settlements placed on habitable river or coastal cells; these are design sketches, not physical hydrology or demography. Generated values are design artifacts; they are not sourced from Earth observations or calibrated to planetary science. The seeded catalogue and other simulations are illustrative. The generator is not an AI model, an infinite-resolution renderer, or a physical climate, hydrology, or tectonic simulator. Projects can retain generated JSON outputs and notes on the local server installation.

Some sections below describe the original product vision and aspirational capabilities. They are not a claim that those functions are implemented. See [SPEC.md](SPEC.md) for the vision and this section for present behavior.

## Features

### Browse and compare
1. **World catalogue** — 14 generated worlds, each with six comparable metrics.
2. **Search and filters** — by free text, category, region, and status.
3. **Risk ranking** — deterministic risk score derived from status and seed.
4. **World detail** — summary, metrics, 12-point history, and related worlds.
5. **Analytics overview** — totals by status and category, average risk, top five risks.
6. **Shareable views** - encode the current entity and filters, or a generated world's seed and resolution, into a URL-safe token.

### Deterministic generation
7. **Seeded PRNG** — FNV-1a seed derivation plus Mulberry32, identical on every platform.
8. **World archetypes** — terrestrial, ocean, archipelago, desert, tundra, volcanic, alpine, wetland, and polar.
9. **Hydrology and settlements** — steepest-descent flow accumulation, river cells, coastlines, and up to six named settlements per generated world.
10. **Map layers** — inspect the same grid as biome, elevation, temperature, or rainfall.
11. **Status model** — stable, evolving, and anomalous worlds with distinct risk behaviour.
12. **History series** — comparable 12-period trend per world.
13. **Related-world graph** — category neighbours plus cross-category discovery.
14. **Seed explanation** — the assistant describes exactly how the seed propagates.

### Simulation
15. **Six intervention scenarios** — regenerate, climate shift, sea-level rise, civilisation bloom, tectonic event, and seed fork.
16. **Intensity and horizon controls** — 0–1 intensity over 1–72 simulated hours.
17. **Impact scoring** — severity-weighted, bounded 0–100.
18. **Timeline projection** — availability, load, and risk at seven checkpoints.
19. **Cascade analysis** — affected worlds with per-entity severity.
20. **Actionable recommendations** — three targeted steps per scenario.

### Assistant and integrations
21. **Intent-aware architect** — focuses entities, opens pages, and queues simulations from natural language.
22. **Structured API** — every capability is available headlessly under `/api/v1`.

### World projects
23. **Project lifecycle** — create, rename, re-seed, edit notes, and delete projects or individual saved runs.
24. **Exact result capture** — save the simulation result you are looking at, not a silent re-run.
25. **Generator hand-off** — open a project seed (or any saved run seed) directly in the generator.

### Generator lab
26. **Terrain cross-sections** — slice any generated grid along a row or column: elevation profile with sea level, river and coast markers, relief, land share, and the compressed biome sequence.
27. **Civilisation expansion history** — eight eras of logistic settlement growth with a per-era territory map, per-settlement populations and radii, claimed-cell counts, and a scrubber/playback over the population history.
28. **World export bundle** — download the generated world as JSON together with a standalone SVG map of the current layer (biome, elevation, temperature, or rainfall) and a heightmap-friendly CSV of every cell (coordinates, elevation, temperature, rainfall, biome, river/coast flags, flow accumulation), with settlement and river markers and the seed in the image metadata.

---

## Quick start

Prerequisites: **Node 20.11+**, **npm 10+**.

```bash
git clone https://github.com/shivang-jindal/NeuralCartographer.git
cd NeuralCartographer
npm install
npm run dev
```

- Web: <http://localhost:5173>
- API: <http://localhost:4000/health>

Copy `.env.example` to `.env` to change ports, CORS origins, or logging.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | API + web with prefixed output |
| `npm run dev:server` | API only (tsx watch) |
| `npm run dev:client` | Vite dev server only |
| `npm run typecheck` | Shared build, then server and client type-checks |
| `npm run lint` | ESLint over the whole workspace |
| `npm test` | Vitest unit + integration suite |
| `npm run build` | Production build for shared, server, and client |
| `npm run verify` | The full gate: typecheck → lint → test → build |
| `npm run smoke` | Post-deployment smoke test against a running API |

---

## API

All endpoints are under `/api/v1` and validate input with Zod.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness/uptime probe |
| `GET` | `/api/v1/version` | Service name and API version |
| `GET` | `/api/v1/capabilities` | Categories, regions, metrics, actions |
| `GET` | `/api/v1/catalog` | Search and filter worlds |
| `GET` | `/api/v1/catalog/:id` | Detail with history and related worlds |
| `GET` | `/api/v1/analytics/summary` | Portfolio analytics |
| `GET` | `/api/v1/worlds/earth-climate` | NASA POWER Earth climate reference |
| `POST` | `/api/v1/worlds/generate` | Generate a fictional world, optionally saved to a project |
| `POST` | `/api/v1/worlds/profile` | Elevation cross-section of one row or column |
| `POST` | `/api/v1/worlds/civilization` | Settlement expansion history with territory maps |
| `POST` | `/api/v1/worlds/export` | World JSON plus a standalone SVG map and a grid CSV |
| `GET` | `/api/v1/workspaces` | List world projects |
| `POST` | `/api/v1/workspaces` | Create a world project |
| `GET` | `/api/v1/workspaces/:id` | Read one world project |
| `PATCH` | `/api/v1/workspaces/:id` | Update a project's name, seed, or notes |
| `DELETE` | `/api/v1/workspaces/:id` | Delete a project and its runs |
| `POST` | `/api/v1/workspaces/:id/runs` | Simulate and save a run under a project |
| `POST` | `/api/v1/workspaces/:id/results` | Save an exact simulation result |
| `DELETE` | `/api/v1/workspaces/:id/runs/:runId` | Delete one saved run |
| `POST` | `/api/v1/simulate` | Run a deterministic intervention |
| `POST` | `/api/v1/ai/chat` | Architect reply plus actions |
| `POST` | `/api/v1/share-links` | Encode a shareable view |
| `GET` | `/api/v1/share-links/:token` | Decode a shareable view |

Validation failures return `400` with a machine-readable `issues` array.
Unknown routes return a structured `404`, and unexpected failures never leak
internals.

---

## Architecture

```
NeuralCartographer/
├── client/                 # React 18 + Vite 6 + Tailwind v4
│   └── src/
│       ├── components/     # shell, globe, sparkline, toasts
│       ├── pages/          # overview, catalogue, simulator, architect, settings
│       └── store/          # Zustand filters and selection
├── server/
│   └── src/
│       ├── domain/engine.ts  # deterministic generation + simulation
│       ├── domain/world-generator.ts # terrain, drainage, settlements
│       ├── http/             # routes and middleware
│       └── app.ts            # testable Express factory
├── shared/                 # Zod schemas, catalogue, derived types
└── scripts/                # dev launcher, verify pipeline, smoke test
```

`createApp({ config, logger })` keeps the HTTP layer testable without binding a
port; the engine has no I/O and can be imported anywhere.

---

## Testing

The suite covers deterministic generation, filtering, pagination, risk scoring,
simulation bounds, share-link round-trips, assistant intents, validation, world
generation determinism, drainage and settlement invariants, terrain profiles,
civilisation expansion, SVG export escaping, project lifecycle (update, run
deletion, exact-result capture), and every public endpoint:

```bash
npm test
```

---

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and
the [Code of Conduct](CODE_OF_CONDUCT.md). Security reports go through
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Shivang Jindal

## Firebase

- **Project:** `nexhub-github` (all Nex sites share this project).
- **Hosting site:** https://neuralcartographer-nex.web.app
- **Web app:** none registered for this site; reuse the shared web config below.
- **Web config (public by design - the apiKey is not a secret):**
  ```js
  { apiKey: "AIzaSyARiystwHlevMcBQQRtmhn6ABlLz72Dzos", authDomain: "nexhub-github.firebaseapp.com",
    projectId: "nexhub-github", storageBucket: "nexhub-github.firebasestorage.app", messagingSenderId: "558198861790" }
  ```
- **Deploy:** `npm run build`, then `firebase deploy --only hosting:neuralcartographer-nex --project nexhub-github`
  (requires `{ "hosting": { "site": "neuralcartographer-nex", "public": "client/dist" } }` in `firebase.json`).
- **Authorized domains:** Firebase console -> Authentication -> Settings -> Authorized domains -> add `neuralcartographer-nex.web.app`.
- **Project quota:** new Firebase projects cannot be created (the org is at its 9-project limit), so new products get another Hosting site inside an existing project.
