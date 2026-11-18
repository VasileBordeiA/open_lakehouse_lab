# Lakehouse kickoff deck — design

## Intent

The lab owner attended a conference lakehouse workshop whose slides (`bigDatapresentation/BDW Lakehouse HoL - 10_07_2026.pdf`, 43 slides) mix a good technical story about Apache Iceberg with vendor marketing. They want a **beautiful, animated, vendor-neutral HTML presentation** built from that story. It should work as the **kickoff talk for the local open-lakehouse lab** in this repo: presented to department colleagues before they work through the notebooks on their own.

Success: the presenter opens one HTML file (offline, no install), clicks through a talk of about 35–45 minutes whose diagrams animate step by step to explain each mechanism, and lands on "here's your lab, here's how to start". It contains no Cloudera branding, palette, logos or pitch.

## Decisions made with the owner

| Decision | Choice |
|---|---|
| Framing | Kickoff for the local lab: the same Iceberg story, vendor-neutral, ending with the lab's stack, journey, notebooks and start command |
| Format | **Single self-contained HTML file**: works offline, keyboard-driven, step reveals, speaker notes, presenter view |
| Look | Its own neutral look (not the org's FieldOS / OneVizion design system) |
| Build approach | **A: custom lightweight deck engine** + inline SVG diagrams animated with GSAP, built into the file |

## Goals / non-goals / anti-goals

**Goals**
- Keep the original's technical arc: lakehouse → limits of the Hive table format → how Iceberg works → features → the hands-on lab.
- Turn the static diagrams into **step-driven animations that explain mechanisms**: the metadata tree assembling, snapshots advancing under readers and writers, a commit conflict and retry, copy-on-write vs merge-on-read file rewrites, MERGE matched/not-matched, time travel, branches and tags, schema evolution by field id, hidden partitioning, partition evolution, migration, compaction, rollback.
- Presenter comfort: speaker notes for every slide; a presenter window with notes, timer and next-slide preview; works on a projector and a laptop screen.
- Technically accurate. Every SQL snippet uses syntax that runs in the lab's engines (Spark 3.5 / Trino 484 / Iceberg 1.10), or is clearly labelled as another engine's syntax.

**Non-goals**
- No video export, no claude.ai artifact, no PPTX.
- No reuse of the original's photos or third-party images (movie stills, AI art, landscape photos, customer logos). They are replaced by drawn diagrams and typographic slides.
- No Agent Studio / AI-chat content (out of scope for the lab).

**Anti-goals (failure even if it "works")**
- Anything that reads as Cloudera: the deep-navy + orange + violet palette, the rounded-square "pixel" ornaments, the "true hybrid", "only X offers 5 engines" or SDX claims, the Kudu/HBase storage-offerings chart.
- Ambient decoration that moves while the presenter is talking, or slides that animate on their own without a step.
- Walls of bullets copied from the PDF. Detail belongs in the speaker notes.
- Needing the internet, Node or a server to present.

## Art direction

**Concept: the waterline.** An iceberg shows a small tip and hides most of its mass. Iceberg tables do the same: above the water, engines and people see one table and plain SQL. Below the water sit the metadata files, manifest lists, manifests and Parquet data files that make it work. Diagram slides that are about the table's internals use a horizontal waterline (around 45–55% of the stage height). Things that users see sit above it; files sit below it. That is the deck's one bold idea. Everything else stays quiet.

**Palette (5 tokens, cool and glacial; amber is reserved for meaning)**
- `ice` #EEF5F6: default slide background (projector friendly)
- `abyss` #0A2A33: deep water, section dividers, below-waterline zone, primary text on light
- `glacier` #7FC8CC: secondary fills, lines, above-water tint
- `current` #1F7A86: primary accent for diagram strokes, active elements and links
- `buoy` #E9A23B: **only** marks change (a new snapshot, a rewritten file, a conflict, the "now" pointer). Never decorative.
- Plus neutrals derived from abyss (tints for secondary text and rules). Check contrast at WCAG AA for text.

**Type (OFL fonts, embedded as base64 woff2, Latin subset)**
- Headlines: **IBM Plex Sans Condensed** SemiBold, large and tight. The condensed verticals echo ice columns and data-file stacks.
- Body: **IBM Plex Sans** Regular/Medium.
- Code and file paths only: **IBM Plex Mono**.
- Sentence case everywhere. No all-caps eyebrows, no single highlighted word in headlines, no "A · B · C" meta strings.
- Type scale on the 1920×1080 stage: headline 72–88 px, subhead 36 px, body 30–34 px, code 24–26 px, notes in the presenter view 20 px.

**Layout**
- A fixed 1920×1080 logical stage, scaled to fit the viewport (letterboxed with `abyss`).
- Headlines are left-aligned at the top-left, on a consistent left margin (about 120 px). Diagrams take the right two-thirds or the full width.
- At most about 6 short lines of on-slide text. Everything else goes in the notes.
- Section dividers: full `abyss` slides with the part number (the parts *are* a sequence) and title. These carry the only slow transition in the deck: the waterline rising.

```
content slide                         waterline diagram slide
+--------------------------------+    +--------------------------------+
| Headline (condensed)           |    | Headline                       |
| two or three short lines   [ diagram ] |  SQL / engines / table (above) |
|                                |    |~~~~~~~~~~~~ waterline ~~~~~~~~~~|
|                                |    |  metadata → manifests → files  |
+--------------------------------+    +--------------------------------+
```

**Motion principles**
- Motion explains a mechanism. Each diagram slide has an orchestrated build split into presenter-driven **steps** (one key press = one step). Nothing advances by itself.
- Slide-to-slide transition: a short crossfade (about 250 ms). Divider slides get the waterline-rise (about 700 ms).
- Easing: GSAP `power2.out` for entrances and `power1.inOut` for moves. Durations 300–700 ms. Staggers for file stacks.
- Going back (←) shows the previous step's end state instantly. No reverse animation is needed.
- `prefers-reduced-motion`: steps still reveal, with no movement (instant opacity changes).
- The title slide may have one subtle loop (a gentle waterline shimmer). It stops on the first key press.

## Engine (single file)

- Keys: → / Space / PageDown = next step or slide; ← / PageUp = previous; Home / End; `F` fullscreen; `S` presenter window; `O` overview grid of all slides; `?` key help; number + Enter jumps to a slide.
- The URL hash tracks the slide (`#12`) and survives reload.
- **Presenter window** (`S`): opens a second window from the same file. It shows the current slide's notes, the next slide's thumbnail, the elapsed timer and the slide counter, and stays in sync both ways (BroadcastChannel, with a `postMessage` fallback). It must work from `file://`.
- Steps are declared per slide: a slide registers a timeline with labelled steps (GSAP timeline + step labels). The engine plays to the next label, and jumps instantly to a label when going back or jumping.
- **Print / PDF**: `Ctrl/Cmd+P` prints one slide per page, each in its fully built final state, with notes off.
- Mobile/touch: swipe left/right. The stage scales down (a quality floor, not the main target).
- Visible focus, keyboard-only operable, `lang="en"`, slide titles exposed for screen readers.

## Content outline (about 36 slides; [n] = original PDF page)

**Opening**
1. Title: "Build an open lakehouse", with subtitle "Kickoff for the hands-on lab". Iceberg-and-waterline hero. Tip label "one table", under water "files". No conference or vendor names.
2. Where we're going: the four parts as a sequence.

**Part 1: The lakehouse**
3. Warehouse + lake = lakehouse: three columns animate together, with neutral facts [4] (drop the dubious "introduced in 2019 by JellyVision" history claim).
4. A definition: the short attributed quote (Gartner, "Exploring Lakehouse architecture & use cases", Jan 2022) [5].
5. What makes it *open*: open table format, open engines, diverse community [6]. Neutral wording, no swipes at named vendors.
6. The lakehouse checklist (after Armbrust et al., CIDR 2021): checks tick in one by one [7], with no vendor column.
7. One copy, many workloads: ingestion, streaming, batch engineering, SQL warehouse and ML all arrow into one Iceberg table layer [10/42, neutralised].
8. Ingest → process → consume flow with example open-source engines (Kafka/NiFi, Flink, Spark, Trino, notebooks) [12].

**Part 2: Why a new table format** (divider [14])
9. Divider.
10. The Hive-style layout: a directory tree types itself out. Table state lives in two places (metastore + file listing) [15].
11. Where it breaks: the 12 limitations [16] regrouped into 4 animated clusters (correctness, performance, flexibility, history), each revealing 2–4 short items.
12. What we needed: a format that tracks files itself, commits atomically, scales on object stores and keeps history [16 bottom]. It replaces the movie-still slide [17].

**Part 3: How Iceberg works** (divider)
13. Divider.
14. **The waterline tree**: catalog pointer above the water; metadata file → manifest list → manifests → data files build downward step by step. A second commit then adds s1 and swings the pointer (buoy) [9, 19].
15. One format, many engines: a stack of engines / Iceberg table format / file formats (Parquet, Avro, ORC) / storage (S3-compatible, HDFS, ADLS, GCS) [13]. Text only: "Created at Netflix, Apache top-level project since 2020". No customer logos.
16. What the design buys you: callouts land on the tree. Snapshot isolation, partition info in manifest lists, file stats in manifests, plain Parquet below [19, 18].
17. Snapshots, readers, writers: a timeline S1→S5 where readers attach to old snapshots while a writer prepares S6 (dashed, then commits in buoy) [20].
18. Commit conflict: W1 and W2 both start from S1; W1 commits S2; W2's swap fails (buoy ✕); W2 rebases and commits S3. Atomic compare-and-swap [21].
19. Row-level changes (format v2): copy-on-write rewrites whole files vs merge-on-read adds delete files, side by side. Use cases: GDPR deletes, corrections, upserts [22]. Note which engine does what (Spark honours `write.*.mode`; Trino uses delete files), matching the lab's notebooks.
20. MERGE INTO for changing data: the syntax, then rows sort into matched → update / not matched → insert. Tie to the lab's 8 corrections + 7 late arrivals → 1,207 [23].
21. Time travel: a snapshot scrubber. The query result changes as the pointer moves back, and the live table doesn't change. Show lab syntax: Trino `FOR VERSION AS OF` / `FOR TIMESTAMP AS OF`, Spark `VERSION AS OF` / `TIMESTAMP AS OF`. Three use cases: audit, reproducibility, recover from mistakes [25, 26].
22. Branches and tags: a git-like graph with a main line, an audit branch and an end-of-month tag, plus retention. Spark SQL syntax [27].
23. Schema evolution by field id: columns carry ids. Rename, add and reorder animate while data files stay untouched (they don't move). Metadata-only change [30].
24. Hidden partitioning: `days(ts)` transform. The query filters on `ts` only and files are pruned automatically [24, 31].
25. Partition evolution: month partitions for old data, day partitions for new data, and one query spanning both with no rewrite [32].
26. Getting existing tables in: in-place (snapshot/migrate/add_files rewrite only metadata) vs CTAS/RTAS (rewrite data), side by side [28, 29].
27. Keeping tables healthy: expire snapshots, rollback, compaction. Small files merge into big ones, and the pointer swings [34, 35, 36].
28. What we gained: before/after comparison of the old layout vs Iceberg (a two-column contrast with short phrases) [37].
29. Summary: key benefits in neutral terms (performance at scale, open and no lock-in, many engines on one copy, data quality via ACID/time travel/evolution) [39].

**Part 4: Your lab** (divider)
30. Divider.
31. Your lab's architecture builds on the waterline: JupyterLab+Spark and Trino (+ CloudBeaver) above; the REST catalog at the waterline; RustFS object storage below. All on your laptop with one command. It replaces "What are we doing now?" [41].
32. The journey: raw JSON → clean → Iceberg table → Trino → MERGE → schema evolution → time travel → ML. Animated counters: 1,212 → 1,200 → 1,207 rows; 300 sessions; AUC ≈ 0.85.
33. Six notebooks: 00–04 plus 99 with times (20, 45, 30, 45, 40 min; reset). A sequence, so numbering is meaningful.
34. Start: `docker compose up -d --build`, the URLs (JupyterLab :8888, CloudBeaver :8978, storage console :9001/rustfs/console/), "open notebooks/00_start_here.ipynb".
35. Questions.
(Dropped from the original: strategic priorities [2], platform [3], storage-offerings chart [11], evolution image [14 image], materialized views [33], vendor SQL support matrix [38] (optionally replaced by a small "Spark vs Trino in this lab" table only if every cell is verified), the tinyurl lab guide [43].)

Every slide has 3–8 sentences of speaker notes in plain English: what to say, plus the detail cut from the slide. Notes reference the lab notebook where the concept is practised (e.g. "you'll do this in 03").

## Build and repository layout

In the lab repo (`open-lakehouse-lab/`), on a feature branch:

```
presentation/
├── lakehouse-kickoff.html      # built single file (committed — this is what people open)
├── src/
│   ├── index.html              # stage shell + slide markup (<section data-notes="…">)
│   ├── deck.css                # tokens, layout, slide styles, print styles
│   ├── engine.js               # navigation, steps, presenter sync, overview, print
│   └── slides/*.js             # one module per animated slide (registers its GSAP timeline + step labels)
├── vendor/
│   ├── gsap.min.js             # pinned GSAP 3.x (free standard license), header kept
│   └── fonts/*.woff2           # IBM Plex subsets + OFL.txt
└── build.py                    # stdlib only: inlines CSS/JS/fonts (base64) into lakehouse-kickoff.html
```
- `python3 presentation/build.py` produces the single file. No network, no Node.
- README: add a short "Kickoff presentation" section (how to open and present, keys).

## Verification

- `build.py` output opens from `file://` with zero network requests. Playwright: offline context, assert no requests.
- Playwright screenshots of **every slide at its final step** at 1920×1080 and 1280×720 (stored outside the repo for review). Assert no text overflows the stage, nothing is clipped, and no console errors.
- Scripted keyboard pass: step through the whole deck forward and backward; slide count and step counts match the declarations; the hash updates; reload resumes.
- Presenter window: opens, shows notes and next slide, and stays in sync both ways from `file://`.
- Reduced motion: emulate `prefers-reduced-motion: reduce`, step through, everything reveals.
- Print: print-to-PDF produces one page per slide in its final state.
- SQL accuracy: every SQL/procedure snippet on a slide is run against the running lab stack (Spark via the jupyter container, Trino via its CLI) on a scratch table, or labelled with the engine it belongs to.
- Branding scan: no "Cloudera", "CDP", "CDW", "SDX", "Impala"-as-our-engine, the Cloudera hex colours, or the original images.
- File size target: under 1.5 MB.

## Calls made after the builder check (owner can override)

1. **Presenter sync works in any browser.** The primary channel is `postMessage` (target `*`) between the deck window and the presenter window it opened (`window.open` / `window.opener`), which works from `file://` in Chrome, Edge, Firefox and Safari. `BroadcastChannel` is an extra path where available. Automated tests run in Chromium. Safari/Firefox get a manual smoke check if available; otherwise that's noted at handoff. Projector assumed 16:9, letterboxed otherwise.
2. **Reload and jumps show the slide fully built.** The hash holds only the slide number (`#12`). Reload, overview-grid jumps, number+Enter and going back all land on the slide's final state. Advancing forward into a slide starts at its first step.
3. **Speaker notes are honest about what's practised.** Slides whose topic the lab practises point to the notebook (MERGE, schema evolution, snapshots and time travel → 03; engines on one table → 02; ML → 04). Topics the lab doesn't practise (branches/tags, hidden-partition pruning details, partition evolution, migration, compaction) are marked "not in the lab — try it later on a scratch table".
4. **Lab numbers on slides 32–33 come from the lab's executed solutions:** 1,212 → 1,200 → 1,207 rows, 300 training sessions, AUC 0.845.
5. **Fonts:** IBM Plex woff2 Latin files are vendored once (subset with fonttools outside `build.py` if needed). `build.py` stays stdlib-only.

## Left to the builder

Exact GSAP version (pinned 3.x), font subset ranges, precise diagram geometry, per-slide copy within the outline, and wording of speaker notes. Any added or dropped slide beyond the outline needs a reason in the commit message.
