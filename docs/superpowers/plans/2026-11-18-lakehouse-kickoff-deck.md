# Lakehouse Kickoff Deck Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single self-contained, offline HTML presentation (`presentation/lakehouse-kickoff.html`): a vendor-neutral, animated Iceberg/lakehouse kickoff talk that ends with the local lab.

**Architecture:** Sources in `presentation/src/` (shell HTML with all slide markup and notes, one CSS file, a small deck engine, one JS module per animated slide), GSAP and IBM Plex fonts vendored in `presentation/vendor/`, and a stdlib-only `presentation/build.py` that inlines everything (fonts as base64) into one HTML file. A browser test page (`presentation/tests/engine-tests.html`) plus Playwright checks verify navigation, steps, overflow and offline behaviour.

**Tech Stack:** HTML/CSS/vanilla JS, inline SVG, GSAP 3.13.x (free standard license), IBM Plex Sans / Sans Condensed / Mono (OFL), Python 3 stdlib (build + unittest), Playwright (MCP browser tools) for verification.

**Spec:** `docs/superpowers/specs/2026-11-18-lakehouse-kickoff-deck-design.md`. It holds the content outline (slides 1–35), art direction, motion principles, engine behaviour and the "calls made" section. Read it.

## Global Constraints

- Repo `/Users/vasilebordei/Desktop/learning/DataEngineering/open-lakehouse-lab`, branch `kickoff-deck`. Never commit to `main`; never push.
- Output must work from `file://` with **zero network requests**. No CDN links, no web fonts from the internet, no Node or server needed to present.
- Stage: 1920×1080 logical, scaled to fit the viewport, letterboxed with `abyss`.
- Tokens (exact): `ice #EEF5F6` (default background), `abyss #0A2A33` (deep water / dividers / primary text), `glacier #7FC8CC`, `current #1F7A86` (primary accent), `buoy #E9A23B` (**only** marks change: new snapshot, rewritten file, conflict, "now" pointer). Neutrals are derived from abyss. Text contrast WCAG AA.
- Type: headlines IBM Plex Sans Condensed SemiBold; body IBM Plex Sans; code and paths IBM Plex Mono. Sentence case. No all-caps eyebrows, no single-word accent in headlines, no "A · B · C" meta strings.
- Never use: Cloudera / CDP / CDW / SDX names, their navy #120046, orange #FF5F00 or violet #5B5BFF, the rounded-square pixel ornaments, or any image from the original PDF. No customer logos.
- Keys: → / Space / PageDown next; ← / PageUp previous; Home / End; `F` fullscreen; `S` presenter window; `O` overview; `?` help; digits+Enter jump. Swipe on touch.
- Hash = slide number only (`#12`). Reload, jumps, overview and going back show the slide's **final** state; advancing forward into a slide starts at step 0.
- Motion: presenter-driven steps only. Crossfade about 250 ms between slides; waterline-rise about 700 ms on dividers; `power2.out` / `power1.inOut`; 300–700 ms. `prefers-reduced-motion`: instant reveals. The only ambient loop is the title-slide shimmer, which stops on the first key press.
- On-slide text: at most about 6 short lines. Every slide has speaker notes (3–8 sentences).
- SQL on slides must run in the lab (Spark 3.5.9 / Trino 484 / Iceberg 1.10), or be labelled with its engine.
- Lab facts: 1,212 raw → 1,200 clean → 1,207 after MERGE; 300 training sessions; AUC 0.845; notebook times 00=20, 01=45, 02=30, 03=45, 04=40 min, 99 reset; URLs JupyterLab http://localhost:8888, CloudBeaver http://localhost:8978, storage console http://localhost:9001/rustfs/console/; start `docker compose up -d --build`.
- Built file under 1.5 MB.
- Screenshots and other review artifacts go in the git-ignored SDD workspace (`.superpowers/sdd/2026-11-18-lakehouse-kickoff-deck/`), never in the repo.

## Review Focus

1. **Presenter on a different screen size** (1366×768 laptop, 4:3 projector). Expect the stage to scale with no clipped text. Pinned by the audit at 1280×720 and 1024×768 in Task 9.
2. **Presenter mashes keys / goes back mid-animation.** Expect no stuck half-built states: back lands on the previous step's end state. Pinned by `rapid-input` in the engine tests (Task 2).
3. **Opened by double-click on Windows/Safari.** Expect it to work from `file://` with no network. Pinned by the offline Playwright check (Task 9) and the postMessage-first presenter sync tested in Task 2.
4. **Printing handouts.** Expect one page per slide in its final state. Pinned by the print check in Task 9.
5. **Reduced-motion users.** Expect all content to still appear. Pinned by the reduced-motion pass in Task 9.

---

## File Structure

