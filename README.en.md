[简体中文](./README.md) | [English](./README.en.md)

<div align="center">

  <h1>ChartEar</h1>

  [![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![status](https://img.shields.io/badge/status-pre--alpha-orange?style=flat-square)](./CHANGELOG.md)
  [![node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

  **Repository description**: 听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.

  **Topics**: `accessibility` `a11y` `assistive-technology` `blind` `low-vision` `screen-reader` `chart` `chart-reader` `data-visualization` `sonification` `haptics` `pwa` `offline-first` `web-accessibility` `typescript` `preact` `vite` `mit-license`

  **One-line positioning**: A browser-only chart reader that turns charts into structured information blind users can hear, feel, query, and verify.

  [Use online](https://ntars.github.io/chartear/) · [Overview](#2-project-overview) · [Core characteristics](#4-core-characteristics) · [Quick start](#8-quick-start) · [Known issues and limitations](#15-known-issues-and-limitations) · [Roadmap](#17-roadmap) · [Handbook](./docs/handbook.md) (Chinese) · [Contributing](#18-contributing)

</div>

> **Current status (2026-12-28)**: W1 demo, skeleton completion and automated deployment, version `1.0.0-alpha.3`. **Bar-chart Tier 0 is end-to-end**: upload or sample → geometry + OCR → Chart-IR → verification → first-sentence narration → finger/keyboard exploration → rule-based Q&A, all inside the browser (sample chart: 5/5 bars agree, total ≈0.48s). **Skeleton basics are in place**: pluggable VLM backend interface with silent fallback, benchmark script (built-in 6-case skeleton dataset → 7 metrics → `docs/bench.md`), settings panel (speech rate / dwell delay / basic-only mode, persisted locally), JSON/HTML report export, and a CI workflow. **Automated deployment is wired up**: push to `main` triggers GitHub Pages (<https://ntars.github.io/chartear/>, `.github/workflows/deploy-pages.yml`); EdgeOne Pages reads `edgeone.json` at the repo root and builds for the root path (`VITE_BASE=/`). Line/pie charts, real VLM models, Chinese OCR, phone-photo robustness and browser E2E remain to be implemented; see Chapter 15 and [CHANGELOG.md](./CHANGELOG.md).

---

## 1. Project Name and Positioning

| Item | Content |
| --- | --- |
| Chinese name | 听图 |
| English name | ChartEar (repository and npm scope prefix `chartear`) |
| Project type | Accessible reader (PWA) and reusable core (npm packages) |
| Intended users | Blind and low-vision readers; teachers, editors, and data workers who need charts to be understandable by screen readers |
| Outputs | Structured Chart-IR objects, overview-to-detail spoken narration, sonified and haptic exploration indexes, and verification results with source and confidence |
| Current version | `1.0.0-alpha.3` (`package.json`); no tags are published before `1.0.0` |
| Maintenance status | Active development, single maintainer (a 3–5 person team during the competition); `main` is the only branch |
| License | MIT (see Chapter 19) |
| Metadata | Naming, repository description, and topics are documented in [docs/naming.md](./docs/naming.md) |

---

## 2. Project Overview

Graphics are an essential way people obtain and understand information, yet blind users currently depend on a single summary paragraph produced by AI — they cannot explore details on their own, nor judge whether the result is trustworthy.

We are building a chart translation and self-verification system that does all inference inside the browser. A user takes or uploads a picture to hear an overall description first, then slides a finger across the screen: pitch, stereo panning, and vibration change with position and value; pausing reads the current point; lifting the finger allows voice questions, comparisons, and locating at any time. The system does not rely on a single model: OCR, pixel-geometry analysis, and programmatic computation extract data along three independent paths, which a rule engine then cross-checks. When conflicts appear or fields cannot be confirmed, the system preserves uncertainty, clearly tells the user “which conclusions can be answered and which still need confirmation”, and gives the basis for its judgment.

All recognition, verification, and speech run on the user's device: no image upload, no server, no sign-up, and a QR code works on budget phones. Multimodal large models are an optional enhancement layer loaded according to device capability, not a requirement.

We hope blind users can do what sighted readers do: grasp the whole first, then focus on details, know what to trust when uncertain, and form their own judgment; and through this project, study the reliability and interpretability of multimodal AI in information translation.

> The four paragraphs above are the canonical external description, identical to [Handbook §1.1](./docs/handbook.md) (Chinese).

**Where it fits**

- Bar, line, and pie charts in math and statistics textbooks and exam papers.
- Chart screenshots or photos in news, reports, and papers where exact values and trends matter.
- Organizations that need to embed chart content in teaching materials, question banks, or web pages for screen-reader users.

**Where it does not fit**

- Maps, flowcharts, mathematical formulas, engineering drawings, 3D visualizations: out of scope and not reliably supported.
- Features requiring accounts, cloud sync, multi-user collaboration, or online editing: explicitly excluded by the zero-server principle.
- Audit-grade financial or medical decisions: verification only states whether three-path evidence agrees; it is not professional audit or diagnostic advice.

**Strengths**

| Strength | Description | Verification |
| --- | --- | --- |
| Single data contract | All modules exchange data only through Chart-IR v0.1, with source and confidence on fields | [packages/ir/src/schema.ts](./packages/ir/src/schema.ts); 7 tests in `packages/ir/test/schema.test.ts` passed on 2026-12-28 |
| Zero-server static form | No backend, no accounts, no API keys; deploying means static hosting only | No server code or backend dependencies in the repository; `apps/web/dist` is a pure static build; `pnpm preview` is reachable locally |
| Single-file offline bundle | Can be copied to a USB drive or intranet share and used offline | `pnpm build:single` produces `apps/web/dist-single/chartear.html` (165.21 kB measured on 2026-12-28, 55.28 kB gzip) |
| Tiered degradation | Tier 0 works fully with OCR, geometry, and rules alone; large models are optional | [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); `detectTier()` and the pluggable `describeChart()` backend skeleton are implemented; the real model is pending W3 |

**Limitations**

| Limitation | Impact | Workaround |
| --- | --- | --- |
| Line/pie charts, Chinese OCR, and a real Tier 1 model are not implemented | Line/pie charts report unsupported; Chinese titles and axis labels are not read; with no VLM backend the app silently stays on Tier 0 | Use bar charts with numeric/Latin labels; see the [handbook](./docs/handbook.md) for interaction design |
| No real blind-user testing yet | Gestures, sonification mapping, and phrasing are design assumptions | Plan to invite 2–3 real users for remote trials before W3 |
| Planned types cover only bar, line, and pie charts | Other chart types are out of scope for 1.0 | None; unsupported chart types must be reported clearly to the user (planned behavior) |
| Chinese UI and Chinese narration only | Unusable for non-Chinese users | None; English and other languages are out of scope for 1.0 |
| Only the `main` branch, no parallel branches | Concurrent developers must coordinate branches themselves | Run the full gate locally before committing and commit in small steps |

---

## 3. Core Features

Features available in the current version (`1.0.0-alpha.3`, 2026-12-28):

- Upload or pick a bar chart and hear an overview: upload PNG/JPG/SVG or click the sample; after ≈0.5s it speaks chart type, bar count, max/min and trend. Status: implemented (bar charts; Chinese titles not read yet).
- Finger exploration: slide over the chart; pitch follows value, pan follows horizontal position; pausing 450 ms reads the point; tap pins it; arrow keys + Space work too. Status: implemented (bar charts).
- Text questions: preset chips and input box return answers citing points. Status: implemented (rule-based, 10 intent classes).
- Self-verification: 8 rules output pass/attention, one-line human conflict explanations and overall confidence; a label-mismatch chart reports “the label says 30, measured 45 from the axis, I trust the axis”. Status: implemented (bar rules active, others marked N/A).
- Verification report export: Chart-IR JSON and a self-contained readable HTML report (overview, verification, per-point table, rule details). Status: minimal skeleton implemented (layout finalised in W3).
- Settings: speech rate (0.8–2.0), dwell delay (300–800 ms), and basic-only mode, stored in local `localStorage`. Status: implemented (pitch range, voice channel and history clearing pending W3).
- Benchmark script: `pnpm bench` reads the built-in 6-case skeleton dataset, computes 7 metrics and the worst failures, and writes `docs/bench.md`. Status: skeleton works; the 300-image synthetic set and real pipeline hookup are pending W3.
- Single-file offline bundle: `pnpm build:single` produces one HTML file (165.21 kB). Status: build works; OCR assets live outside in `public/ocr` and are loaded on demand, not inlined.

---

## 4. Core Characteristics

Only characteristics already in place are listed here; VLM and further planned work are treated as design trade-offs in Chapter 5.

### 4.1 Single data contract: Chart-IR v0.1

- **Value**: The six modules — geometry, OCR, VLM, verification, narration, and frontend — exchange one structure only, avoiding silent errors caused by mismatched field semantics. Every point carries its own `source` and `confidence`, making “where this number came from and how much to trust it” part of the data rather than a later annotation.
- **Implementation**: `@chartear/ir` defines a strict object schema (`ChartIRSchema`) with zod 4 and exports `parseChartIR()`, `safeParseChartIR()`, and `checkInvariants()`; semantic invariants check strictly monotonic tick pixels and that each series' `points[].index` starts at 0 and increments contiguously.
- **Differentiation**: Datasets such as ChartQA and PlotQA provide question-answer pairs; grammars such as Vega-Lite describe plotting intent; Chart-IR describes “readings measured from a bitmap together with their evidence”, with fields designed for uncertainty and conflict rather than redrawing.
- **Evidence**: [packages/ir/src/schema.ts](./packages/ir/src/schema.ts), [packages/ir/test/schema.test.ts](./packages/ir/test/schema.test.ts); 7 schema tests pass in `pnpm test` (2026-12-28).

### 4.2 Zero server, pure static builds

- **Value**: No server to run and no API key to request; organizations can host the artifact on any static host, intranet directory, or USB drive. With no server there is no image upload and no server cost, and the privacy claim is auditable.
- **Implementation**: Vite static builds; `pnpm build` produces a PWA with a Service Worker (`apps/web/dist`), and `pnpm build:single` inlines all scripts and styles via `vite-plugin-singlefile` into a single `chartear.html`.
- **Differentiation**: Visual assistance apps such as Seeing AI, Lookout, and Be My Eyes send images to the cloud and do not work offline; this project keeps inference in the browser, so the base tier still runs with no network.
- **Evidence**: `pnpm build` on 2026-12-28 produced a PWA (8 precache entries / 99.51 KiB); `pnpm build:single` produced a 100.87 kB single file; no server code in the repository.

### 4.3 Accessibility built into the landing page baseline

- **Value**: Screen-reader users opening the link immediately find the heading, description, and button states instead of a page of images and blank space; state changes are announced via `role="status"`.
- **Implementation**: Semantic `main`, `header`, `section`, `h1`/`h2`, `aria-labelledby`, and `aria-describedby`; buttons use native `button` elements with visible focus styles, and state changes are announced via `role="status"`/`role="alert"`.
- **Differentiation**: Most prototypes add accessibility at the end; this project treats accessibility semantics as the first version of the landing page, and later components extend under the acceptance checklist in [Handbook §19](./docs/handbook.md).
- **Evidence**: [apps/web/src/app.tsx](./apps/web/src/app.tsx), [apps/web/index.html](./apps/web/index.html); after `pnpm dev` the page title is “听图 ChartEar” and the status text is readable by screen readers.

### 4.4 Tiered degradation, optional hardware requirements

- **Value**: Budget phones and old browsers are not shut out for lacking WebGPU; multimodal models load only when the device has the compute, so no user is tied to a large model.
- **Implementation**: `detectTier()` checks WebGPU capability and returns `tier0` when unavailable, planning `tier1` otherwise; the Tier 0 path is designed around OCR, pixel geometry, and rules without a large model.
- **Differentiation**: In-browser VLM approaches (transformers.js-style) typically assume a decent GPU and network; this project defines VLMs as an enhancement layer, not a requirement.
- **Evidence**: [packages/extract-vlm/src/index.ts](./packages/extract-vlm/src/index.ts) and [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); Tier 0 extraction, narration, exploration and verification work today; VLM has the pluggable backend and silent-fallback skeleton (real models land in W3).

---

## 5. Design Details and Engineering Trade-offs

### 5.1 Why browser-only instead of a server or a local host

- **Context**: Blind users may rely on budget phones, old systems, or unstable networks; an accessibility product that demands extra hardware or an always-online service excludes the people who need it most.
- **Approach**: All pages and inference run in the browser; the repository contains no server; images never leave the device; no accounts or billing.
- **Rationale**: A server requires ongoing operations and cost and introduces image-upload privacy concerns; a local-host mode requires users to own a computer, violating “works for everyone, out of the box”. See [ADR-0001](./docs/adr/0001-browser-only-zero-server.md).

### 5.2 Why Tier 0 does not depend on a multimodal large model

- **Context**: Most information in bar, line, and pie charts is ticks, geometric positions, and label text, which OCR and pixel analysis can read reliably.
- **Approach**: Tier 0 completes the whole flow with OCR, geometry, and rules; multimodal models are lazily loaded only when the device supports WebGPU and complex charts or free-form Q&A are needed.
- **Rationale**: Tying basic capability to loading tens of MB to several GB of weights in the browser makes first-screen latency and device coverage uncontrollable; and a model that “gets one number wrong” lacks cross-evidence. See [ADR-0002](./docs/adr/0002-tier0-without-vlm.md).

### 5.3 Why a monorepo with 8 packages

- **Context**: The core (IR, verification, narration, three-path extraction, media mapping, benchmarking) must be independently testable and publishable, while the frontend evolves in sync with it.
- **Approach**: pnpm workspace; `apps/web` is the app and `packages/*` holds 8 packages; TypeScript, Vitest, ESLint, and Prettier are configured at the root.
- **Rationale**: A single repository shares contracts and allows cross-package changes in one commit; per-package `exports` boundaries prevent the frontend from depending on extraction internals. See [ADR-0003](./docs/adr/0003-monorepo-skeleton.md).

### 5.4 Why only the `main` branch

- **Context**: A team of 1–5 people over a 25-day schedule; more branches mean more merge and sync cost.
- **Approach**: All commits go directly to `main`; run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm format:check` locally before committing.
- **Rationale**: For a small team, branch isolation benefits less than sync costs; a single trunk keeps every commit deployable and comparable.

### 5.5 Why TypeScript stays pinned to 6.0.x

- **Context**: The latest TypeScript major on npm is 7.x, while `typescript-eslint` requires `<6.1.0` as a peer.
- **Approach**: The root `package.json` uses `typescript: ^6.0.3` (resolving to 6.0.x).
- **Rationale**: Keeps `strict` type checking without ESLint/compiler incompatibility; revisit after typescript-eslint relaxes the constraint.

### 5.6 Why the handbook lives in the same repository

- **Context**: Product definition, Chart-IR, verification rules, evaluation metrics, and schedule are repeatedly referenced by code, commit messages, and review materials.
- **Approach**: `docs/handbook.md` is the single master document committed alongside code; decisions go into `docs/adr/NNNN-*.md`.
- **Rationale**: Separating docs from code lets them drift; in the same repository, doc changes share the commit history and are traceable in review.

---

## 6. Tech Stack and Dependencies

| Category | Technology or component | Version constraint | Purpose |
| --- | --- | --- | --- |
| Runtime | Node.js | `>=22` (v22.23.4 tested) | Development, build, test |
| Package manager | pnpm | `12.31.0` (pinned in `packageManager`) | Workspace dependencies and scripts |
| Language | TypeScript | `^6.0.3` (6.0.x), `strict` | All source code |
| Build | Vite | `^8.4.6` | Dev server and production build |
| UI | Preact | `^11.3.0` | Landing page and future frontend |
| PWA | vite-plugin-pwa | `^2.0.0` | Service Worker and manifest |
| Single file | vite-plugin-singlefile | `^2.3.4` | Offline single HTML |
| Validation | zod | `^4.6.7` | Chart-IR schema |
| Testing | Vitest | `^5.1.2` | Unit tests (11 files, 37 tests) |
| Static checks | ESLint `^10.17.0`, typescript-eslint `^8.77.0`, Prettier `^3.10.3` | As in root `package.json` | Lint and formatting |
| Script runner | tsx | `^4.23.16` | Running `scripts/*.ts` |
| Type definitions | @types/node | `^26.6.12` | Node API types |

Build preset: `@preact/preset-vite ^2.10.6` (see `apps/web/package.json`). Third-party licenses and notices are listed in [THIRD-PARTY.md](./THIRD-PARTY.md).

---

## 7. Installation and Deployment

Requirements: Node.js `>=22` and corepack (bundled with Node 22, used to enable pnpm `12.31.0`).

```bash
corepack enable
pnpm install
```

Verify the install:

```bash
pnpm test
```

Expected output (measured 2026-12-28):

```text
 Test Files  11 passed (11)
      Tests  37 passed (37)
```

Upgrade: `git pull && pnpm install`. Uninstall: delete this repository directory (the project installs nothing globally).

### 7.1 Automated deployment (push to `main` publishes)

| Target | Trigger | Config | URL | Build |
| --- | --- | --- | --- | --- |
| GitHub Pages | push to `main` or manual `Deploy Pages` run | `.github/workflows/deploy-pages.yml` | `https://ntars.github.io/chartear/` | `pnpm fetch:ocr` → `pnpm build` (default base `/chartear/`) → upload `apps/web/dist` |
| EdgeOne Pages (Makers) | push to `main` after importing the Git repo in the console | `edgeone.json` at repo root | Project default domain (root path `/`) | `pnpm fetch:ocr && VITE_BASE=/ pnpm build` → output `apps/web/dist` |

- **GitHub Pages one-time setup**: set Settings → Pages → Source to `GitHub Actions` (the `configure-pages` step also tries to enable it); every push to `main` then builds and publishes automatically.
- **EdgeOne Pages one-time setup**: create a project in the console → import Git repo → pick `ntars/chartear` and production branch `main`. Install/build/output come from `edgeone.json` (Node `22.21.1`, global pnpm `12.31.0`, `pnpm fetch:ocr && VITE_BASE=/ pnpm build`, output `apps/web/dist`), so nothing else needs filling in; later pushes to `main` deploy automatically.
- **Base path**: root-domain deployments build with `VITE_BASE=/`, so asset URLs, Service Worker scope, manifest `start_url` and OCR asset paths all follow the base; project-page deployments default to `/chartear/` with no extra config.
- **OCR asset preparation**: `pnpm fetch:ocr` copies the `tesseract.js` worker and wasm core from local `node_modules` into `apps/web/public/ocr` (offline, reproducible) and only downloads `eng.traineddata.gz` from the network (3 mirrors with fallback + gzip validation; valid files are skipped on re-runs). OCR assets are not committed and not precached by the Service Worker; they ship inside `dist/ocr/`.
- **Local check**: `pnpm build && pnpm preview` then open `http://localhost:4173/chartear/`; `VITE_BASE=/ pnpm build && VITE_BASE=/ pnpm preview` simulates a root-path deployment.
- **Offline distribution**: `pnpm build:single` outputs `apps/web/dist-single/chartear.html`, which can be copied anywhere or opened from any static directory (without OCR assets). Neither distribution mode needs a container or a backend.

---

## 8. Quick Start

### 8.1 Run the app locally

Before the first run, download the local OCR assets (worker, WASM core, eng language pack; about 8.6 MB in 4 files, git-ignored):

```bash
pnpm fetch:ocr
```

```bash
pnpm dev
```

On the page, click “听示例图（柱状图）”; within a few seconds the result, exploration canvas, verification panel, Q&A and per-point table appear.

Expected terminal output (measured 2026-12-28):

```text
  VITE v8.4.6  ready in 315 ms

  ➜  Local:   http://127.0.0.1:5199/
```

### 8.2 Call the Chart-IR contract

Run the minimal example: construct a bar-chart Chart-IR, run zod structural validation and semantic invariant checks, and print a summary (chart type, point count, invariant violations).

```bash
pnpm demo:ir
```

Expected output:

```text
bar 2 0
```

Source: [scripts/demo-ir.ts](./scripts/demo-ir.ts).

### 8.3 Run the benchmark skeleton

```bash
pnpm bench
```

Reads the built-in 6-case skeleton dataset (`packages/bench/datasets/skeleton/cases.json`), computes classification accuracy, structure exact match, value error, conflict recall/false positives, and Q&A accuracy, and writes `docs/bench.md`. `--no-write` prints only; `--dataset <dir>`, `--out <file>`, and `--limit <n>` override defaults. The skeleton stage reads precomputed predictions and does not represent real recognition accuracy.

---

## 9. Configuration

There is one build-time environment variable; everything else is determined by build commands and `apps/web/vite.config.ts`. No runtime configuration keys exist.

| Variable | Default | Purpose | Example |
| --- | --- | --- | --- |
| `VITE_BASE` | `/chartear/` for build/preview; `/` for dev; `./` for single file | Deployment base path, applied to asset URLs, Service Worker scope, manifest `start_url` and OCR asset paths | `VITE_BASE=/ pnpm build` (root-domain deployment, e.g. EdgeOne Pages) |

| Build mode | Command | Output | Path base |
| --- | --- | --- | --- |
| PWA (project page) | `pnpm build` | `apps/web/dist/` | `/chartear/` |
| PWA (root path) | `VITE_BASE=/ pnpm build` | `apps/web/dist/` | `/` |
| Single file | `pnpm build:single` | `apps/web/dist-single/chartear.html` | `./` |
| Development | `pnpm dev` | In-memory server | `/` |

Configuration precedence: `VITE_BASE` environment variable > build-mode default. Hot reload: not supported; when config keys (such as verification thresholds or model lists) are introduced, their names, defaults, and precedence will be registered here.

---

## 10. API and Module Reference

The only available module is `@chartear/ir`.

```ts
import { parseChartIR, safeParseChartIR, checkInvariants } from "@chartear/ir";
import type { ChartIR, IrInvariantIssue } from "@chartear/ir";

parseChartIR(input: unknown): ChartIR;
safeParseChartIR(input: unknown): { success: boolean; data?: ChartIR; error?: ZodError };
checkInvariants(ir: ChartIR): IrInvariantIssue[];
```

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `input` | `unknown` | Yes | Chart-IR object to validate |
| `ir` | `ChartIR` | Yes | Instance that passed structural validation |

Return values: `parseChartIR` returns a validated `ChartIR`; `safeParseChartIR` returns the zod safe-parse result (structure and field ranges only, **not** semantic invariants); `checkInvariants` returns an array of invariant issues, empty when passing. There are currently two invariants: tick `pixel` is strictly monotonic, and each series' `points[].index` starts at 0 and increments contiguously.

Error identifiers:

| Error identifier | Meaning | Handling |
| --- | --- | --- |
| `ZodError` | Structure violates `ChartIRSchema` (missing fields, wrong types, extra fields, out of range) | Locate the field via paths in `error.issues` |
| `Chart-IR 不变量失败` | Semantic invariant check in `parseChartIR` failed; the message includes path and reason | Read `path` and reason from the message and fix the IR |
| Module degradation (empty result / `ocrError`) | Backend not provided or call failed (e.g. no VLM backend, OCR failure) | VLM returns `{ readings: [] }`; OCR failure degrades to geometry-only and surfaces `ocrError` in the result |

Example call:

```ts
import { checkInvariants, parseChartIR } from "@chartear/ir";

const ir = parseChartIR({
  version: "0.1",
  id: "demo-bar",
  source: { imageHash: "sha256:demo", width: 640, height: 400 },
  chartType: "bar",
  typeConfidence: 0.9,
  series: [],
  verification: { status: "pass", checks: [], conflicts: [], overallConfidence: 0.9 },
});

console.log(ir.chartType, checkInvariants(ir).length); // bar 0
```

For a complete runnable version see [scripts/demo-ir.ts](./scripts/demo-ir.ts) (`pnpm demo:ir`). Rate limits and quotas: none (local pure-function library).

Module status (2026-12-28, `1.0.0-alpha.3`): `@chartear/ir`, `@chartear/verify`, `@chartear/narrate`, `@chartear/extract-geo`, `@chartear/extract-ocr` and `@chartear/media` have real bar-chart implementations; `@chartear/extract-vlm` is a skeleton (`detectTier` plus a pluggable `describeChart` backend; with no backend or on failure it silently returns an empty result; output is normalised and confidence is capped at 0.6); `@chartear/bench` is a skeleton (`runBench` loads a `cases.json` dataset, computes 7 metrics, renders a Markdown report; `pnpm bench` runs). Signatures follow each package's `src/index.ts`; the full plan is in [Handbook §11–§14](./docs/handbook.md) (Chinese).

---

## 11. Directory Structure

```text
chartear/
├── apps/web/                    # PWA (Vite + Preact): upload, exploration, Q&A, verification, settings, export
│   ├── public/samples/          # Self-made samples bar.svg / line.svg / pie.svg (MIT)
│   └── src/{ui,explore,qa,verify,settings,export}/  # UI wrappers, settings and export skeletons
├── packages/
│   ├── ir/                      # Chart-IR v0.1 schema + invariants + fuseBarChart + unit tests
│   ├── verify/                  # 8 rules + confidence aggregation + conflict phrasing + unit tests
│   ├── narrate/                 # Chinese templates: overview / point / answer + unit tests
│   ├── extract-geo/             # Bar pixel geometry (saturation segmentation + components) + unit tests
│   ├── extract-ocr/             # Local Tesseract.js OCR + number parsing + unit tests
│   ├── extract-vlm/             # Skeleton: detectTier + pluggable describeChart backend + unit tests
│   ├── media/                   # WebAudio pitch/pan/pulse + explorer + unit tests
│   └── bench/                   # Skeleton: dataset loader / metrics / report + CLI + sample set + unit tests
├── docs/
│   ├── handbook.md              # Handbook v0.3 (single master document, Chinese)
│   ├── bench.md                 # Benchmark report skeleton baseline (generated by pnpm bench)
│   ├── naming.md                # Naming, repository description, topics
│   └── adr/                     # Architecture decision records (0001–0003)
├── scripts/                     # demo-ir.ts, fetch-ocr-assets.mjs, scripts README
├── .github/                     # Issue templates and CI workflow (ci.yml)
├── CHANGELOG.md / THIRD-PARTY.md / SECURITY.md / CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
└── LICENSE                      # MIT
```

---

## 12. Performance

Runtime performance currently has only bar-chart sample timings from headless Chrome; line/pie charts, Chinese OCR and mobile-device latency are not measured, so no estimates are filled in. Below are current reproducible build, test and benchmark measurements.

Test environment: Apple M5 Max, macOS (darwin), Node.js v22.23.4, pnpm 12.31.0; date 2026-12-28.

Method: `pnpm test`, `pnpm build`, `pnpm build:single`, `pnpm bench`; values read from Vite output and directory sizes.

| Metric | Value | Baseline |
| --- | --- | --- |
| Unit tests | 11 files / 37 tests all passed | None |
| Single-file offline bundle | `chartear.html` 165.21 kB (55.28 kB gzip) | None |
| PWA precache | 8 entries / 161.70 KiB (OCR assets excluded from precache) | None |
| Single-file build time | 62 ms (Vite output) | None |
| Sample chart end-to-end | 475–488 ms total (geometry ~270 ms, OCR ~200 ms, fuse+verify ~3 ms; M5 Max headless Chrome, incl. first worker load) | First sentence ≤ 3s target |
| Benchmark skeleton | 6-case sample dataset generates `docs/bench.md` (7 metrics + 3 failure cases; sample data, not official metrics) | None |

Bottleneck analysis: the 165.21 kB single-file artifact is still well under the 500 kB first-screen JS budget; the main runtime cost is the first OCR worker/WASM load. Tuning plan: track the impact of Chinese OCR (RapidOCR/ONNX) and model loading on first screen against the bundle budget in [Handbook §21](./docs/handbook.md).

---

## 13. Security and Privacy

Data collection and storage: this version collects, uploads, and stores no images, text, or personal information; there are no accounts, cookies, analytics scripts, or telemetry; the repository contains no server components.

Transport encryption: the app makes no network requests (dependencies and sample images are bundled with the build); deployers serve the static site over HTTPS.

Permission model: this version requests no browser permissions. Camera or file-picker permissions will be requested on demand when upload lands in W1, and used only for that recognition.

Known risks: starting in W1, external images will be parsed in the browser; malformed images may cause parse failures or high memory use, so input size limits and processing timeouts are planned; dependency supply-chain risk is mitigated by locking versions in `pnpm-lock.yaml` and recording new dependencies in [THIRD-PARTY.md](./THIRD-PARTY.md).

Vulnerability reporting: privately via GitHub Security Advisories; see [SECURITY.md](./SECURITY.md).

---

## 14. Compatibility

| Dimension | Supported range | Verification status |
| --- | --- | --- |
| OS (development and build) | macOS, Linux, Windows | macOS verified (2026-12-28); Linux and Windows unverified |
| Node.js | `>=22` | v22.23.4 verified; other 22.x unverified |
| Package manager | pnpm `12.31.0` | Verified |
| Browser (build artifact) | Modern browsers supporting ES2022 (recent Chrome, Edge, Safari, Firefox) | Verified only in desktop headless Chrome; Safari/Firefox and mobile are unverified; a three-device E2E matrix is planned for W3 |
| Screen readers | VoiceOver (iOS, macOS), TalkBack (Android) | Unverified; acceptance checklist in Handbook §19 |
| Database | Not applicable | No server or database |

Explicitly unsupported: Internet Explorer; old browsers without WebAssembly (the exact minimum version will be set after W1 measurements); devices without WebGPU do not enable Tier 1 enhancement (they degrade to Tier 0 by design rather than becoming unusable).

---

## 15. Known Issues and Limitations

**Known issues**

| Issue | Impact | Workaround | Tracking |
| --- | --- | --- | --- |
| Only bar charts with colored/dark solid vertical bars are recognized; line/pie charts report unsupported | Chart scope | Use bar charts; line/pie planned for W2 | [issues](https://github.com/ntars/chartear/issues) |
| OCR ships only the eng language pack (digits/years/ticks); Chinese titles and axis labels are not read, `title` stays empty | Topic and axis names | None; Chinese OCR pending RapidOCR or extra language packs | [issues](https://github.com/ntars/chartear/issues) |
| Single-file `chartear.html` does not include OCR assets; copying it alone degrades to geometry-only (no values) | Offline distribution | Copy the `ocr/` directory alongside, or deploy the full `dist/` | [issues](https://github.com/ntars/chartear/issues) |
| `pnpm bench` at skeleton stage runs only the built-in 6-case sample set with precomputed predictions; metrics do not represent real recognition accuracy | Benchmark scope | Point `--dataset <dir>` at your own dataset; the real synthetic set and pipeline hookup are pending W3 | [issues](https://github.com/ntars/chartear/issues) |
| No browser E2E tests; CI runs static gates only (typecheck, lint, format, unit tests, builds, benchmark skeleton) | Regression verification | Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` locally before committing | [issues](https://github.com/ntars/chartear/issues) |
| Tier 1 VLM has only the interface and fallback skeleton; no real model is connected | Enhancement capability | Stay on Tier 0; model integration is pending W3 | [issues](https://github.com/ntars/chartear/issues) |

**Current limitations**

Chinese UI and speech only; currently bar charts only (line/pie planned); OCR covers digits/Latin only, so Chinese titles and axis names are not read; settings are stored locally in the browser and not synced; exports are minimal locally generated files; verification only indicates whether multiple evidence paths agree and is not a professional conclusion.

**Unimplemented features**

| Feature | Status | Planned status |
| --- | --- | --- |
| Line and pie chart geometry and exploration | Not implemented; scheduled for W2 | Scheduled (W2) |
| Chinese title/axis OCR (RapidOCR or extra language packs) | Not implemented; currently only the Tesseract eng pack | Scheduled (W3) |
| Phone-photo robustness (tilt/glare/low clarity) | Not implemented; scheduled for W2–W3 | Scheduled (W3) |
| Tier 1 multimodal model lazy loading | Only the pluggable backend interface and silent fallback skeleton exist; no real model yet | Scheduled (W3) |
| Synthetic benchmark set and metrics scripts | Skeleton exists (6-case sample set + metrics + report + CLI); 300-image synthetic set and real pipeline not connected | Scheduled (W3) |
| Verification report export | Minimal JSON/HTML export exists; layout finalisation and history archive not done | Scheduled (W3) |
| Browser E2E tests and CI | CI static gates exist (`.github/workflows/ci.yml`); browser E2E not built | Scheduled (W4) |

---

## 16. Changelog

Version changes follow semantic versioning and the Keep a Changelog structure; full history is in [CHANGELOG.md](./CHANGELOG.md) (Chinese).

---

## 17. Roadmap

> Items below are plans, not delivery commitments; actual scope and timing follow release records. Plans map to weeks in [Handbook §22](./docs/handbook.md).

| Planned item | Status | Target version |
| --- | --- | --- |
| Stage 0: monorepo skeleton, Chart-IR v0.1, landing page, PWA and single-file builds | Done | 1.0.0-alpha.0 |
| Bar chart Tier 0 end-to-end (upload → geometry and OCR → Chart-IR → narration → exploration → verification → rule-based Q&A) | Done (W1 demo) | 1.0.0-alpha.1 |
| Skeleton completion: VLM backend interface, bench script, settings, JSON/HTML export, CI workflow | Done | 1.0.0-alpha.2 |
| Automated deployment: GitHub Pages workflow, EdgeOne `edgeone.json`, configurable `VITE_BASE`, reproducible OCR asset preparation | Done | 1.0.0-alpha.3 |
| Line and pie charts, verification rules v1 polish, export finalisation | Not started | 1.0.0-alpha.4 |
| Tier 1 lazy model loading, full screen-reader acceptance, synthetic benchmark run | Not started | 1.0.0-alpha.5 |
| Full features in single-file offline bundle, three-device E2E, metrics report | Not started | 1.0.0-alpha.6 |
| Full 3 chart types, verification and Q&A, screen-reader acceptance, public deployment | Not started | 1.0.0 |

---

## 18. Contributing

- Environment: Node.js `>=22`, run `corepack enable && pnpm install`; see [CONTRIBUTING.md](./CONTRIBUTING.md) (Chinese).
- Branch model: `main` is the only trunk; do not create `feat/*`, `fix/*`, or `develop` branches.
- Commit convention: Conventional Commits, e.g. `feat(verify): 柱状图刻度线性自检`.
- PR requirements: one thing per PR; `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` all pass; changes touching product rules or data contracts update `docs/handbook.md` or add an ADR.
- Code of conduct: see [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) (Chinese).
- Issue templates: see [.github/ISSUE_TEMPLATE/](./.github/ISSUE_TEMPLATE/) (Chinese).

---

## 19. License

Copyright © 2026 ChartEar contributors. Licensed under MIT.

This project is licensed under MIT; see [LICENSE](./LICENSE) for the full text. Model weights retain their own licenses (see Handbook Appendix C).

---

## 20. THIRD-PARTY.md Compliance Statement

This project uses third-party components; a summary of their licenses and copyright notices is in [THIRD-PARTY.md](./THIRD-PARTY.md). This chapter does not replace the THIRD-PARTY.md file.

---

## Documents

- [Handbook `docs/handbook.md`](./docs/handbook.md) — product definition, interaction spec, Chart-IR, three-path extraction, verification rules, evaluation system, schedule, and team roles (single master document, Chinese)
- [Naming and metadata `docs/naming.md`](./docs/naming.md) — repository name, description, topics, and version policy (Chinese)
- [Architecture decision records](./docs/adr/) — ADR-0001 browser-only zero-server, ADR-0002 Tier 0 without large models, ADR-0003 monorepo skeleton (Chinese)
- [Contributing](./CONTRIBUTING.md) · [Changelog](./CHANGELOG.md) · [Security](./SECURITY.md) · [Code of Conduct](./CODE_OF_CONDUCT.md) · [Third-party notices](./THIRD-PARTY.md) (Chinese)
