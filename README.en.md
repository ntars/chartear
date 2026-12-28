[简体中文](./README.md) | [English](./README.en.md)

<div align="center">

  <h1>ChartEar</h1>

  [![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![status](https://img.shields.io/badge/status-pre--alpha-orange?style=flat-square)](./CHANGELOG.md)
  [![node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

  **Repository description**: 听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.

  **Topics**: `accessibility` `a11y` `assistive-technology` `blind` `low-vision` `screen-reader` `chart` `chart-reader` `data-visualization` `sonification` `haptics` `pwa` `offline-first` `web-accessibility` `typescript` `preact` `vite` `mit-license`

  **One-line positioning**: A browser-only chart reader that turns charts into structured information blind users can hear, feel, query, and verify.

  [Use online](https://ntars.github.io/chartear/) · [Project overview](./PROJECT.md) (Chinese) · [Weekly progress](./docs/weekly/) (Chinese) · [Overview](#2-project-overview) · [Core characteristics](#4-core-characteristics) · [Quick start](#8-quick-start) · [Known issues and limitations](#15-known-issues-and-limitations) · [Roadmap](#17-roadmap) · [Handbook](./docs/handbook.md) (Chinese) · [Contributing](#18-contributing)

</div>

> **Current status (2026-12-28)**: all three chart types end-to-end at Tier 0, Chinese OCR, Tier 1 VLM hookup, full web features, an offline bundle and a real benchmark, version `1.0.0-alpha.7`. **Bar, line and pie charts** all run the full loop in the browser: upload/sample → geometry + Chinese OCR → Chart-IR → verification → spoken narration → finger/keyboard exploration → rule-based Q&A and voice-dictated questions. **Tier 1** lazily loads `SmolVLM-500M-Instruct` (q4) on WebGPU-capable devices to fill gaps only, and silently falls back to Tier 0 when WebGPU is missing, loading fails, or a single inference exceeds 20 s; on headful Chrome (Apple Metal WebGPU) loading (18.45 s) and one inference (3.25 s) completed, but output under the generic prompt has not yet parsed into JSON. **Verification-driven re-checks and an ablation study** (alpha.7): on top of the tick-strip region re-check and multi-candidate label re-crops, the pipeline rebuilds a suspicious y-axis tick model from per-position re-crop candidates and targeted pie-legend re-checks now complete single-character truncations and short Latin garbles; all remaining 4 degraded failures are cleared; dual-axis and stacked charts are no longer silently read as single-axis/single-bar — they are flagged as unsupported and down-weighted (dual-axis confidence ≤ 0.6, stacked ≤ 0.5). `pnpm bench:compare` reports the with/without-verification comparison (0 failing cases vs 64; fault recall / explainability 100% vs 0%), and the release archive lives at `docs/bench/v1.0.0-alpha.7.md`. **Real 300-image synthetic benchmark** (`pnpm bench:real`): classification 100%, structure 100%, median value error 0% / P90 0%, conflict recall 100%, false-positive rate 0%, QA 100%, median 444 ms / P90 613 ms per case, 0 failing cases; **60-image degraded set** (`pnpm bench:degraded`, 10 each of blur / rotate / JPEG / low-res / glare / tint): classification 100%, structure 100%, median value error 0% / P90 0%, false positives 0%, QA 100%, median 648 ms / P90 1285 ms, 0 failing cases. **Offline bundle** `pnpm package:offline` produces `apps/web/dist-offline/` and `dist-offline.zip` (11 files, 10.33 MB, with OCR assets and samples, usable offline); browser E2E (`pnpm e2e` / `pnpm e2e:offline`) runs in CI. **Automated deployment** is wired up: push to `main` triggers GitHub Pages (<https://ntars.github.io/chartear/>) and EdgeOne Pages (`edgeone.json`). Still unverified: real phone photos / camera captures, full screen-reader acceptance, Tier 1 output parsing; dual-axis/stacked charts are only flagged, not parsed; see Chapter 15 and [CHANGELOG.md](./CHANGELOG.md).

---

## 1. Project Name and Positioning

| Item | Content |
| --- | --- |
| Chinese name | 听图 |
| English name | ChartEar (repository and npm scope prefix `chartear`) |
| Project type | Accessible reader (PWA) and reusable core (npm packages) |
| Intended users | Blind and low-vision readers; teachers, editors, and data workers who need charts to be understandable by screen readers |
| Outputs | Structured Chart-IR objects, overview-to-detail spoken narration, sonified and haptic exploration indexes, and verification results with source and confidence |
| Current version | `1.0.0-alpha.7` (`package.json`); no tags are published before `1.0.0` |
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
| Single-file offline bundle | Can be copied to a USB drive or intranet share and used offline | `pnpm build:single` produces `apps/web/dist-single/chartear.html` (235.85 kB measured on 2026-12-28, 79.74 kB gzip); `pnpm package:offline` also bundles a complete offline package (`dist-offline/` and `dist-offline.zip`, 11 files, 10.33 MB, with OCR assets and samples) |
| Degraded-input robustness | Main flow stays usable under six degradations (tilt, blur, JPEG, low resolution, glare, tint); failures are reported honestly as conflicts, and conflicts trigger targeted re-checks (including tick-model rebuilding and pie-legend completion) before being kept | `pnpm bench:degraded`: 60 degraded cases, classification 100%, structure 100%, value P90 0.0%, false positives 0.0%, QA 100%, 0 failing cases; see `docs/bench-degraded.md` and `docs/bench/v1.0.0-alpha.7.md` |
| Tiered degradation | Tier 0 works fully with OCR, geometry, and rules alone; large models are optional | [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); `detectTier()` selects the tier; WebGPU devices lazily load `SmolVLM-500M-Instruct`, falling back to Tier 0 on failure or timeout |

**Limitations**

| Limitation | Impact | Workaround |
| --- | --- | --- |
| Not yet validated on real phone photos or camera captures (a 60-case synthetic degraded set covers blur / rotate / JPEG / low-res / glare / tint; currently 60/60 pass) | Camera use may fail or drift in value | Prefer clean screenshots or scans; real captures have not been quantified (stated as such in the ablation report) |
| Dual-axis and stacked charts are not parsed numerically | Only the left axis / whole bar is read | When detected, the app says “the right-hand numbers may not match” / “I cannot read the individual segments” and lowers confidence (dual-axis ≤ 0.6, stacked ≤ 0.5) |
| Tier 1 VLM output not yet usable | Headful Chrome with hardware WebGPU loads and runs one inference (3.25 s), but the generic prompt output does not parse into JSON and returns empty readings; `model.generate` still stalls headless | VLM is an optional enhancement only; failures/timeouts fall back to Tier 0 after 20 s; prompt needs SmolVLM-specific tuning |
| No real blind-user testing yet | Gestures, sonification mapping, and phrasing are design assumptions | Plan to invite 2–3 real users for remote trials |
| Planned types cover only bar, line, and pie charts | Other chart types are out of scope for 1.0 | None; unsupported chart types must be reported clearly to the user (planned behavior) |
| Chinese UI and Chinese narration only | Unusable for non-Chinese users | None; English and other languages are out of scope for 1.0 |
| Only the `main` branch, no parallel branches | Concurrent developers must coordinate branches themselves | Run the full gate locally before committing and commit in small steps |

---

## 3. Core Features

Features available in the current version (`1.0.0-alpha.7`, 2026-12-28):

- Upload or pick a sample chart and hear an overview: upload PNG/JPG/SVG or click the bar / line / pie sample; it speaks chart type, point count, max/min, trend or shares, and the Chinese title. Status: implemented (bar, line, pie; Tier 0 geometry + Chinese OCR).
- Finger exploration: slide over the chart; pitch follows value, pan follows horizontal position; line charts glide between points, pie charts explore by slice; pausing reads the point; tap pins it; arrow keys + Space work too; the pitch range is switchable in settings. Status: implemented (all three chart types).
- Text and voice questions: preset chips and an input box return answers citing points; browser speech dictation is supported (with a hint to type when unavailable). Status: implemented (rule-based, 10 intent classes).
- Self-verification: 8 rules with per-type thresholds (bar 5%, line 8%, pie 5 percentage points, plus pie sum-to-100 check; `point_count` cross-checks points against x-axis ticks and `axis_linear` applies the log-regression criterion on log axes), outputting pass/attention, one-line human conflict explanations and overall confidence; degraded images also get a tick-strip region re-check and multi-candidate label re-crops, and a conflict is kept only when the re-check still disagrees. Status: implemented (all three chart types); dual-axis or stacked charts detected are explicitly flagged in verification and down-weighted (dual-axis ≤ 0.6, stacked ≤ 0.5) without parsing the right axis or segments.
- Tier 1 VLM enhancement: on WebGPU-capable devices it lazily loads `SmolVLM-500M-Instruct` (q4) in the background and only fills title, axis names and missing points without overwriting geometry/OCR; falls back to Tier 0 without WebGPU, on failure, or after a 20 s timeout. Status: hooked up; headful Chrome (Apple Metal WebGPU) loaded in 18.45 s and completed one inference in 3.25 s, but output did not parse into JSON (empty readings); generation still stalls headless and times out.
- Verification report export: Chart-IR JSON and a self-contained readable HTML report (overview, verification, per-point table, rule details). Status: implemented.
- Settings and recent history: speech rate (0.8–2.0), dwell delay (300–800 ms), exploration pitch range, and basic-only mode; recent items live in local IndexedDB (max 20, clearable); a 30-second tutorial. Status: implemented.
- Benchmark scripts: `pnpm bench:real` drives the real pipeline over 300 synthetic cases (100 bar / 100 line / 100 pie, 60 faulty, covering `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer`) in headless Chromium and writes `docs/bench.md` (per-type breakdown, confusion matrix, timing, failure classes) plus a `cases.json` snapshot; `pnpm bench:degraded` runs 60 degraded cases (blur / rotate / JPEG / low-res / glare / tint) and writes `docs/bench-degraded.md`; `pnpm bench:compare` runs the with/without-verification ablation and writes `docs/bench-compare.md`; `pnpm bench:all` reruns everything and archives to `docs/bench/v<version>.md`; `pnpm bench` recomputes offline from a snapshot. Status: implemented.
- Single-file and offline bundle: `pnpm build:single` produces one HTML file (235.85 kB, 79.74 kB gzip); `pnpm package:offline` packages `apps/web/dist-offline/` and `dist-offline.zip` (11 files, 10.33 MB, including `chartear.html`, `ocr/`, `samples/` and `README.txt`), which runs fully (with Chinese OCR) once extracted and opened. Status: implemented; browser E2E covers both the PWA and the offline bundle.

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
- **Evidence**: `pnpm build` on 2026-12-28 produced a PWA (first-screen JS 228.37 kB / 77.40 kB gzip, 8 precache entries / 230.69 KiB); `pnpm build:single` produced a 235.85 kB single file; `pnpm package:offline` produced a 10.33 MB offline package (11 files) and a 10.33 MB zip; no server code in the repository.

### 4.3 Accessibility built into the landing page baseline

- **Value**: Screen-reader users opening the link immediately find the heading, description, and button states instead of a page of images and blank space; state changes are announced via `role="status"`.
- **Implementation**: Semantic `main`, `header`, `section`, `h1`/`h2`, `aria-labelledby`, and `aria-describedby`; buttons use native `button` elements with visible focus styles, and state changes are announced via `role="status"`/`role="alert"`.
- **Differentiation**: Most prototypes add accessibility at the end; this project treats accessibility semantics as the first version of the landing page, and later components extend under the acceptance checklist in [Handbook §19](./docs/handbook.md).
- **Evidence**: [apps/web/src/app.tsx](./apps/web/src/app.tsx), [apps/web/index.html](./apps/web/index.html); after `pnpm dev` the page title is “听图 ChartEar” and the status text is readable by screen readers.

### 4.4 Tiered degradation, optional hardware requirements

- **Value**: Budget phones and old browsers are not shut out for lacking WebGPU; multimodal models load only when the device has the compute, so no user is tied to a large model.
- **Implementation**: `detectTier()` checks WebGPU and memory (≥4 GB) to pick `tier0`/`tier1`; Tier 0 uses OCR, pixel geometry and rules for all three chart types; Tier 1 lazily loads transformers.js (CDN ESM, not in the bundle) and `SmolVLM-500M-Instruct` q4 in the background, filling missing fields only, with silent fallback on failure or timeout.
- **Differentiation**: In-browser VLM approaches (transformers.js-style) typically assume a decent GPU and network; this project defines VLMs as an enhancement layer, not a requirement, so Tier 0 stands alone.
- **Evidence**: [packages/extract-vlm/src/index.ts](./packages/extract-vlm/src/index.ts) and [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); without WebGPU `loadWebGpuVlm()` returns `unavailable` and loads nothing; a single inference times out after 20 s (`VLM_RUN_TIMEOUT_MS`); the 300-case synthetic benchmark reaches 100% classification and 100% structure at Tier 0 with VLM disabled; the 60-case degraded set reaches 100% classification and 100% structure; in the ablation Tier 0 stands alone (Tier 1 unquantified, no VLM runtime in headless environments).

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
| OCR | tesseract.js `^7.0.0` (local assets, `eng 4.0.0_fast` + `chi_sim 4.0.0_fast`; `CHARTEAR_CHI_SIM_MODEL=best` switches to `4.0.0_best`) | per `apps/web/package.json` | In-browser OCR |
| VLM (optional) | `@huggingface/transformers@3.8.1` (CDN runtime) + `SmolVLM-500M-Instruct` q4 | not bundled | Tier 1 lazy-load enhancement |
| Benchmark and E2E driver | playwright-core | `^1.66.1` (devDependency) | Headless Chromium for `pnpm bench:real`, `pnpm bench:degraded` and `pnpm e2e` / `pnpm e2e:offline` |
| Testing | Vitest | `^5.1.2` | Unit tests (20 files, 100 tests) |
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
 Test Files  20 passed (20)
      Tests  100 passed (100)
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
- **OCR asset preparation**: `pnpm fetch:ocr` copies the `tesseract.js` worker and wasm core from local `node_modules` into `apps/web/public/ocr` (offline, reproducible) and downloads the `eng 4.0.0_fast` and `chi_sim` language packs from the network (3 mirrors with fallback + gzip validation; valid files are skipped on re-runs); `chi_sim` defaults to `4.0.0_fast` (1.73 MB), 5 files in total, about 9.7 MB; `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` switches back to `4.0.0_best` (11.43 MB, re-downloaded automatically via the `tessdata/.chi_sim-model` stamp). OCR assets are not committed and not precached by the Service Worker; they ship inside `dist/ocr/`.
- **Local check**: `pnpm build && pnpm preview` then open `http://localhost:4173/chartear/`; `VITE_BASE=/ pnpm build && VITE_BASE=/ pnpm preview` simulates a root-path deployment.
- **Offline distribution**: `pnpm build:single` outputs `apps/web/dist-single/chartear.html` (without OCR assets); `pnpm package:offline` outputs `apps/web/dist-offline/` and `apps/web/dist-offline.zip` (11 files, 10.33 MB, including `chartear.html`, `ocr/`, `samples/` and `README.txt`), which runs fully once extracted. Neither distribution mode needs a container or a backend.

---

## 8. Quick Start

### 8.1 Run the app locally

Before the first run, download the local OCR assets (worker, WASM core, `eng` and `chi_sim` language packs; about 9.7 MB in 5 files, git-ignored):

```bash
pnpm fetch:ocr
```

```bash
pnpm dev
```

On the page, click any of the bar / line / pie samples; within a few seconds the result, exploration canvas, verification panel, Q&A and per-point table appear.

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

### 8.3 Run the benchmark

```bash
pnpm bench:real
```

Opens the Vite dev fixture page `apps/web/bench.html` in headless Chromium, rasterises the 300 synthetic cases (generated by `packages/bench/src/synthetic.ts`: 100 bar / 100 line / 100 pie, 60 faulty) and runs the real `analyzeChart` pipeline on each to produce predictions live, then writes `docs/bench.md` and the `packages/bench/datasets/synthetic-300/cases.json` snapshot. Requires a local Chromium/Chrome (auto-detected from cache directories, or set `CHROME_PATH`). `--limit <n>` samples the first n cases, `--no-write` skips writing, `--concurrency <n>` tunes parallelism.

Offline recomputation reads a saved `cases.json` snapshot and computes metrics without a browser. For the real snapshot use:

```bash
pnpm bench --dataset packages/bench/datasets/synthetic-300 --no-write
```

Without `--dataset` it reads the 6-case skeleton set (`packages/bench/datasets/skeleton`) to verify the dataset → metrics → report chain; `--out <file>` changes the output path (default `docs/bench.md`). The synthetic set consists of clean programmatic SVGs and does not represent real camera photos.

60 degraded cases (10 each of blur / rotate / JPEG / low-res / glare / tint; 20 per chart type, every type covering all six degradations):

```bash
pnpm bench:degraded
```

The same driver applies degradations on the fly in headless Chromium and runs the real pipeline, writing `docs/bench-degraded.md` and `packages/bench/datasets/degraded-60/cases.json`; it accepts `--limit <n>`, `--no-write`, `--concurrency <n>` and `--only <id,...>`. The degraded set injects no faults, so the report and CLI show “not applicable (no injected faults)” for conflict recall; offline recomputation uses `pnpm bench --dataset packages/bench/datasets/degraded-60 --no-write`.

### 8.4 Offline bundle and browser end-to-end tests

```bash
pnpm package:offline   # build:single + package dist-offline/ and dist-offline.zip
pnpm e2e               # headless Chromium opens the PWA build (PWA mode)
pnpm e2e:offline       # headless Chromium opens the offline bundle
```

`pnpm package:offline` runs `pnpm build:single`, copies `chartear.html`, `ocr/` and `samples/` from `dist-single/` into `apps/web/dist-offline/`, writes `README.txt`, and builds `apps/web/dist-offline.zip` with a pure-JS stored zip writer (`scripts/lib/zip.ts`). `pnpm e2e` and `pnpm e2e:offline` each start a built-in static server mapping `apps/web/dist` (base `/chartear/`) and `apps/web/dist-offline` (entry `/chartear.html`) respectively; they check the three sample charts' overviews, rule-based Q&A and the verification panel, and intercept network requests: optional Tier 1 jsDelivr / HF hosts are only counted, any other external request fails the run. Both E2E runs are part of `.github/workflows/ci.yml`.

---

## 9. Configuration

There are two build-time environment variables plus one OCR asset variable used only by `pnpm fetch:ocr`; everything else is determined by build commands and `apps/web/vite.config.ts`.

| Variable | Default | Purpose | Example |
| --- | --- | --- | --- |
| `VITE_BASE` | `/chartear/` for build/preview; `/` for dev; `./` for single file | Deployment base path, applied to asset URLs, Service Worker scope, manifest `start_url` and OCR asset paths | `VITE_BASE=/ pnpm build` (root-domain deployment, e.g. EdgeOne Pages) |
| `VITE_VLM_HOST` | empty (uses `https://hf-mirror.com/`) | Tier 1 model weight source; overrides the default mirror and `localStorage["chartear.vlmHost"]` | `VITE_VLM_HOST=https://huggingface.co/ pnpm build` |
| `CHARTEAR_CHI_SIM_MODEL` | empty (`chi_sim 4.0.0_fast`, 1.73 MB) | Used only by `pnpm fetch:ocr`; set to `best` to switch to `4.0.0_best` (11.43 MB), re-downloaded automatically via the `tessdata/.chi_sim-model` stamp | `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` |

| Build mode | Command | Output | Path base |
| --- | --- | --- | --- |
| PWA (project page) | `pnpm build` | `apps/web/dist/` | `/chartear/` |
| PWA (root path) | `VITE_BASE=/ pnpm build` | `apps/web/dist/` | `/` |
| Single file | `pnpm build:single` | `apps/web/dist-single/chartear.html` | `./` |
| Offline bundle | `pnpm package:offline` | `apps/web/dist-offline/` and `apps/web/dist-offline.zip` | `./` |
| Development | `pnpm dev` | In-memory server | `/` |

Configuration precedence: environment variable > build-mode default. Hot reload: not supported; when config keys (such as verification thresholds or model lists) are introduced, their names, defaults, and precedence will be registered here.

---

## 10. API and Module Reference

All eight kernel packages are usable (exports live in each package's `src/index.ts`); below uses the foundational `@chartear/ir` as an example.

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

Module status (2026-12-28, `1.0.0-alpha.7`): `@chartear/ir`, `@chartear/verify`, `@chartear/narrate`, `@chartear/extract-geo`, `@chartear/extract-ocr` and `@chartear/media` have real implementations for bar, line and pie charts (Chinese OCR, per-type verification thresholds, line glissando and pie-slice exploration; alpha.7 adds y-axis tick-model rebuilding, targeted pie-legend completion, dual-axis/stacked detection with explicit verification flags and down-weighting, plus tick-strip region re-checks, multi-candidate label re-crops and label-precision adoption in fusion); `@chartear/extract-vlm` has real lazy model loading (`loadWebGpuVlm`: CDN ESM + `SmolVLM-500M-Instruct` q4, 20 s per-inference timeout, silent fallback) plus the pluggable backend contract; `@chartear/bench` has the 300-case synthetic generator (four fault types), the 60-case degraded set, real-pipeline report metrics (per-type, confusion matrix, failure classes, timing) and offline snapshot recomputation. Signatures follow each package's `src/index.ts`; the full plan is in [Handbook §11–§14](./docs/handbook.md) (Chinese).

---

## 11. Directory Structure

```text
chartear/
├── apps/web/                    # PWA (Vite + Preact): upload, four modes, exploration, Q&A, verification, settings, export, recents
│   ├── bench.html               # Benchmark fixture page (vite dev only, not in the product build)
│   ├── public/samples/          # Self-made samples bar.svg / line.svg / pie.svg (MIT)
│   ├── src/deskew.ts            # Skew estimation (shear projection variance) and deskewed bitmap
│   └── src/{ui,explore,qa,verify,settings,export}/  # UI components, settings and export
├── packages/
│   ├── ir/                      # Chart-IR v0.1 schema + invariants + fuse (three chart types) + unit tests
│   ├── verify/                  # 8 rules with per-type thresholds + confidence aggregation + conflict phrasing + unit tests
│   ├── narrate/                 # Chinese templates: overview / point / answer (three chart types) + unit tests
│   ├── extract-geo/             # Pixel geometry: bar / line (with dot markers) / pie slices + unit tests
│   ├── extract-ocr/             # Local Tesseract.js OCR (eng+chi_sim, two-pass bleaching merge) + unit tests
│   ├── extract-vlm/             # Lazy loadWebGpuVlm + describeChart + timeout fallback + unit tests
│   ├── media/                   # WebAudio pitch/pan/pulse + explorer (bar/line/pie) + unit tests
│   └── bench/                   # Synthetic generator / metrics / real-pipeline report / offline snapshot / CLI + sample set + unit tests
├── docs/
│   ├── handbook.md              # Handbook (single master document, Chinese)
│   ├── bench.md                 # Synthetic benchmark report (pnpm bench:real, real pipeline, 300 cases)
│   ├── bench-degraded.md        # Degraded benchmark report (pnpm bench:degraded, real pipeline, 60 cases)
│   ├── naming.md                # Naming, repository description, topics
│   └── adr/                     # Architecture decision records (0001–0004)
├── scripts/                     # demo-ir.ts, bench-real.ts, e2e.ts, package-offline.ts, fetch-ocr-assets.mjs, lib/, scripts README
├── .github/                     # Issue templates and CI / Deploy Pages workflows
├── CHANGELOG.md / THIRD-PARTY.md / SECURITY.md / CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
└── LICENSE                      # MIT
```

---

## 12. Performance

Runtime performance currently has only desktop headless-browser end-to-end timings (300 synthetic cases and sample charts); real phone photos and mobile-device latency are not measured, so no estimates are filled in. Below are current reproducible build, test and benchmark measurements.

Test environment: Apple M5 Max, macOS (darwin), Node.js v22.23.4, pnpm 12.31.0; date 2026-12-28.

Method: `pnpm test`, `pnpm build`, `pnpm build:single`, `pnpm package:offline`, `pnpm e2e`, `pnpm e2e:offline`, `pnpm bench:real`, `pnpm bench:degraded`, `pnpm bench --no-write`; values read from Vite output, reports and snapshots.

| Metric | Value | Baseline |
| --- | --- | --- |
| Unit tests | 20 files / 100 tests all passed | None |
| PWA first-screen assets | JS 228.37 kB (77.40 kB gzip), CSS 6.92 kB (1.98 kB gzip) | First-screen JS ≤ 500 kB |
| Single-file offline bundle | `chartear.html` 235.85 kB (79.74 kB gzip) | None |
| Full offline bundle | `dist-offline/` 11 files, 10.33 MB; `dist-offline.zip` 10.33 MB (with OCR assets and samples) | None |
| OCR assets | 5 files, about 9.7 MB (`chi_sim 4.0.0_fast` 1.73 MB); about 19.9 MB when manually switched to `best` | Handbook §21 “OCR model ≤ 15 MB” |
| PWA precache | 8 entries / 230.69 KiB (OCR assets excluded from precache) | None |
| Build time | single file 84 ms; PWA ~0.1–0.3 s (Vite output) | None |
| Per-case end-to-end (synthetic set, client) | median 444 ms, P90 613 ms (geometry + OCR + fuse + verify + Q&A; headless Chromium, warm OCR worker); degraded set median 648 ms / P90 1285 ms (including tick-strip region re-check, per-position tick re-crops and label re-checks) | First sentence ≤ 3s target |
| Real 300-case synthetic benchmark | classification 100.0%, structure 100.0%, median value error 0.0% / P90 0.0%, conflict recall 100.0%, false positives 0.0%, QA 100.0%; 47.7 s total; 0 failing cases | All Handbook §20.2 preliminary targets met |
| Real 60-case degraded benchmark | classification 100.0%, structure 100.0%, median value error 0.0% / P90 0.0%, recall not applicable (no injected faults), false positives 0.0%, QA 100.0%; median 648 ms / P90 1285 ms; 0 failing cases | All preliminary targets met (value P90 ≤ 8%, structure ≥ 85%, QA ≥ 90%, false positives ≤ 10%) |
| Ablation (`docs/bench-compare.md`) | with verification 0 failing cases vs without verification 64 (61 synthetic + 3 degraded); injected-fault recall / explainability 100% vs 0%; degraded out-of-threshold point share 3.0% without verification, 0.0% with it | Shows the verification layer is not decoration (Handbook §20.3) |
| Browser E2E | `pnpm e2e` and `pnpm e2e:offline` pass: three sample charts, rule-based Q&A, verification; 0 unexpected external requests, 0 page errors | In CI |
| Offline recomputation | `pnpm bench --dataset packages/bench/datasets/synthetic-300 --no-write` and `--dataset packages/bench/datasets/degraded-60 --no-write` reproduce the metrics above | None |

Bottleneck analysis: the 235.85 kB single-file artifact and 228.37 kB PWA first-screen JS are well under the 500 kB budget; the main runtime cost is the first OCR worker, WASM and two language packs (about 9.7 MB, cached by the browser afterwards), plus one extra tick-strip region pass, per-position tick re-crops when ticks look suspicious, and multi-candidate label re-checks on degraded images (raising degraded per-case median to 648 ms / P90 1285 ms, still far below the 3 s target). The degraded set currently passes 60/60; real camera captures and a quantitative Tier 1 comparison are not yet available; bundle and model-loading budgets are tracked in [Handbook §21](./docs/handbook.md).

---

## 13. Security and Privacy

Data collection and storage: the project itself collects, uploads, and stores no images, text, or personal information; there are no accounts, cookies, analytics scripts, or telemetry; the repository contains no server components. Settings live in local `localStorage`; recent items (thumbnail + Chart-IR) and the optional VLM model cache live in local browser storage (IndexedDB / Cache Storage) and can be cleared from the settings panel.

Network requests:

| Scenario | Target | Notes |
| --- | --- | --- |
| Page and OCR assets | The site itself (same origin) | Worker, WASM and `eng`/`chi_sim` packs under `/ocr/`, hosted with the static site |
| Tier 1 VLM (only on WebGPU-capable devices with basic-only mode off) | `cdn.jsdelivr.net` (transformers.js library) and `hf-mirror.com` (model weights) | Downloads runtime and weights; the image is inferred in the browser and never uploaded; falls back to Tier 0 without WebGPU or after a 20 s timeout; model host overridable via `VITE_VLM_HOST` or `localStorage["chartear.vlmHost"]` |
| Voice-dictated questions (only on user click) | Determined by the browser's `SpeechRecognition` implementation (Chrome / Edge may send audio to the browser vendor's speech service) | Project code sends no audio; offline use cannot be guaranteed and the UI says so; keyboard or system IME dictation works instead |

Transport encryption: deployers serve the static site over HTTPS; VLM dependencies are fetched from HTTPS CDNs.

Permission model: microphone permission is requested only when the user clicks voice input, for that dictation; camera or file-picker permission is requested on demand for upload and used only for that recognition.

Known risks: external images are parsed in the browser, so malformed images may cause parse failures or high memory use; input size and processing steps are bounded. Tier 1 relies on third-party CDNs (can be pointed at a self-hosted mirror); dependency supply-chain risk is mitigated by locking versions in `pnpm-lock.yaml` and recording new dependencies in [THIRD-PARTY.md](./THIRD-PARTY.md).

Vulnerability reporting: privately via GitHub Security Advisories; see [SECURITY.md](./SECURITY.md).

---

## 14. Compatibility

| Dimension | Supported range | Verification status |
| --- | --- | --- |
| OS (development and build) | macOS, Linux, Windows | macOS verified (2026-12-28); Linux and Windows unverified |
| Node.js | `>=22` | v22.23.4 verified; other 22.x unverified |
| Package manager | pnpm `12.31.0` | Verified |
| Browser (build artifact) | Modern browsers supporting ES2022 (recent Chrome, Edge, Safari, Firefox) | Verified in desktop headless Chromium (PWA and offline bundle E2E) and in headful Chrome on macOS with hardware WebGPU; Safari/Firefox and mobile are unverified |
| Voice dictation | Browsers implementing the Web Speech API (Chrome, Edge, etc.) | Falls back to a typing hint when unsupported; not cross-browser verified |
| Tier 1 VLM (optional) | Desktop Chrome / Edge, etc. with WebGPU | Headful Chrome (macOS, Apple Metal-3): loading 18.45 s, one inference 3.25 s completed, but output under the generic prompt did not parse into JSON (empty readings); headless generation still stalls (20 s timeout fallback to Tier 0); without WebGPU it falls back to Tier 0 |
| Screen readers | VoiceOver (iOS, macOS), TalkBack (Android) | Unverified; acceptance checklist in Handbook §19 |
| Database | Not applicable | No server or database; local `localStorage` and IndexedDB only |

Explicitly unsupported: Internet Explorer; old browsers without WebAssembly (the exact minimum version will be set after W1 measurements); devices without WebGPU do not enable Tier 1 enhancement (they degrade to Tier 0 by design rather than becoming unusable).

---

## 15. Known Issues and Limitations

**Known issues**

| Issue | Impact | Workaround | Tracking |
| --- | --- | --- | --- |
| Real phone photos / camera captures unverified; current samples are synthetic charts plus a 60-case synthetic degraded set | Real camera use may involve cropping, perspective or heavy glare | Prefer clean screenshots/scans; degraded-set metrics do not imply real-photo accuracy | [issues](https://github.com/ntars/chartear/issues) |
| 4/60 degraded cases fail and clean-chart false positives are 1.7%: low-res line tick misreads (2), pie legend/percent misreads (2) | Readings on very low-res text and pie legends | Verification reports the conflict honestly; tick-strip and multi-candidate label re-checks are in place; next steps are per-tick re-checks and pie legend re-checks | [issues](https://github.com/ntars/chartear/issues) |
| Chinese OCR defaults to `chi_sim 4.0.0_fast` (1.73 MB; 5 OCR files about 9.7 MB), and a few labels are still misread (e.g. `pie-025` “市场” → “市”) | A few labels | Cached by the browser after first use; `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` switches to the high-accuracy pack; verification flags labels needing confirmation | [issues](https://github.com/ntars/chartear/issues) |
| Single-file `chartear.html` does not include OCR assets; copying it alone degrades to geometry-only (no values) | Offline distribution | Use `pnpm package:offline` to get the complete offline bundle (`dist-offline/` or `dist-offline.zip`, with `ocr/`) | [issues](https://github.com/ntars/chartear/issues) |
| Tier 1 VLM output not yet usable: headful Chrome with hardware WebGPU loads and runs inference, but output does not parse into JSON; `model.generate` still stalls headless | VLM enhancement quality | Tune the prompt for SmolVLM's template; failures/timeouts fall back to Tier 0 after 20 s | [issues](https://github.com/ntars/chartear/issues) |
| The 300-case synthetic set covers `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer`, and 1 label misread remains (`pie-025`) | Benchmark coverage | Hand-craft more fault types (dual axis, stacked, occlusion) | [issues](https://github.com/ntars/chartear/issues) |
| Voice dictation relies on browser `SpeechRecognition` (some implementations send audio to vendor services) | Privacy and availability | No microphone until voice input is clicked; type or use system IME dictation instead | [issues](https://github.com/ntars/chartear/issues) |

**Current limitations**

Chinese UI and speech only; only bar, line and pie charts are supported (other chart types are explicitly reported unsupported); OCR covers `eng+chi_sim` only; Chinese titles/axis names are read, but legend names are occasionally misread; settings and recents stay in the local browser and are not synced; exports are locally generated single files; verification only indicates whether multiple evidence paths agree and is not a professional conclusion.

**Unimplemented features**

| Feature | Status | Planned status |
| --- | --- | --- |
| Real phone photos (camera captures) and perspective/crop robustness | Not implemented; a 60-case synthetic degraded set (blur / rotate / JPEG / low-res / glare / tint) exists, but real photo samples are missing | Not scheduled |
| Tier 1 prompt tuning (SmolVLM-specific JSON output) | Hardware WebGPU load and inference work (18.45 s / 3.25 s), output does not parse into JSON; headless still stalls (20 s timeout fallback) | Not scheduled |
| Full screen-reader acceptance (VoiceOver / TalkBack) | Not done | Scheduled (W4) |
| Three-device E2E (Safari/Firefox/mobile) | Currently headless Chromium E2E for the PWA and offline bundle only, in CI | Not scheduled |
| More fault types (dual axis, stacked, occlusion) and remaining degraded failures | Synthetic set covers four injected fault types; degraded false positives are down to 1.7% with 4/60 failures left (low-res ticks / pie legends) | Not scheduled |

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
| Line and pie chart pipeline, Chinese OCR (high-accuracy chi_sim pack + two-pass bleaching), Tier 1 VLM lazy loading hooked up, full web features (four modes / tutorial / cancel / history / export / voice dictation), real 300-case synthetic benchmark | Done | 1.0.0-alpha.4 |
| Degraded robustness (tilt correction, tick consensus, blur-resistant dots, conditional unsharp masking for blurry images), four fault types, real 60-case degraded benchmark, OCR assets trimmed to 9.7 MB, complete offline bundle, browser E2E in CI, headful hardware-WebGPU VLM measurement | Done | 1.0.0-alpha.5 |
| Verification-driven targeted re-checks (tick-strip region re-check, multi-candidate label re-crops, label-precision adoption in fusion), verification rule polish (point_count vs x-axis ticks, log-axis criterion), degraded 13→4 failures, false positives 15.0%→1.7%, P90 5.6%→0.0% | Done | 1.0.0-alpha.6 |
| Remaining 4 degraded failures cleared (y-axis tick-model rebuilding, pie-legend single-character/Latin completion), dual-axis/stacked detection with explicit verification down-weighting, with/without-verification ablation, `docs/bench/` release archive | Done | 1.0.0-alpha.7 |
| Real phone-photo samples and perspective robustness, Tier 1 prompt tuning, full screen-reader acceptance (VoiceOver / TalkBack), three-device E2E | Not started | 1.0.0-alpha.8 |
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

- [Project overview `PROJECT.md`](./PROJECT.md) — problem, approach, stack, current state, key files, verification (self-check) status and next validation steps (Chinese)
- [Weekly progress `docs/weekly/`](./docs/weekly/) — weekly notes on what was done, blockers, self-check status and next steps (Chinese)
- [Handbook `docs/handbook.md`](./docs/handbook.md) — product definition, interaction spec, Chart-IR, three-path extraction, verification rules, evaluation system, schedule, and team roles (single master document, Chinese)
- [Naming and metadata `docs/naming.md`](./docs/naming.md) — repository name, description, topics, and version policy (Chinese)
- [Architecture decision records](./docs/adr/) — ADR-0001 browser-only zero-server, ADR-0002 Tier 0 without large models, ADR-0003 monorepo skeleton, ADR-0004 degraded robustness and offline bundle revision (Chinese)
- [Contributing](./CONTRIBUTING.md) · [Changelog](./CHANGELOG.md) · [Security](./SECURITY.md) · [Code of Conduct](./CODE_OF_CONDUCT.md) · [Third-party notices](./THIRD-PARTY.md) (Chinese)