```
presentation/
├── lakehouse-kickoff.html        # BUILT single file (committed)
├── build.py                      # stdlib: inline CSS/JS/fonts into the single file
├── src/
│   ├── index.html                # stage shell + every <section class="slide"> with <aside class="notes">
│   ├── deck.css                  # tokens, type scale, layouts, components, print, reduced-motion
│   ├── engine.js                 # Deck engine (navigation, steps, hash, overview, help, presenter sync, audit)
│   └── slides/NN-<id>.js         # one module per animated slide
├── vendor/
│   ├── gsap.min.js               # pinned GSAP 3.13.x with license header
│   ├── GSAP-LICENSE.txt
│   └── fonts/*.woff2 + OFL.txt
└── tests/
    ├── test_build.py             # unittest for build.py (host python3)
    └── engine-tests.html         # in-browser engine test page (fixture slides), results as JSON in #results
```

## Engine interfaces (shared by every task)

- Slide markup: `<section class="slide" data-id="<id>" data-title="<plain title>" [data-layout="divider|waterline|content|title"]> … <aside class="notes">…</aside></section>` in `src/index.html`, in deck order.
- Slide module registration (in `src/slides/*.js`):
  `Deck.register(id: string, { steps: string[], build: (el: HTMLElement, gsap) => gsap.core.Timeline, loop?: (el) => {stop(): void} })`
  `build` returns a **paused** timeline with one label per entry in `steps` (in order). Label `steps[i]` marks the end state of step i+1. Step 0 = timeline at 0 (initial state).
- Engine global `window.Deck` exposes (used by tests and the presenter):
  `count(): number`, `index(): number` (0-based), `step(): number`, `stepsOf(i): number`, `go(i: number, step?: number|'end')`, `next()`, `prev()`, `notes(i): string`, `title(i): string`, `audit(): {slide:number, id:string, overflow:string[]}[]` (elements whose bounding box leaves the 1920×1080 stage, plus text overflowing its own box), `on(event: 'change', fn)`.
- Presenter sync message shape: `{type:'deck', action:'state'|'go'|'next'|'prev', index, step}` via `postMessage(msg, '*')` between `window.open`ed presenter and opener, plus `BroadcastChannel('lakehouse-deck')` where available.

---

### Task 1: Scaffold, vendor assets, build script

**Files:** Create `presentation/build.py`, `presentation/tests/test_build.py`, `presentation/vendor/gsap.min.js` + `GSAP-LICENSE.txt`, `presentation/vendor/fonts/` (IBM Plex Sans 400/500/600, Plex Sans Condensed 600, Plex Mono 400, Latin woff2) + `OFL.txt`, a minimal `presentation/src/index.html`, `deck.css`, `engine.js` (stubs), and commit the spec + this plan.

**Interfaces:**
- Produces: `build(src_dir: Path, vendor_dir: Path, out_file: Path) -> int` (returns output size in bytes). It replaces `<link rel="stylesheet" href="deck.css">` with an inline `<style>`, every `<script src="…">` (engine, vendor, slides in `index.html` order) with inline `<script>`, and every `url(../vendor/fonts/X.woff2)` in CSS with a `data:font/woff2;base64,…` URI. CLI: `python3 presentation/build.py` writes `presentation/lakehouse-kickoff.html`.

- [ ] **Step 1: Failing tests** in `tests/test_build.py` (unittest, tmp fixture dirs): `test_inlines_css_and_scripts` (no `<link rel="stylesheet"`, no `<script src=` in the output; fixture CSS/JS content present); `test_fonts_become_data_uris` (no `.woff2"` / `url(../` left; `data:font/woff2;base64,` present); `test_no_external_urls` (the output contains no `http://` or `https://` except inside an allowlist of license-comment lines); `test_script_order_preserved`; `test_missing_asset_fails_loudly` (a missing file raises an error naming it).
- [ ] **Step 2:** `python3 -m unittest discover -s presentation/tests -p 'test_build.py' -v`. Expected: FAIL (no module).
- [ ] **Step 3:** Implement `build.py`. Download GSAP 3.13.x `gsap.min.js` (cdnjs or jsdelivr, exact version) and the Plex woff2 files (OFL), and vendor them. Subset fonts to Latin with fonttools in a throwaway venv only if a file exceeds about 60 KB.
- [ ] **Step 4:** Tests PASS; `python3 presentation/build.py` prints the size.
- [ ] **Step 5:** Commit `chore: scaffold kickoff deck with vendored GSAP, Plex fonts and build script`.

### Task 2: Deck engine + presenter window

**Files:** `presentation/src/engine.js`, the engine/layout parts of `presentation/src/deck.css`, `presentation/tests/engine-tests.html`.

