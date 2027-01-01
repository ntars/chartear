[简体中文](./README.md) | [English](./README.en.md)

<div align="center">

  <h1>ChartEar</h1>

  [![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
  [![status](https://img.shields.io/badge/status-1.0.0-brightgreen?style=flat-square)](./CHANGELOG.md)
  [![node](https://img.shields.io/badge/node-%3E%3D22-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)

  **Repository description**: 听图 ChartEar：纯浏览器图表阅读器，为视障用户把图表转成可听、可摸、可问、可核验的信息。 | ChartEar: a browser-only chart reader for blind users — sonified, haptic, queryable and cross-verified.

  **Topics**: `accessibility` `a11y` `assistive-technology` `blind` `low-vision` `screen-reader` `chart` `chart-reader` `data-visualization` `sonification` `haptics` `pwa` `offline-first` `web-accessibility` `typescript` `preact` `vite` `mit-license`

  **One-line positioning**: A browser-only chart reader that turns charts into structured information blind users can hear, feel, query, and verify.

  [Use online](https://ntars.github.io/chartear/) · [One-pager](./docs/one-pager.md) (Chinese) · [Project overview](./PROJECT.md) (Chinese) · [Weekly progress](./docs/weekly/) (Chinese) · [Overview](#2-project-overview) · [Core characteristics](#4-core-characteristics) · [Quick start](#8-quick-start) · [Known issues and limitations](#15-known-issues-and-limitations) · [Roadmap](#17-roadmap) · [Handbook](./docs/handbook.md) (Chinese) · [Contributing](#18-contributing)

</div>

<div align="center">

  ![ChartEar demo: sample bar chart → overview → exploration → question → verification](./docs/assets/demo.gif)

  <sub>Demo GIF (10 s, `docs/assets/demo.gif`) · [Demo video draft, 1′37″](./docs/demo/chartear-demo-1.0.0.mp4) (scripted frames + synthesized narration; caveats in [docs/demo/README.md](./docs/demo/README.md), Chinese) · [Screenshots](./docs/assets/)</sub>

</div>

> **Current status (2027-01-02)**: version fixed at `1.0.0`. All three chart types (bar / line / pie) run the Tier 0 end-to-end pipeline with Chinese OCR, optional Tier 1 VLM, the complete web app (four mode tabs, tutorial, recents, settings, JSON/HTML export, voice dictation), offline / institution bundles, kernel tarballs and embedding. **Synthetic / degraded / perspective** (our own sets, reported separately): archived results are 300/300, 60/60 and 30/30 passing (`docs/bench/v1.0.0.md`); a same-environment comparison against `main` on 2027-01-02 gives 5 failing cases on the 300 synthetic set (0.4% false positives), 13 failing on the 60 degraded set (11.7% false positives) and 0 failing on the 30 perspective set (0% false positives) — identical to the `main` baseline, not a regression (current Chrome/OCR rendering differs from the old archives; `docs/bench.md` / `docs/bench-degraded.md` are kept unchanged). **External real-photo subset** (`pnpm bench:chartarena`, 72 Chinese ChartArena images, downloaded on demand, not committed, not in CI): IR 100.0%, chart-type accuracy 100.0%, lenient value recall micro 57.8% / macro 47.1%, verification pass 21 / warn 42 / fail 9 / none 0 (7/21 pass cases with gold values match every predicted value); bar 53.3% / line 59.8% / pie 57.2%; scanned print 79.5% / casual-print 42.9% / casual-hand-drawn 21.1%; median 1541 ms / P90 5043 ms (re-run after round 22's rotated x-axis category OCR and tick-position alignment; see [docs/bench-chartarena.md](./docs/bench-chartarena.md)). **Tier 1 VLM**: 13-sample quantitative comparison (`pnpm probe:vlm`, headful Chrome 159 + Apple Metal-3, single machine): Tier 0 chart type 13/13, values matched 63/70 (in order 59/70, all-correct 10/13) vs Tier 1 raw readings 4/70 (in order 2/70, chart type 0/13), gap-filling net gain +0, per-case median 772 ms vs 7785 ms; it remains a gap-filling reference only and never enters the main flow or self-verification ([docs/bench-tier1.md](./docs/bench-tier1.md)). **Accessibility**: `pnpm check:a11y` (axe-core 4.14.1, WCAG 2.2 A/AA) scans the PWA build and offline bundle 66 times with 0 violations / 0 incomplete, wired into CI ([docs/a11y-audit.md](./docs/a11y-audit.md)); the virtual screen-reader smoke `pnpm check:screenreader` passes; **automated audits and a virtual screen reader are not a manual VoiceOver / TalkBack walkthrough**, and the manual checklist is still unfilled. **Recent capabilities**: rule-based Q&A and narration now cover multiple series and uncertain data (no invented numbers for missing/uncalibrated values; pie charts with missing labels estimate from angles and say so; low-confidence points are flagged as reference only); the explorer canvas covers multiple series (`[`/`]`, Shift+←→ or buttons cycle the current series, overlays and conflict rings follow it, verification "locate on chart" jumps by `seriesId`, and series-switch narration names the series); institution offline bundle `pnpm package:institution` / `pnpm check:institution` (`apps/web/dist-institution/`, 13 files, 10.44 MB, with `manifest.json`, `SHA256SUMS`, institution `README.txt` and a zip, headless Chromium smoke, `SOURCE_DATE_EPOCH` reproducibility; [docs/offline-deploy.md](./docs/offline-deploy.md)); tiny pie-boundary merging and rotated x-axis category OCR with tick-position alignment; the offline bundle `pnpm package:offline` (11 files, 10.34 MB) and kernel/embedding deliverables are unchanged. **Still unverified / boundaries**: real phone photos and camera captures, manual VoiceOver / TalkBack walkthrough, three-device real-device E2E, mid-range Android performance, real blind-user testing (deferred by agreement with the owner), public npm registry publication; Tier 1 covers one machine and 13 samples only; dual-axis line charts support right-axis calibration (`yAxisRight` / `right_axis`), but when right-axis calibration fails or right-axis OCR is incomplete (e.g. external `160a072d`) the app explicitly reads the left axis only; hand-drawn / low-resolution y-axis ticks that cannot be read stay uncalibrated (no guessing). See Chapter 15, [PROJECT.md](./PROJECT.md) and [CHANGELOG.md](./CHANGELOG.md).

> **1.0.0 supplementary delivery (2026-12-29)**: **Standalone npm kernel** — `pnpm pack:kernel` compiles the 8 `@chartear/*` packages to ESM and `npm pack`s them into `dist-npm/*.tgz` (about 80 KB total); `examples/npm-consumer/`, which references no repository source, installs only three tarballs and runs Chart-IR validation → verification `8 / 8` → narration → Q&A (`docs/npm-kernel.md`). **One-line embedding** — `examples/blank-embed.html` is a single `<iframe>` line; `pnpm check:embed` asserts in headless Chromium that the sample bar chart overview appears inside the iframe with 0 page errors and 0 unexpected external requests (optional Tier 1 requests are blocked and fall back silently). **In-browser perf probes** — `pnpm perf` writes `docs/perf.md`: on desktop headless Chromium the first-sentence text is ready in bar 956.5 / line 434.6 / pie 396.7 ms, and explorer keypress → transcript update has median 0.6 ms, P90 0.9 ms, max 1.1 ms (33 samples, keyboard path; excludes TTS start, Web Audio onset and vibration; not a mid-range Android phone). **Deliverables** — [one-pager](./docs/one-pager.md); 5 real UI screenshots and a 10 s `docs/assets/demo.gif` (`pnpm assets`); a ~1′37″ demo video draft `docs/demo/chartear-demo-1.0.0.mp4` with an external `.srt` (`pnpm video`, headless scripted frames + system-synthesized Chinese narration, not a real-device recording; caveats in `docs/demo/README.md`). Tag `v1.0.0` is pushed (pointing at current `main`), and GitHub Release `v1.0.0` is published with three assets (`chartear-1.0.0.html`, `chartear-offline-1.0.0.zip`, `chartear-kernel-1.0.0.zip`). **`<chart-reader>` Web Component** — `examples/chart-reader.js` wraps the offline bundle as a custom element (Shadow DOM iframe + `src`/`height`/`title` attributes, `chartear-result` / `chartear-error` events), with `examples/chart-reader.html` as demo; `pnpm check:embed` covers both embedding forms. **Still not done**: public npm registry publication (needs npm credentials), and the real-device / manual items listed above.

> **2027-01-02 update (version still fixed at `1.0.0`)**: automated accessibility audit `pnpm check:a11y` (axe-core WCAG 2.2 A/AA, 66 scans over the PWA and offline bundle, 0 violations / 0 incomplete, `docs/a11y-audit.md`); Tier 1 multi-sample quantitative comparison (13 samples, Tier 0 values matched 63/70 vs Tier 1 4/70, gap-filling net gain +0, `docs/bench-tier1.md`); multi-series and uncertain-data enhancements for rule-based Q&A and narration; multi-series coverage in the explorer canvas; institution offline bundle `pnpm package:institution` / `pnpm check:institution` (`docs/offline-deploy.md`); ChartArena rounds 19–22 improvements (tiny pie-boundary merging, rotated x-axis category OCR and tick-position alignment, etc., see [docs/bench-chartarena.md](./docs/bench-chartarena.md)); unit tests 34 files / 278 tests pass. **Still not done**: real phone/camera samples, manual VoiceOver/TalkBack walkthrough, three-device real-device E2E, mid-range Android performance, real blind-user testing (deferred by agreement with the owner), public npm registry publication; Tier 1 covers one machine and 13 samples and remains a gap-filling reference only.

---

## 1. Project Name and Positioning

| Item | Content |
| --- | --- |
| Chinese name | 听图 |
| English name | ChartEar (repository and npm scope prefix `chartear`) |
| Project type | Accessible reader (PWA) and reusable core (npm packages) |
| Intended users | Blind and low-vision readers; teachers, editors, and data workers who need charts to be understandable by screen readers |
| Outputs | Structured Chart-IR objects, overview-to-detail spoken narration, sonified and haptic exploration indexes, and verification results with source and confidence |
| Current version | `1.0.0` (`package.json`); this is the only version, the version number will not be bumped further |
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
| Single-file offline bundle | Can be copied to a USB drive or intranet share and used offline | `pnpm build:single` produces `apps/web/dist-single/chartear.html` （249.15 kB measured on 2026-12-29, 85.33 kB gzip）; `pnpm package:offline` also bundles a complete offline package (`dist-offline/` and `dist-offline.zip`, 11 files, 10.34 MB, with OCR assets and samples) |
| Degraded-input robustness | Main flow stays usable under six degradations (tilt, blur, JPEG, low resolution, glare, tint); failures are reported honestly as conflicts, and conflicts trigger targeted re-checks (including tick-model rebuilding and pie-legend completion) before being kept | Archived results: `pnpm bench:degraded` 60 cases, 0 failing (classification 100%, structure 100%, value P90 0.0%, false positives 0.0%, QA 100%); `pnpm bench:perspective` 30 synthetic perspective cases, 0/30 failing (value P90 1.8%, median 766 ms / P90 1162 ms); a same-environment comparison against `main` on 2027-01-02 gives 5 synthetic / 13 degraded / 0 perspective failing cases (0.4% / 11.7% / 0% false positives), identical to the `main` baseline and not a regression (old archives kept unchanged); external ChartArena 72 images are in [docs/bench-chartarena.md](./docs/bench-chartarena.md), reported separately from our own sets |
| Tiered degradation | Tier 0 works fully with OCR, geometry, and rules alone; large models are optional | [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); `detectTier()` selects the tier; WebGPU devices lazily load `SmolVLM-500M-Instruct`, falling back to Tier 0 on failure or timeout |
| Automated accessibility audit | axe-core WCAG 2.2 A/AA scans of the PWA and offline bundle: 0 violations, wired into CI; automation is not a manual walkthrough | `pnpm check:a11y` (66 scans over PWA + offline bundle, 0 violations / 0 incomplete, [docs/a11y-audit.md](./docs/a11y-audit.md)); `pnpm check:screenreader` virtual screen-reader smoke passes; manual VoiceOver/TalkBack checklist still unfilled |
| Institution offline bundle | Adds a verifiable distribution wrapper (manifest / SHA-256 / zip / headless smoke) on top of the offline bundle for USB or intranet sharing | `pnpm package:institution` / `pnpm check:institution` (13 files, 10.44 MB, `SOURCE_DATE_EPOCH` reproducible, [docs/offline-deploy.md](./docs/offline-deploy.md)) |

**Limitations**

| Limitation | Impact | Workaround |
| --- | --- | --- |
| Not yet validated on real phone photos or camera captures (the 60-case synthetic degraded set and 30-case synthetic perspective stress set pass; the external 72-image ChartArena real-photo subset is reported separately: micro 57.8% / macro 47.1%, pass 21 / warn 42 / fail 9, still not equivalent to real phone photos) | Camera use may fail or drift in value | Prefer clean screenshots or scans; real captures have not been quantified (external and self-built sets are reported separately) |
| Dual-axis and stacked charts can still fail: stacked bars are now split and summed (unsegmented stacks are flagged and capped at 0.5); dual-axis bars/lines support right-axis calibration and point attribution, but failed calibration or incomplete right-axis OCR (e.g. external `160a072d`) still reads the left axis only (capped at 0.6) | Wrong-axis or unsegmented readings are unreliable | Verification explicitly says “the right-hand numbers may not match” / “I cannot read the individual segments” and lowers confidence (dual-axis ≤ 0.6, stacked ≤ 0.5); hand-drawn/low-res ticks that cannot be read stay uncalibrated (no guessing) |
| Tier 1 VLM raw readings are still unreliable: 13-sample comparison (single machine, headful Chrome + Apple Metal-3) gives Tier 1 values matched 4/70 (in order 2/70, chart type 0/13, parsed 2/13), gap-filling net gain +0 | Prompt and parser were rewritten and pinned by unit tests; `pnpm probe:vlm` output is in `docs/bench-tier1.md` (Tier 0 63/70 vs Tier 1 4/70, median 772 ms vs 7785 ms); gap-filling reference only | VLM is an optional enhancement only; falls back to Tier 0 after 20 s; not wired into verification; only one machine and 13 samples |
| No real blind-user testing yet (deferred by agreement with the owner until recognition metrics improve) and no manual full screen-reader walkthrough (checklist in `docs/a11y-walkthrough.md`); the automated axe-core audit (66 scans, 0 violations) and virtual screen-reader smoke pass, but neither replaces a manual walkthrough | Gestures, sonification mapping, phrasing and screen-reader narration still include design and automation assumptions | Walk through the checklist on iPhone VoiceOver / Android TalkBack and fill the table; real-user testing deferred |
| Planned types cover only bar, line, and pie charts | Other chart types are out of scope for 1.0 | None; unsupported chart types must be reported clearly to the user (planned behavior) |
| Chinese UI and Chinese narration only | Unusable for non-Chinese users | None; English and other languages are out of scope for 1.0 |
| Only the `main` branch, no parallel branches | Concurrent developers must coordinate branches themselves | Run the full gate locally before committing and commit in small steps |

---

## 3. Core Features

Features available in the current version (`1.0.0`, 2027-01-02):

- Upload or pick a sample chart and hear an overview: upload PNG/JPG/SVG or click the bar / line / pie sample; it speaks chart type, point count, max/min, trend or shares, and the Chinese title. Status: implemented (bar, line, pie; Tier 0 geometry + Chinese OCR).
- Finger exploration: slide over the chart; pitch follows value, pan follows horizontal position; line charts glide between points, pie charts explore by slice; pausing reads the point; tap pins it; arrow keys + Space work too; the pitch range is switchable in settings; the explorer canvas rings verification conflicts in red (outer ring), with blue for the hovered point and green for the pinned point, plus a legend under the canvas and a status-line note when the current point has a conflict. Status: implemented (all three chart types).
- Text and voice questions: preset chips and an input box return answers citing points; browser speech dictation is supported (with a hint to type when unavailable). Status: implemented (rule-based, 10 intent classes).
- Self-verification: 8 rules with per-type thresholds (bar 5%, line 8%, pie 5 percentage points, plus pie sum-to-100 check; `point_count` cross-checks points against x-axis ticks and `axis_linear` applies the log-regression criterion on log axes), outputting pass/attention, one-line human conflict explanations and overall confidence; degraded images also get a tick-strip region re-check and multi-candidate label re-crops, and a conflict is kept only when the re-check still disagrees. Status: implemented (all three chart types); stacked bars are split and summed (`sum_mismatch`; unsegmented stacks are still flagged `stacked_chart` and capped at 0.5); dual-axis bars/lines support right-axis calibration (`yAxisRight` / `right_axis`), and failed calibration or incomplete right-axis OCR still flags `dual_axis` and caps at 0.6; each conflict in the verification panel carries evidence chips (geometry / on-chart label / model) with the adopted evidence outlined.
- Tier 1 VLM enhancement: on WebGPU-capable devices it lazily loads `SmolVLM-500M-Instruct` (q4) in the background and only fills title, axis names and missing points without overwriting geometry/OCR; falls back to Tier 0 without WebGPU, on failure, or after a 20 s timeout. Status: the prompt is now a single-line JSON example (`chartType` / `title` / `axisSemantics` / `readings` in left-to-right order, confidence 0.1–0.6), and `parseVlmOutput` handles full-width folding, truncation completion, single-quote/unquoted-key repair, alias keys, positional readings and numeric arrays; prose or unrelated text yields empty readings instead of guessing; a self-parse unit test keeps prompt and parser in sync. A real-WebGPU multi-sample comparison is complete (`docs/bench-tier1.md`, 13 samples, headful Chrome 159 + Apple Metal-3: Tier 0 values matched 63/70 vs Tier 1 raw readings 4/70, 2/70 in order, gap-filling net gain +0, median 772 ms vs 7785 ms), so it stays a gap-filling reference only and is not wired into verification; headless generation still stalls and times out.
- Verification report export: Chart-IR JSON and a self-contained readable HTML report (overview, verification, per-point table, rule details). Status: implemented.
- Settings and recent history: speech rate (0.8–2.0), dwell delay (300–800 ms), exploration pitch range, and basic-only mode; recent items live in local IndexedDB (max 20, clearable); a 30-second tutorial. Status: implemented.
- Benchmark scripts: `pnpm bench:real` drives the real pipeline over 300 synthetic cases (100 bar / 100 line / 100 pie, 60 faulty, covering `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer`) in headless Chromium and writes `docs/bench.md` (per-type breakdown, confusion matrix, timing, failure classes) plus a `cases.json` snapshot; `pnpm bench:degraded` runs 60 degraded cases (blur / rotate / JPEG / low-res / glare / tint) and writes `docs/bench-degraded.md`; `pnpm bench:perspective` runs 30 synthetic perspective cases (keystone / oblique homography) and writes `docs/bench-perspective.md`; `pnpm bench:compare` runs the with/without-verification ablation and writes `docs/bench-compare.md`; `pnpm bench:chartarena` runs the external ChartArena real-photo subset (72 Chinese images, downloaded on demand into `.cache/chartarena`, not committed, not in CI) and writes `docs/bench-chartarena.md`; `pnpm bench:all` reruns everything and archives to `docs/bench/v<version>.md` (currently `docs/bench/v1.0.0.md`); `pnpm bench` recomputes offline from a snapshot; the external ChartArena set currently stands at micro 57.8% / macro 47.1% (after round 22). Status: implemented.
- Single-file and offline bundle: `pnpm build:single` produces one HTML file (249.15 kB, 85.33 kB gzip); `pnpm package:offline` packages `apps/web/dist-offline/` and `dist-offline.zip` (11 files, 10.34 MB, including `chartear.html`, `ocr/`, `samples/` and `README.txt`), which runs fully (with Chinese OCR) once extracted and opened. Status: implemented; browser E2E covers both the PWA and the offline bundle and adds accessible-name, tab/explorer arrow-key, live-region and 390×844 narrow-viewport checks; institution offline bundle `pnpm package:institution` / `pnpm check:institution` ([docs/offline-deploy.md](./docs/offline-deploy.md)).
- Standalone kernel install and one-line embedding (supplementary delivery): `pnpm pack:kernel` emits 8 `chartear-*-1.0.0.tgz` tarballs (`dist-npm/`); the third-party empty project `examples/npm-consumer` installs only the `ir` / `verify` / `narrate` tarballs and completes validation, verification (8/8), narration and Q&A; `examples/blank-embed.html` embeds the offline bundle with a single `<iframe>` and `pnpm check:embed` smoke-passes automatically. `examples/chart-reader.js` provides the `<chart-reader>` Web Component (Shadow DOM iframe + attributes + `chartear-result` event), and `pnpm check:embed` smoke-covers both embedding forms. Status: tarball standalone install, one-line iframe and Web Component embedding implemented and verified; not published to the public npm registry (needs npm credentials).
- Perf probes and demo assets (supplementary delivery): `pnpm perf` writes `docs/perf.md` (desktop headless first-sentence text ready 956.5 / 434.6 / 396.7 ms; explorer key response median 0.6 ms); `pnpm assets` captures 5 UI screenshots plus a 10 s `demo.gif`; `pnpm video` records a ~1′37″ demo draft (scripted frames + synthesized narration). Status: implemented; desktop headless Chromium only, not a real device; see `docs/perf.md` and `docs/demo/README.md`.
- Automated accessibility audit and virtual screen reader (supplementary delivery): `pnpm check:a11y` uses axe-core 4.14.1 (WCAG 2.2 A/AA) to scan the PWA build and offline bundle 66 times at 1280×900 (light + dark) and 390×844, with 0 violations / 0 incomplete, wired into CI; `pnpm check:screenreader` uses `@guidepup/virtual-screen-reader` 0.36.0 for a full-tree sweep of the offline bundle (136 phrases in the overview state, 0 unnamed buttons). Status: implemented; **automated audits and a virtual screen reader are not a manual VoiceOver/TalkBack walkthrough**, and the manual checklist is still unfilled.
- Multi-series and uncertain data (supplementary delivery): rule-based Q&A and narration cover multiple series (when no series is named, summarize each series; when named, answer only that series with its name; missing/uncalibrated values never invent numbers and say only relative comparisons are possible; pies with missing labels estimate from angles and say so; `vlm_only` / low-confidence points are reference only; “what is uncertain / why” reads the verification report item by item); the explorer canvas covers multiple series (`[`/`]`, Shift+←→ or buttons cycle the current series, overlays and conflict rings follow it, verification “locate on chart” jumps by `seriesId`, and series-switch narration names the series); adds 13 Q&A/narration tests, 11 explorer multi-series tests and a multi-series headless E2E. Status: implemented; residual: gesture hits do not auto-identify the series, and axe does not scan multi-series states separately.
- Institution offline bundle (supplementary delivery): `pnpm package:institution` builds on the offline bundle to emit `apps/web/dist-institution/` (13 files, 10.44 MB, with `chartear.html`, `ocr/`, `samples/`, institution `README.txt`, `manifest.json` and `SHA256SUMS`) plus a zip; `pnpm check:institution` verifies manifest / sizes / SHA-256 / zip and runs a headless Chromium smoke (overview appears, 0 page errors, 0 unexpected external requests), supports `SOURCE_DATE_EPOCH` reproducibility and is wired into CI ([docs/offline-deploy.md](./docs/offline-deploy.md)). Status: implemented.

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
- **Evidence**: `pnpm build` on 2026-12-29 produced a PWA (first-screen JS 241.67 kB / 82.97 kB gzip, 8 precache entries / 243.68 KiB); `pnpm build:single` produced a 249.15 kB single file; `pnpm package:offline` produced a 10.34 MB offline package (11 files) and a 10.34 MB zip; no server code in the repository.

### 4.3 Accessibility built into the landing page baseline

- **Value**: Screen-reader users opening the link immediately find the heading, description, and button states instead of a page of images and blank space; state changes are announced via `role="status"`.
- **Implementation**: Semantic `main`, `header`, `section`, `h1`/`h2`, `aria-labelledby`, and `aria-describedby`; buttons use native `button` elements with visible focus styles, and state changes are announced via `role="status"`/`role="alert"`.
- **Differentiation**: Most prototypes add accessibility at the end; this project treats accessibility semantics as the first version of the landing page, and later components extend under the acceptance checklist in [Handbook §19](./docs/handbook.md).
- **Evidence**: [apps/web/src/app.tsx](./apps/web/src/app.tsx), [apps/web/index.html](./apps/web/index.html); after `pnpm dev` the page title is “听图 ChartEar” and the status text is readable by screen readers; `pnpm check:a11y` runs axe-core WCAG 2.2 A/AA over 66 scans with 0 violations ([docs/a11y-audit.md](./docs/a11y-audit.md)), and `pnpm check:screenreader` virtual screen-reader smoke passes; **automation is not a manual VoiceOver/TalkBack walkthrough**.

### 4.4 Tiered degradation, optional hardware requirements

- **Value**: Budget phones and old browsers are not shut out for lacking WebGPU; multimodal models load only when the device has the compute, so no user is tied to a large model.
- **Implementation**: `detectTier()` checks WebGPU and memory (≥4 GB) to pick `tier0`/`tier1`; Tier 0 uses OCR, pixel geometry and rules for all three chart types; Tier 1 lazily loads transformers.js (CDN ESM, not in the bundle) and `SmolVLM-500M-Instruct` q4 in the background, filling missing fields only, with silent fallback on failure or timeout.
- **Differentiation**: In-browser VLM approaches (transformers.js-style) typically assume a decent GPU and network; this project defines VLMs as an enhancement layer, not a requirement, so Tier 0 stands alone.
- **Evidence**: [packages/extract-vlm/src/index.ts](./packages/extract-vlm/src/index.ts) and [ADR-0002](./docs/adr/0002-tier0-without-vlm.md); without WebGPU `loadWebGpuVlm()` returns `unavailable` and loads nothing; a single inference times out after 20 s (`VLM_RUN_TIMEOUT_MS`); the 300-case synthetic benchmark reaches 100% classification and 100% structure at Tier 0 with VLM disabled; the 60-case degraded set reaches 100% classification and 100% structure; in the ablation Tier 0 stands alone; the 13-sample Tier 1 quantitative comparison gives Tier 0 values matched 63/70 vs Tier 1 raw readings 4/70 with gap-filling net gain +0 (`docs/bench-tier1.md`).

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
| Testing | Vitest | `^5.1.2` | Unit tests (34 files, 278 tests) |
| Accessibility audit | axe-core `^4.14.1` (MPL-2.0, devDependency only) + `@guidepup/virtual-screen-reader` 0.36.0 (MIT, devDependency only) | As in root `package.json` | `pnpm check:a11y` (WCAG 2.2 A/AA automated scans) and `pnpm check:screenreader` (virtual screen-reader tree sweep) |
| Static checks | ESLint `^10.17.0`, typescript-eslint `^8.77.0`, Prettier `^3.10.3` | As in root `package.json` | Lint and formatting |
| Script runner | tsx | `^4.23.16` | Running `scripts/*.ts` |
| Kernel packing | npm `pack` (bundled with Node 22) + `tsc` | local | `pnpm pack:kernel` emits `dist-npm/*.tgz` |
| Demo assets | macOS `say` + ffmpeg | local optional tools, not build dependencies | `pnpm assets` builds the GIF, `pnpm video` records and synthesizes Chinese narration (skipped when missing; builds are unaffected) |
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

Expected output (measured 2027-01-02):

```text
 Test Files  34 passed (34)
      Tests  278 passed (278)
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
- **Offline distribution**: `pnpm build:single` outputs `apps/web/dist-single/chartear.html` (without OCR assets); `pnpm package:offline` outputs `apps/web/dist-offline/` and `apps/web/dist-offline.zip` (11 files, 10.34 MB, including `chartear.html`, `ocr/`, `samples/` and `README.txt`), which runs fully once extracted; the institution offline bundle `pnpm package:institution` outputs `apps/web/dist-institution/` (13 files, 10.44 MB, including `manifest.json` / `SHA256SUMS` / institution `README.txt`) plus a zip, and `pnpm check:institution` verifies it and runs a headless smoke ([docs/offline-deploy.md](./docs/offline-deploy.md)). Neither distribution mode needs a container or a backend.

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

30 synthetic perspective stress cases (10 per chart type, each covering 5 keystone and 5 oblique):

```bash
pnpm bench:perspective
```

Applies a homography warp in the headless fixture and writes `docs/bench-perspective.md` and `packages/bench/datasets/perspective-30/cases.json`; offline recomputation uses `pnpm bench --dataset packages/bench/datasets/perspective-30 --no-write`. This set is synthetic and is not a substitute for real camera photos.

### 8.4 Offline bundle and browser end-to-end tests

```bash
pnpm package:offline      # build:single + package dist-offline/ and dist-offline.zip
pnpm package:institution  # institution bundle: dist-institution/ + zip (manifest/SHA-256)
pnpm check:institution    # verify manifest/SHA-256/zip + headless Chromium smoke
pnpm e2e                  # headless Chromium opens the PWA build (PWA mode)
pnpm e2e:offline          # headless Chromium opens the offline bundle
```

`pnpm package:offline` runs `pnpm build:single`, copies `chartear.html`, `ocr/` and `samples/` from `dist-single/` into `apps/web/dist-offline/`, writes `README.txt`, and builds `apps/web/dist-offline.zip` with a pure-JS stored zip writer (`scripts/lib/zip.ts`). `pnpm e2e` and `pnpm e2e:offline` each start a built-in static server mapping `apps/web/dist` (base `/chartear/`) and `apps/web/dist-offline` (entry `/chartear.html`) respectively; they check the three sample charts' overviews, rule-based Q&A and the verification panel, automated accessibility checks (accessible names on interactive controls, tab arrow keys with focus movement, explorer arrow keys + Space pinning, a persistent screen-reader live region, and a 390×844 narrow-viewport simulation with no horizontal overflow and ≥44px primary buttons), and intercept network requests: optional Tier 1 jsDelivr / HF hosts are only counted, any other external request fails the run. Both E2E runs and institution bundle packaging/verification (`package:institution` + `check:institution`) are part of `.github/workflows/ci.yml`; deployment, manual SHA-256 verification and offline self-check steps are in [docs/offline-deploy.md](./docs/offline-deploy.md).

### 8.5 Standalone kernel install and embedding

```bash
pnpm pack:kernel                          # compile the 8 @chartear/* packages to ESM and npm pack into dist-npm/*.tgz
cd examples/npm-consumer && npm install && npm start   # empty project, tarballs only: validation → verification 8/8 → narration → Q&A
pnpm package:offline && pnpm check:embed  # blank-HTML one-line iframe embedding smoke test (headless Chromium)
```

`examples/npm-consumer/` references no repository source and depends only on three tarballs from `dist-npm/` (`ir` / `verify` / `narrate`); measured output is in [docs/npm-kernel.md](./docs/npm-kernel.md) (Chinese). `examples/blank-embed.html` is a single `<iframe>` line; put it in the same directory as the `apps/web/dist-offline/` bundle files and it works. The `<chart-reader>` Web Component lives in `examples/chart-reader.js` (importing it registers the custom element; Shadow DOM wraps one iframe; `src` defaults to `./chartear.html`, `height` to 640, `title` is the accessible name; after analysis it forwards `chartear:result` as the element's `chartear-result` event, failures as `chartear-error`, iframe load as `chartear-ready`), with `examples/chart-reader.html` as demo:

```html
<script type="module" src="./chart-reader.js"></script>
<chart-reader src="./chartear.html" height="600" title="听图 ChartEar 图表阅读器"></chart-reader>
```

`pnpm check:embed` verifies both forms in headless Chromium: overview appears, 0 page errors, 0 unexpected external requests; for the Web Component it also asserts Shadow DOM, iframe title, computed host height 600px and the `chartear-result` payload (`bar` / 5 points / verification pass / 0.95 / 0 conflicts). The kernel packages are not yet published to the public npm registry (needs npm credentials).

### 8.6 Perf probes and demo assets

```bash
pnpm package:offline   # prerequisite: produces apps/web/dist-offline
pnpm perf              # in-browser perf probes → docs/perf.md
pnpm assets            # 5 UI screenshots + docs/assets/demo.gif (needs ffmpeg; skips the GIF when missing)
pnpm video             # docs/demo/chartear-demo-1.0.0.mp4 and .srt (needs macOS say and a working ffmpeg)
```

`pnpm perf` runs on desktop headless Chromium (M5 Max): first-sentence text ready in bar 956.5 / line 434.6 / pie 396.7 ms; explorer key response median 0.6 ms / P90 0.9 ms / max 1.1 ms; excludes system TTS start, Web Audio onset and vibration, and is not a mid-range Android phone. `pnpm video` produces a ~1′37″ demo draft (headless scripted frames + system-synthesized Chinese narration); caveats are in [docs/demo/README.md](./docs/demo/README.md) (Chinese).

### 8.7 Automated accessibility audit and Tier 1 probe

```bash
pnpm build && pnpm check:a11y                        # PWA build audit → docs/a11y-audit.md (--all also needs package:offline)
pnpm package:offline && pnpm check:a11y --all --no-write   # CI gate: PWA + offline bundle
pnpm check:screenreader                              # needs package:offline; virtual screen-reader sweep (not a manual walkthrough)
pnpm probe:vlm                                       # needs fetch:ocr + headful Chrome/WebGPU; 13 samples Tier 0 vs Tier 1, writes docs/bench-tier1.md (not CI)
```

`pnpm check:a11y` uses axe-core 4.14.1 to scan the PWA and offline bundle 66 times under WCAG 2.2 A/AA, currently with 0 violations / 0 incomplete ([docs/a11y-audit.md](./docs/a11y-audit.md)); `pnpm check:screenreader` is a virtual screen-reader automated smoke, and **neither replaces a manual VoiceOver / TalkBack walkthrough**. `pnpm probe:vlm` needs headful Chrome and a working WebGPU/model source (13 samples: Tier 0 values matched 63/70 vs Tier 1 4/70, gap-filling net gain +0, [docs/bench-tier1.md](./docs/bench-tier1.md)), silently falls back to Tier 0 on failure/timeout and remains a gap-filling reference only.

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

Module status (2027-01-02, `1.0.0`): `@chartear/ir`, `@chartear/verify`, `@chartear/narrate`, `@chartear/extract-geo`, `@chartear/extract-ocr` and `@chartear/media` have real implementations for bar, line and pie charts (Chinese OCR, per-type verification thresholds, line glissando and pie-slice exploration; plus y-axis tick-model rebuilding, targeted pie-legend completion, dual-axis/stacked detection with explicit verification flags and down-weighting, tick-strip region re-checks, multi-candidate label re-crops and label-precision adoption in fusion); `@chartear/extract-vlm` has real lazy model loading (`loadWebGpuVlm`: CDN ESM + `SmolVLM-500M-Instruct` q4, 20 s per-inference timeout, silent fallback), a SmolVLM-friendly prompt and tolerant output parser (`parseVlmOutput` / `normalizeVlmResult`, 11 unit tests) plus the pluggable backend contract; `@chartear/bench` has the 300-case synthetic generator (four fault types), the 60-case degraded set, the 30-case synthetic perspective stress set, real-pipeline report metrics (per-type, confusion matrix, failure classes, timing) and offline snapshot recomputation; multi-series and uncertain-data support now spans rule-based Q&A, narration, verification and the explorer canvas; `@chartear/extract-ocr` supports rotated-region recognition (`recognizeRotatedRegion`) and a fallback when bleaching leaves no ink; `@chartear/extract-vlm` has completed a 13-sample quantitative comparison (gap-filling reference only). Signatures follow each package's `src/index.ts`; the full plan is in [Handbook §11–§14](./docs/handbook.md) (Chinese).

npm kernel form (supplementary delivery): `pnpm pack:kernel` emits 8 `chartear-*-1.0.0.tgz` tarballs in `dist-npm/` (git-ignored; `packages/*/package.json` inside the repo still points at `.ts` entry points consumed directly by Vite/Vitest/tsx). The third-party empty project `examples/npm-consumer` installs only tarballs and completes Chart-IR validation, verification (8/8), narration and rule-based Q&A; measured output is in [docs/npm-kernel.md](./docs/npm-kernel.md) (Chinese). Browser runtime assets (OCR wasm and language packs, Tier 1 model) are still supplied by the host page; not yet published to the public npm registry.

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
│   ├── extract-ocr/             # Local Tesseract.js OCR (eng+chi_sim, two-pass bleaching merge, rotated-region recognition) + unit tests
│   ├── extract-vlm/             # Lazy loadWebGpuVlm + describeChart + timeout fallback + unit tests
│   ├── media/                   # WebAudio pitch/pan/pulse + explorer (bar/line/pie) + unit tests
│   └── bench/                   # Synthetic generator / metrics / real-pipeline report / offline snapshot / CLI + sample set + unit tests
├── docs/
│   ├── handbook.md              # Handbook (single master document, Chinese)
│   ├── bench.md                 # Synthetic benchmark report (pnpm bench:real, real pipeline, 300 cases)
│   ├── bench-degraded.md        # Degraded benchmark report (pnpm bench:degraded, real pipeline, 60 cases)
│   ├── bench-perspective.md     # Synthetic perspective stress report (pnpm bench:perspective, real pipeline, 30 cases)
│   ├── bench-chartarena.md      # External ChartArena real-photo subset (downloaded on demand, not in CI; currently micro 57.8% / macro 47.1%)
│   ├── bench-tier1.md           # Tier 1 multi-sample comparison (13 samples, dev-machine probe, not CI)
│   ├── a11y-audit.md            # axe-core WCAG 2.2 A/AA automated audit report (66 scans over PWA + offline bundle, 0 violations)
│   ├── offline-deploy.md        # Institution offline bundle build, verification and deployment notes
│   ├── a11y-walkthrough.md      # Manual screen-reader walkthrough checklist (automated coverage + 13-screen table + log, to be filled manually)
│   ├── one-pager.md             # One-page brief (problem / approach / innovation / data / roadmap / links / caveats; Chinese)
│   ├── perf.md                  # In-browser perf probes (generated by pnpm perf; desktop headless caveats)
│   ├── npm-kernel.md            # 8-package tarball standalone install demo and one-line iframe embedding check
│   ├── assets/                  # 5 UI screenshots overview/explore/ask/verify/mobile + demo.gif
│   ├── demo/                    # Demo video draft chartear-demo-1.0.0.mp4 / .srt and README (caveats)
│   ├── weekly/                  # Weekly progress (latest 2027-01-04.md)
│   ├── naming.md                # Naming, repository description, topics
│   └── adr/                     # Architecture decision records (0001–0004)
├── examples/                    # blank-embed.html (one-line iframe embed), chart-reader.js / chart-reader.html (Web Component) + npm-consumer/ (empty project installing tarballs only)
├── scripts/                     # demo-ir.ts, bench-real.ts, e2e.ts, package-offline.ts, package-institution.ts, pack-kernel.mjs, check-embed.ts, check-institution.ts, check-a11y.ts, screen-reader-smoke.ts, probe-vlm.ts, perf.ts, capture-assets.ts, record-demo-video.ts, fetch-ocr-assets.mjs, lib/, scripts README
├── .github/                     # Issue templates and CI / Deploy Pages workflows
├── CHANGELOG.md / THIRD-PARTY.md / SECURITY.md / CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
└── LICENSE                      # MIT
```

---

## 12. Performance

Runtime performance currently has only desktop headless-browser end-to-end timings (300 synthetic cases and sample charts); real phone photos and mobile-device latency are not measured, so no estimates are filled in. Below are current reproducible build, test and benchmark measurements.

Test environment: Apple M5 Max, macOS (darwin), Node.js v22.23.4, pnpm 12.31.0; date 2027-01-02 (build/perf/external-set data measured between 2026-12-29 and 2027-01-02).

Method: `pnpm test`, `pnpm build`, `pnpm build:single`, `pnpm package:offline`, `pnpm package:institution`, `pnpm check:institution`, `pnpm e2e`, `pnpm e2e:offline`, `pnpm check:embed`, `pnpm pack:kernel` (plus `examples/npm-consumer` standalone install), `pnpm perf`, `pnpm bench:real`, `pnpm bench:degraded`, `pnpm bench:perspective`, `pnpm bench:compare`, `pnpm bench:chartarena` (optional local run, not in CI), `pnpm check:screenreader` (virtual screen-reader smoke, included in CI), `pnpm check:a11y` (axe-core audit, included in CI), `pnpm probe:vlm` (Tier 1 multi-sample probe, headful Chrome on the dev machine, not CI), `pnpm bench --no-write`; values read from Vite output, reports and snapshots.

**Environment note**: the 300 / 60 / 30 rows below are the 1.0.0 archived results; a 2027-01-02 rerun on the current machine matches the same-environment `main` baseline (5 synthetic failing / 0.4% false positives, 13 degraded / 11.7%, 0 perspective / 0%); old archives `docs/bench.md` / `docs/bench-degraded.md` are unchanged and this is not a new regression. External ChartArena is reported separately from our own sets.

| Metric | Value | Baseline |
| --- | --- | --- |
| Unit tests | 34 files / 278 tests all passed | None |
| Automated accessibility audit | axe-core 4.14.1 + headless Chromium: 33 scans each for PWA and offline bundle (66 total), 926 rules / 8705 instances passed (per build), 0 violations (critical/serious/moderate/minor all 0), 0 incomplete; automation is not a manual VoiceOver/TalkBack walkthrough ([docs/a11y-audit.md](./docs/a11y-audit.md)) | In CI (`check:a11y --all --no-write`) |
| Institution offline bundle | `dist-institution/` 13 files, 10.44 MB + zip; manifest / SHA-256 / zip all consistent, headless Chromium smoke shows the overview with 0 page errors and 0 unexpected external requests ([docs/offline-deploy.md](./docs/offline-deploy.md)) | In CI |
| PWA first-screen assets | JS 241.67 kB (82.97 kB gzip), CSS 6.92 kB (1.98 kB gzip) | First-screen JS ≤ 500 kB |
| Single-file offline bundle | `chartear.html` 249.15 kB (85.33 kB gzip) | None |
| Full offline bundle | `dist-offline/` 11 files, 10.34 MB; `dist-offline.zip` 10.34 MB (with OCR assets and samples) | None |
| OCR assets | 5 files, about 9.7 MB (`chi_sim 4.0.0_fast` 1.73 MB); about 19.9 MB when manually switched to `best` | Handbook §21 “OCR model ≤ 15 MB” |
| PWA precache | 8 entries / 243.68 KiB (OCR assets excluded from precache) | None |
| Build time | single file ~105 ms; PWA ~0.1–0.3 s (Vite output) | None |
| In-browser first-sentence text ready (`pnpm perf`, desktop headless, offline single file) | bar 956.5 ms, line 434.6 ms, pie 396.7 ms (click sample → overview shows the first chart-type/extreme sentence) | First sentence ≤ 3 s target (excludes system TTS start; mid-range Android not measured) |
| Explorer key response (`pnpm perf`, keyboard path ←/→ → transcript update) | n=33 (11 per chart type after warm-up): median 0.6 ms, P90 0.9 ms, max 1.1 ms | Explorer response ≤ 150 ms (excludes Web Audio onset and vibration; touch devices not measured) |
| Kernel tarballs (`pnpm pack:kernel`) | 8 `chartear-*-1.0.0.tgz` (about 80 KB total); the empty project `examples/npm-consumer` installs only tarballs and runs (rules 8/8, confidence 0.95) | None |
| Embedding (`pnpm check:embed`) | Offline bundle + `examples/blank-embed.html` served locally: sample bar chart overview appears inside the iframe (柱状图 / 共 5 根), 0 page errors, 0 unexpected external requests (1 optional Tier 1 request, blocked with silent fallback); `examples/chart-reader.html` `<chart-reader>` Web Component: Shadow DOM iframe, title 「听图 ChartEar 图表阅读器」, host height 600px, `chartear-result` reports `bar` · 5 points · verification pass / 0.95 / 0 conflicts | Automated smoke passes; not a physical device |
| Per-case end-to-end (synthetic set, client) | median 440 ms, P90 615 ms (geometry + OCR + fuse + verify + Q&A; headless Chromium, warm OCR worker); degraded set in the same run median 803 ms / P90 1838 ms (varies with machine load; alpha.7 archive recorded 648 / 1285 ms); perspective stress set median 766 ms / P90 1162 ms (including rectification resampling) | First sentence ≤ 3s target |
| Real 300-case synthetic benchmark | classification 100.0%, structure 100.0%, median value error 0.0% / P90 0.0%, conflict recall 100.0%, false positives 0.0%, QA 100.0%; about 48 s total; 0 failing cases | All Handbook §20.2 preliminary targets met |
| Real 60-case degraded benchmark | classification 100.0%, structure 100.0%, median value error 0.0% / P90 0.0%, recall not applicable (no injected faults), false positives 0.0%, QA 100.0%; median 803 ms / P90 1838 ms; 0 failing cases | All preliminary targets met (value P90 ≤ 8%, structure ≥ 85%, QA ≥ 90%, false positives ≤ 10%) |
| 30-case synthetic perspective stress set | classification 100.0%, structure 100.0%, median value error 0.0% / P90 1.8%, false positives 0.0%, QA 100.0%; median 766 ms / P90 1162 ms; 0 failing cases | All preliminary targets met (in-browser perspective rectification + ellipse parameter-angle pie sampling under oblique shots) |
| External real-photo subset (`pnpm bench:chartarena`, 72 Chinese ChartArena images, local run, not in CI) | IR 100.0%, chart-type accuracy 100.0%, lenient value recall micro 57.8% / macro 47.1%, verification pass 21 / warn 42 / fail 9 / none 0 (7/21 pass cases with gold values match every predicted value); bar 53.3% / line 59.8% / pie 57.2%; scanned print 79.5% / casual-print 42.9% / casual-hand-drawn 21.1%; median 1541 ms / P90 5043 ms | External real-photo scope, reported separately from our synthetic/degraded/perspective sets ([docs/bench-chartarena.md](./docs/bench-chartarena.md)) |
| Tier 1 multi-sample comparison (`pnpm probe:vlm`, 13 samples, headful Chrome + Apple Metal-3 on the dev machine, not CI) | Tier 0 chart type 13/13, values matched 63/70 (in order 59/70, all-correct 10/13) vs Tier 1 raw readings 4/70 (in order 2/70, chart type 0/13, parsed 2/13); gap-filling net gain +0; per-case median 772 ms vs 7785 ms | One machine and 13 samples only; Tier 1 is a gap-filling reference only, not wired into verification ([docs/bench-tier1.md](./docs/bench-tier1.md)) |
| Ablation (`docs/bench-compare.md`) | with verification 0 failing cases vs without verification 64 (61 synthetic + 3 degraded); injected-fault recall / explainability 100% vs 0%; degraded out-of-threshold point share 3.0% without verification, 0.0% with it | Shows the verification layer is not decoration (Handbook §20.3) |
| Browser E2E | `pnpm e2e` and `pnpm e2e:offline` pass: three sample charts, rule-based Q&A, verification; accessible names on all interactive controls; tab arrow keys with focus movement; explorer arrow-key narration and Space pinning; persistent screen-reader live region readable; 390×844 narrow-viewport simulation (not a physical device) with no horizontal overflow and ≥44px primary buttons; 0 unexpected external requests, 0 page errors | In CI |
| Offline recomputation | `pnpm bench --dataset packages/bench/datasets/synthetic-300 --no-write`, `--dataset packages/bench/datasets/degraded-60 --no-write` and `--dataset packages/bench/datasets/perspective-30 --no-write` reproduce the metrics above | None |

Bottleneck analysis: the 249.15 kB single-file artifact and 241.67 kB PWA first-screen JS are well under the 500 kB budget; the main runtime cost is the first OCR worker, WASM and two language packs (about 9.7 MB, cached by the browser afterwards), plus one extra tick-strip region pass, per-position tick re-crops when ticks look suspicious, and multi-candidate label re-checks on degraded images (same-run degraded median 803 ms / P90 1838 ms, still below the 3 s target). Archived results pass 60/60 on the degraded set and 30/30 on the synthetic perspective stress set (perspective rectification enabled, ellipse parameter-angle sampling for oblique pies; no real-phone samples yet), while a same-environment comparison against `main` on 2027-01-02 gives 5 synthetic / 13 degraded / 0 perspective failing (0.4% / 11.7% / 0%, not a new regression); the external ChartArena 72-image set stands at micro 57.8% / macro 47.1% (pass 21 / warn 42 / fail 9); the 13-sample Tier 1 comparison gives Tier 0 63/70 vs Tier 1 4/70 with gap-filling net gain +0 (gap-filling reference only); desktop headless first-sentence text ready measured 397–957 ms (highest 956.5 ms for bar charts, including first-time OCR asset init), under the 3 s target but excluding TTS start and mid-range Android scaling; explorer key→transcript update median 0.6 ms / P90 0.9 ms (33 samples), far under the 150 ms target but excluding Web Audio onset and real touch feel (`docs/perf.md`); bundle and model-loading budgets are tracked in [Handbook §21](./docs/handbook.md).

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
| Tier 1 VLM (optional) | Desktop Chrome / Edge, etc. with WebGPU | 13-sample quantitative comparison (`pnpm probe:vlm`, single machine, headful Chrome on macOS + Apple Metal-3): Tier 0 values matched 63/70 (in order 59/70, all-correct 10/13) vs Tier 1 raw readings 4/70 (in order 2/70, chart type 0/13, parsed 2/13), gap-filling net gain +0, per-case median 772 ms vs 7785 ms; headless generation still stalls (20 s timeout fallback to Tier 0); without WebGPU it falls back to Tier 0; gap-filling reference only, not used for verification; one machine and 13 samples only |
| Screen readers | VoiceOver (iOS, macOS), TalkBack (Android) | Unverified; acceptance checklist in Handbook §19 |
| Database | Not applicable | No server or database; local `localStorage` and IndexedDB only |

Explicitly unsupported: Internet Explorer; old browsers without WebAssembly (the exact minimum version will be set after W1 measurements); devices without WebGPU do not enable Tier 1 enhancement (they degrade to Tier 0 by design rather than becoming unusable).

---

## 15. Known Issues and Limitations

**Known issues**

| Issue | Impact | Workaround | Tracking |
| --- | --- | --- | --- |
| Real phone photos / camera captures unverified; current samples are synthetic charts plus a 60-case synthetic degraded set, a 30-case synthetic perspective stress set and the external 72-image ChartArena real-photo subset (micro 57.8% / macro 47.1%) | Real camera use may involve cropping, perspective or heavy glare | Prefer clean screenshots/scans; degraded, perspective and external-set metrics do not imply real phone-photo accuracy | [issues](https://github.com/ntars/chartear/issues) |
| Perspective rectification only covers cases where a line family yields a homography: pies without axis grids are not rectified (approximated by ellipse parameter angles), heavy perspective with missing lines/strong glare may fail and fall back, and lens distortion/curl are not corrected | Extreme angles/glare may still drift | Shoot as straight-on as possible with the whole chart in frame and avoid glare; verification honestly reports conflicts on failure | [issues](https://github.com/ntars/chartear/issues) |
| Chinese OCR defaults to `chi_sim 4.0.0_fast` (1.73 MB; 5 OCR files about 9.7 MB), and a few labels are still misread (e.g. `pie-025` “市场” → “市”) | A few labels | Cached by the browser after first use; `CHARTEAR_CHI_SIM_MODEL=best pnpm fetch:ocr` switches to the high-accuracy pack; verification flags labels needing confirmation | [issues](https://github.com/ntars/chartear/issues) |
| Single-file `chartear.html` does not include OCR assets; copying it alone degrades to geometry-only (no values) | Offline distribution | Use `pnpm package:offline` to get the complete offline bundle (`dist-offline/` or `dist-offline.zip`, with `ocr/`) | [issues](https://github.com/ntars/chartear/issues) |
| Tier 1 VLM raw readings are still unreliable (13 samples: Tier 1 4/70, in order 2/70, chart type 0/13, gap-filling net gain +0); `model.generate` still stalls headless | VLM enhancement quality | `pnpm probe:vlm` captures real output (`docs/bench-tier1.md`: Tier 0 63/70 vs Tier 1 4/70, median 772 ms vs 7785 ms); falls back to Tier 0 after 20 s; not wired into verification | [issues](https://github.com/ntars/chartear/issues) |
| The 300-case synthetic set covers `label_mismatch` / `no_calibration` / `pie_sum` / `pie_transfer`; stacked bars are split and summed and dual-axis bars/lines support right-axis calibration, but failed/incomplete right-axis readings still explicitly use the left axis | Benchmark coverage | Fault recall is not applicable to the degraded and perspective sets (no injected faults); external `160a072d` and similar right-axis failures are flagged and read left-axis only | [issues](https://github.com/ntars/chartear/issues) |
| Voice dictation relies on browser `SpeechRecognition` (some implementations send audio to vendor services) | Privacy and availability | No microphone until voice input is clicked; type or use system IME dictation instead | [issues](https://github.com/ntars/chartear/issues) |

**Current limitations**

Chinese UI and speech only; only bar, line and pie charts are supported (other chart types are explicitly reported unsupported); OCR covers `eng+chi_sim` only; Chinese titles/axis names are read, but legend names are occasionally misread; settings and recents stay in the local browser and are not synced; exports are locally generated single files; verification only indicates whether multiple evidence paths agree and is not a professional conclusion.

**Unimplemented features**

| Feature | Status | Planned status |
| --- | --- | --- |
| Real phone photos (camera captures) and crop robustness | Partially done: perspective rectification is implemented (30/30 on the synthetic perspective stress set), a 60-case synthetic degraded set and the external 72-image ChartArena subset (micro 57.8% / macro 47.1%) exist, but real phone-photo samples are still missing | Needs 20–30 real capture samples from the user |
| Tier 1 prompt tuning (SmolVLM-specific JSON output) | Prompt and tolerant parser rewritten, 21 unit tests pass; the 13-sample comparison is complete (`docs/bench-tier1.md`: Tier 0 63/70 vs Tier 1 4/70, gap-filling net gain +0), with readings still missing/out of order and only one machine / 13 samples | Iterate on the prompt / decoding against real output and expand to more devices/samples |
| Full screen-reader acceptance (VoiceOver / TalkBack) | Automation covers accessible names, keyboard paths, the live region, narrow-viewport simulation, an axe-core WCAG 2.2 A/AA audit (`pnpm check:a11y`, 66 scans over PWA + offline bundle, 0 violations, `docs/a11y-audit.md`) and a virtual screen-reader tree sweep (`pnpm check:screenreader`); manual checklist in `docs/a11y-walkthrough.md`, not manually walked through yet; automation is not a manual walkthrough | Needs manual walkthrough on iPhone / Android and filling the table |
| Three-device E2E (Safari/Firefox/mobile) | Currently headless Chromium E2E for the PWA and offline bundle only, in CI | Not scheduled |
| More fault types (occlusion, etc.) and the degraded set | Synthetic set covers four injected fault types; archived degraded set 0/60 failing, false positives 0.0% (a 2027-01-02 same-environment rerun gives 13/60 and 11.7% false positives, identical to the `main` baseline and not a new regression); dual-axis/stacked parsing is partial with known residuals | Not scheduled |
| Publishing the kernel to the public npm registry | The 8 `@chartear/*` packages are packed into tarballs and verified by the empty project `examples/npm-consumer` (`docs/npm-kernel.md`); both embedding forms (one-line iframe and `<chart-reader>` Web Component) pass `pnpm check:embed`; **not published to the public npm registry** (needs npm credentials) | `npm publish dist-npm/*.tgz` once npm credentials exist |
| Live-action demo video (2′30″) | `docs/demo/chartear-demo-1.0.0.mp4` exists (~1′37″, headless scripted frames + system-synthesized narration, a **draft**, not re-recorded this round); missing real finger close-ups, real screen-reader footage, real narration audio and airplane-mode capture; subtitles are an external `.srt`, not burned in | Post-1.0 (no version bump) |
| Real blind-user testing | Not started; deferred by agreement with the owner until recognition metrics improve (test plan and log template are ready) | Post-1.0 (no version bump) |
| Mid-range Android performance | Not measured; only desktop headless Chromium figures exist (first sentence 397–957 ms, explorer key median 0.6 ms, `docs/perf.md`) | Post-1.0 (no version bump) |
| Tier 1 on more devices / more samples | Only one machine (Apple Metal-3) and 13 samples; Tier 1 remains a gap-filling reference only | Post-1.0 (no version bump) |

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
| Tier 1 prompt and output parser rewrite (SmolVLM single-line JSON example + tolerant parsing, 23 files / 136 tests), persistent screen-reader live region with keyboard/narrow-viewport automation, 30-case synthetic perspective stress baseline, release archive `docs/bench/v1.0.0.md` | Done (real-WebGPU re-test blocked by mirror rate limit; manual screen-reader walkthrough not done) | 1.0.0 |
| Perspective rectification shipped (in-browser Hough lines + vanishing-point homography + bilinear resampling, `apps/web/src/perspective.ts` + 3 unit tests), oblique pie ellipse parameter-angle sampling, first-slice cross-0° legend alignment fix; perspective set 20/30 → 0/30 failing, degraded 60/60 and synthetic 300/300 do not regress | Done | 1.0.0 |
| 1.0.0 supplementary delivery: 8-package kernel tarball standalone demo, blank-HTML one-line iframe embed smoke, in-browser perf probes `docs/perf.md`, one-pager, 5 UI screenshots + `demo.gif`, ~1′37″ scripted demo video draft, tag `v1.0.0` | Done (GitHub Release `v1.0.0` published with three assets; npm registry publication still needs credentials; video is a draft, not live-action) | 1.0.0 |
| Automated accessibility audit (axe-core WCAG 2.2 A/AA, 66 scans over PWA + offline bundle, 0 violations), Tier 1 multi-sample comparison (13 samples, Tier 0 63/70 vs Tier 1 4/70, net gain +0), virtual screen-reader smoke | Done (automation is not a manual walkthrough; Tier 1 remains a gap-filling reference only) | 1.0.0 |
| Multi-series and uncertain data in rule-based Q&A/narration, multi-series explorer canvas, institution offline bundle (`package:institution` / `check:institution`) | Done | 1.0.0 |
| ChartArena rounds 19–22 (tiny pie-boundary merging, rotated x-axis category OCR and tick-position alignment, etc.): 72 Chinese images, micro 57.8% / macro 47.1%, pass 21 / warn 42 / fail 9 | Done (external-set scope, reported separately) | 1.0.0 |
| Real phone-photo samples, manual screen-reader acceptance (VoiceOver / TalkBack), three-device E2E, mid-range Android performance, real blind-user testing | Not done (real-user testing deferred by agreement with the owner; automated 0-violation audit is not a manual walkthrough) | Post-1.0 (no version bump) |
| Public npm registry release, live-action demo video | Not done (GitHub Release `v1.0.0` with three assets published; tarball and both embedding forms verified; npm publishing needs credentials) | Post-1.0 (no version bump) |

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
- [One-pager `docs/one-pager.md`](./docs/one-pager.md) — problem / approach / innovation / data / roadmap / links / caveats on one page (Chinese)
- [Automated accessibility audit `docs/a11y-audit.md`](./docs/a11y-audit.md) — axe-core WCAG 2.2 A/AA audit (66 scans over PWA + offline bundle, 0 violations; automation is not a manual VoiceOver/TalkBack walkthrough)
- [Institution offline bundle deployment and verification `docs/offline-deploy.md`](./docs/offline-deploy.md) — `pnpm package:institution` / `pnpm check:institution`, manifest / SHA-256 / zip / headless smoke
- [ChartArena external set `docs/bench-chartarena.md`](./docs/bench-chartarena.md) and [Tier 1 multi-sample comparison `docs/bench-tier1.md`](./docs/bench-tier1.md) — external real-photo scope (72 Chinese images, micro 57.8% / macro 47.1%) and the 13-sample Tier 1 comparison (gap-filling reference only)
- [Perf probes `docs/perf.md`](./docs/perf.md) — in-browser first-sentence readiness and explorer key response (desktop headless Chromium; generated by `pnpm perf`)
- [Kernel packages and embedding `docs/npm-kernel.md`](./docs/npm-kernel.md) — 8-package tarball standalone install demo, one-line iframe and `<chart-reader>` Web Component verification
- [Demo assets `docs/assets/`](./docs/assets/) and [demo video draft `docs/demo/`](./docs/demo/README.md) — 5 UI screenshots, 10 s `demo.gif`, ~1′37″ scripted recording + synthesized narration (not live-action; caveats in the README)
- [Weekly progress `docs/weekly/`](./docs/weekly/) — weekly notes on what was done, blockers, self-check status and next steps (latest [2027-01-04.md](./docs/weekly/2027-01-04.md), Chinese)
- [Handbook `docs/handbook.md`](./docs/handbook.md) — product definition, interaction spec, Chart-IR, three-path extraction, verification rules, evaluation system, schedule, and team roles (single master document, Chinese)
- [Naming and metadata `docs/naming.md`](./docs/naming.md) — repository name, description, topics, and version policy (Chinese)
- [Architecture decision records](./docs/adr/) — ADR-0001 browser-only zero-server, ADR-0002 Tier 0 without large models, ADR-0003 monorepo skeleton, ADR-0004 degraded robustness and offline bundle revision (Chinese)
- [Contributing](./CONTRIBUTING.md) · [Changelog](./CHANGELOG.md) · [Security](./SECURITY.md) · [Code of Conduct](./CODE_OF_CONDUCT.md) · [Third-party notices](./THIRD-PARTY.md) (Chinese)