**Interfaces:** Produces `window.Deck` exactly as in "Engine interfaces", the key bindings, hash behaviour, overview (`O`), help (`?`), fullscreen (`F`), presenter window (`S`: same file opened with `#presenter`; shows the current slide's notes, the next slide's title and thumbnail, an elapsed timer that starts on the first navigation and resets with `R` in the presenter, and a slide counter; navigating in either window syncs the other), print CSS (all slides, final states, one per page), and reduced-motion handling (timelines jump to labels).

- [ ] **Step 1: Failing tests** in `tests/engine-tests.html`. It loads `../src/engine.js` + vendored GSAP + 3 fixture slides (static; 2-step; 3-step), runs assertions and writes `{"passed":n,"failed":m,"failures":[…]}` into `<pre id="results">`. Tests:
  - `count-and-titles`: count 3, titles match.
  - `forward-steps`: from slide 0, `next()` ×1 goes to slide 1 at step 0; ×2 more reaches step 2 (end); then `next()` moves to slide 2.
  - `back-lands-on-end-state`: from slide 2 step 0, `prev()` → slide 1 at its end step, with the timeline progress 1.
  - `jump-is-final-state`: `go(2)` gives step 3 (end), progress 1.
  - `hash-sync`: `go(1)` sets `#2`; setting `location.hash='#3'` moves to index 2.
  - `rapid-input`: 10 `next()` + 7 `prev()` calls within 50 ms leave a consistent `index()/step()` with that timeline's progress at the step's label.
  - `reduced-motion`: with the reduced flag forced, `next()` lands instantly at the label.
  - `audit-detects-overflow`: a fixture element placed at x=2000 is reported.
  - `presenter-message`: posting `{type:'deck',action:'go',index:1,step:0}` to the window moves the deck.
- [ ] **Step 2:** Open `engine-tests.html` via Playwright (`file://`); read `#results`. Expected: failures (engine is a stub).
- [ ] **Step 3:** Implement the engine and layout CSS (stage scaling, crossfade, divider waterline-rise hook, overview grid, help overlay, presenter view layout, print, reduced motion).
- [ ] **Step 4:** `#results` shows 0 failures. Manually (Playwright) open the presenter with `S` from a built fixture deck, navigate in both windows, confirm sync, take a screenshot into the SDD workspace.
- [ ] **Step 5:** Commit `feat: deck engine with steps, overview, presenter window and print`.

### Task 3: Visual system + opening + Part 1 (slides 1–8)

**Files:** `presentation/src/deck.css` (tokens, type scale, layouts `title|content|divider|waterline`, reusable SVG styles: file glyph, snapshot node, arrow, waterline), `presentation/src/index.html` (slides 1–8 markup + notes), `presentation/src/slides/01-title.js`, `03-lakehouse.js`, `06-checklist.js`, `07-one-copy.js` (others static or CSS-only).

Content per spec outline slides 1–8 (exact copy within the outline is the builder's; facts per spec). The title hero is the iceberg + waterline (tip labelled "one table", underwater labelled "files"), with the shimmer loop. Slide 4 quote attributed to "Gartner, Exploring Lakehouse architecture & use cases, Jan 2022". Slide 6 attributed to "after Armbrust et al., CIDR 2021".

- [ ] **Step 1: Define checks.** In the built deck via Playwright: `Deck.count() ≥ 8`; for i in 0..7, `go(i,'end')` and `Deck.audit()` is empty; screenshots of slides 1–8 at their final state at 1920×1080 into the SDD workspace; console has no errors; notes non-empty for each.
- [ ] **Step 2:** Run the checks. Expected FAIL (slides missing).
- [ ] **Step 3:** Implement the tokens, components and slides 1–8; build.
- [ ] **Step 4:** Checks PASS. Review the screenshots against the art direction (palette discipline, sentence case, ≤ 6 lines, no tell-tale defaults) and fix what reads as generic.
- [ ] **Step 5:** Commit `feat: deck visual system, opening and part 1 slides`.

### Task 4: Part 2 (slides 9–12)

**Files:** `index.html` (slides 9–12 + notes), `slides/10-hive-layout.js` (directory tree types out line by line, then the "two places" split highlights), `slides/11-limits.js` (4 clusters reveal: correctness, performance, flexibility, history).

- [ ] Steps 1–5 as Task 3, scoped to slides 9–12 (audit, screenshots, notes, no console errors). Plus: every `Deck.stepsOf(i)` equals the module's `steps.length`. Commit `feat: part 2 slides — limits of the Hive table format`.

### Task 5: Part 3a — Iceberg internals (slides 13–18)

**Files:** `index.html` (13–18 + notes), `slides/14-waterline-tree.js` (steps: catalog → metadata file s0 → manifest list → manifests → data files; then a second commit adds s1 and the pointer swings in buoy), `slides/15-engines-stack.js`, `slides/16-design-callouts.js`, `slides/17-snapshots.js` (readers on S3/S5, writer prepares dashed S6, commits buoy), `slides/18-conflict.js` (W1/W2 from S1; W1 commits S2; W2 CAS fails with buoy ✕; W2 rebases, commits S3).

- [ ] Steps 1–5 as Task 3, scoped to 13–18. Plus: going back mid-slide restores the previous label's state exactly (spot-check slides 14 and 18 with Playwright screenshots at each step). Commit `feat: part 3a slides — how Iceberg works`.

### Task 6: Part 3b — changing data (slides 19–22)

**Files:** `index.html` (19–22 + notes), `slides/19-cow-mor.js` (left: a file is rewritten whole, buoy; right: a small delete file appears beside the untouched file), `slides/20-merge.js` (MERGE syntax, then source rows fly into matched→update / not matched→insert lanes; counters 1,200 → 1,207), `slides/21-time-travel.js` (snapshot scrubber; result panel changes; live table badge unchanged; Spark + Trino syntax), `slides/22-branches-tags.js` (main line, audit branch, EOM tag, retention labels; Spark SQL syntax).

- [ ] Steps 1–5 as Task 3, scoped to 19–22. Plus: the SQL shown on 20–22 is run in the lab on a scratch table (`open_lakehouse.deck_scratch`, created and dropped with PURGE) through Spark (`docker compose exec -T jupyter python …`) or Trino (`docker compose exec -T trino trino --execute …`). Record the commands and outputs in the report; label any snippet that is for an engine not in the lab. Leave `events_enriched` untouched. Commit `feat: part 3b slides — row-level changes, MERGE, time travel, branches`.

### Task 7: Part 3c — evolution and maintenance (slides 23–29)

**Files:** `index.html` (23–29 + notes), `slides/23-schema-evolution.js` (field ids on columns; rename/add/reorder animate in the schema while the file glyphs below stay still), `slides/24-hidden-partitioning.js` (query on `ts` prunes `days(ts)` partitions), `slides/25-partition-evolution.js` (month blocks then day blocks; one query spans both), `slides/26-migration.js` (in-place vs CTAS side by side; only metadata is new vs files copied), `slides/27-maintenance.js` (expire, rollback pointer swing, compaction small→big files), static or light 28–29.

- [ ] Steps 1–5 as Task 3, scoped to 23–29, with the same SQL verification rule as Task 6 for snippets on 23–27 (procedures: `rewrite_data_files`, `expire_snapshots`, `rollback_to_snapshot`, `snapshot`/`migrate`/`add_files` only where they run in the lab; otherwise labelled). Commit `feat: part 3c slides — evolution and maintenance`.

### Task 8: Part 4 — your lab (slides 30–35)

**Files:** `index.html` (30–35 + notes), `slides/31-lab-architecture.js` (waterline: JupyterLab+Spark, Trino, CloudBeaver above; REST catalog at the waterline; RustFS below; each appears on a step), `slides/32-journey.js` (path raw JSON → clean → Iceberg → Trino → MERGE → schema → time travel → ML; animated counters 1,212 → 1,200 → 1,207, 300 sessions, AUC 0.845), static 33–35.

- [ ] Steps 1–5 as Task 3, scoped to 30–35. Plus: every lab fact matches the Global Constraints values exactly. Commit `feat: part 4 slides — your lab`.

### Task 9: Whole-deck verification, README, final build

**Files:** `README.md` (add a "Kickoff presentation" section: open `presentation/lakehouse-kickoff.html`, keys, presenter window, print to PDF, rebuild with `python3 presentation/build.py`), the final `presentation/lakehouse-kickoff.html`.

- [ ] **Step 1: Whole-deck checks** via Playwright against the built file from `file://`:
  (a) **offline**: no network requests while loading and stepping through all slides;
  (b) **audit** empty for every slide at its final state at 1920×1080, 1280×720 and 1024×768;
  (c) full **forward pass** through every step and a **backward pass** with no console errors, with step counts equal to the module declarations;
  (d) **reduced motion** (`emulateMedia reducedMotion: 'reduce'`): forward pass reveals everything;
  (e) **print**: PDF via the browser (or `page.pdf` equivalent) has one page per slide;
  (f) **presenter**: open with `S`, sync both ways;
  (g) **branding scan** of the built file and sources: none of `Cloudera|CDP|CDW|SDX|#120046|#FF5F00|#5B5BFF` (case-insensitive), and no `<img` referencing external or PDF-derived images;
  (h) **size** < 1.5 MB;
  (i) **notes** non-empty for every slide.
  Save the contact sheet (all final-state screenshots) in the SDD workspace.
- [ ] **Step 2:** Fix anything failing. Re-run `python3 -m unittest discover -s presentation/tests -p 'test_build.py'` and `engine-tests.html` (0 failures).
- [ ] **Step 3:** README section; final `python3 presentation/build.py`; commit `docs: kickoff presentation section in README and final build`.
