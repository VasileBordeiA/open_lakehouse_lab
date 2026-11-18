# Local Open Lakehouse Lab — design & plan

## Context

The lab owner attended the Big Data Week Bucharest hands-on lab "From Raw Data to AI: Build an Open Lakehouse Anywhere" (guide saved in `bigDatapresentation/bdw-lab-site/`, slides in `BDW Lakehouse HoL - 10_07_2026.pdf`). That lab ran on a pre-built Cloudera Public Cloud tenant: Cloudera AI (JupyterLab + Spark), CDW Trino + Data Explorer, Agent Studio.

They want a **self-paced version their department colleagues can run on their own laptops**, with no Cloudera tools: Jupyter notebooks, Spark writing Iceberg tables, and a SQL query tool reading the same tables. The Agent Studio chat is dropped. The Spark ML model (logistic regression + chart) is **kept** as the final module.

Success: a colleague clones the folder, runs one command, opens JupyterLab and a browser SQL editor, and works through the modules alone. Every checkpoint passes with the same numbers the original lab promised.

**Audience (decided):** newcomers to data engineering, studying alone. Concepts are explained step by step, with more checkpoints, a glossary, and thorough troubleshooting. Expect about 3–4 hours total, in modules of 30–45 minutes that can be done on different days.
**Laptops (decided):** Docker (Desktop/Rancher/Colima/Podman) allowed, open internet to Docker Hub, PyPI and Maven, typically 16 GB RAM, so images are built locally.
**Exercises (decided):** mostly guided cells, plus 1–2 short "Your turn" tasks per module, with answers in `solutions/`.
**Language (decided):** English.

## Goals / non-goals / anti-goals

**Goals**
- Recreate the lab's storyline locally: governed Iceberg products table → raw JSON events → Spark clean/enrich → Iceberg table → Trino analytics → MERGE corrections + late arrivals → schema evolution → snapshots/time travel → Spark ML on the same table.
- Keep the core lesson visible: storage, catalog and compute are separate, and two engines (Spark, Trino) read one table without copying data.
- Fully self-paced: explanations live in the notebooks, checkpoints are `assert`s with expected numbers, and the README covers setup and troubleshooting.
- Runs on Mac (Apple Silicon + Intel) and Windows (Docker Desktop/WSL2) and Linux.

**Non-goals**
- No Cloudera products, branding, logos, or Agent Studio / LLM chat.
- No multi-user isolation (`user0xx` namespaces, workload passwords): each person has their own stack.
- No real security or governance enforcement (the "read-only shared table" is a convention described in the text, not enforced).

**Anti-goals** (failure even if it technically works)
- Setup that needs per-laptop tinkering (Java versions, PATH), because nobody is there to help.
- Checkpoint numbers that drift between runs or machines.
- A lab that silently depends on internet access after the first `docker compose pull/build`.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | **Full Docker Compose stack**: Jupyter+PySpark, Iceberg REST catalog, S3-compatible storage, Trino, CloudBeaver | Closest to the workshop (separate storage/catalog/engines, real SQL UI). Needs Docker and ~6 GB of RAM for Docker | **Chosen** |
| B | Single Jupyter container, DuckDB in-notebook as second engine | Lighter, but no Trino, no separate SQL tool, and no catalog concept. Guide SQL would need rewriting | Rejected |
| C | No Docker: local Java+PySpark install | Least infrastructure, but per-laptop setup pain and no Trino | Rejected |

## Architecture (approach A)

```
                    docker compose up
 ┌──────────────┐                       ┌──────────────┐   ┌──────────────┐
 │ jupyter      │                       │ trino        │◄──│ cloudbeaver  │
 │ PySpark 3.5  │                       │ :8080        │   │ :8978 SQL UI │
 │ Iceberg rt   │                       └──────┬───────┘   └──────────────┘
 │ :8888        │                              │
 └──────┬───────┘                              │
        │        ┌──────────────────┐          │
        ├───────►│ iceberg-rest     │◄─────────┤   (table metadata pointers)
        │        │ :8181            │          │
        │        └──────────────────┘          │
        │        ┌──────────────────┐          │
        └───────►│ storage (S3 API) │◄─────────┘   (Parquet + metadata files)
                 │ :9000 / console  │
                 └──────────────────┘
  one-shot: storage-init (create bucket) → seed (create workshop_shared.products)
```

- **Catalog name is `iceberg` in both engines**, so the SQL text is identical: `iceberg.workshop_shared.products`, `iceberg.open_lakehouse.events_enriched`. Spark uses `spark.sql.defaultCatalog=iceberg`, so notebook code can keep the workshop's two-part names.
- **Object storage:** MinIO's Docker images are gone (discontinued Oct 2025). Use **RustFS** (Apache-2.0, S3-compatible, used in Apache Polaris's official Trino guide). Fallback if it misbehaves with Iceberg S3FileIO: SeaweedFS (S3 gateway). Path-style access, region `us-east-1`, static dev credentials in `.env`.
- **Catalog:** `apache/iceberg-rest-fixture`, with its JDBC backend pointed at a **file-based SQLite on a named volume** so tables survive `docker compose stop/start`. If the fixture can't persist cleanly, add a small Postgres container as the JDBC backend.
- **Jupyter image:** a custom `Dockerfile` based on a pinned Jupyter Docker Stacks `pyspark-notebook` tag with **Spark 3.5.x** (matches the workshop's 3.5.4). It bakes in `iceberg-spark-runtime-3.5_2.12` and `iceberg-aws-bundle` jars (pinned Iceberg 1.10.x), `matplotlib`, the `trino` Python client and `pandas`. `spark-defaults.conf` holds the Iceberg/REST/S3 config, so `SparkSession.builder.getOrCreate()` just works with no runtime jar downloads. Spark runs `local[*]` with driver memory around 2–3 GB.
- **Trino:** official `trinodb/trino` pinned image with `etc/catalog/iceberg.properties` (REST catalog + native S3). The S3 property names changed between versions (`fs.native-s3.enabled` ≤480 vs `fs.s3.enabled` ≥481), so match them to the pinned version.
- **CloudBeaver:** `dbeaver/cloudbeaver` pinned, with the initial server config and a **pre-provisioned Trino connection** mounted in. The user opens localhost:8978 and the "Lakehouse (Trino)" connection is already there, with no admin wizard. If pre-provisioning proves fragile, document a one-time 4-field connection setup instead.
- All images must be **multi-arch (amd64 + arm64)**. Verify each pinned tag.

## Repository layout

New standalone folder (to be pushed to the department's Git host or zipped):
`/Users/vasilebordei/Desktop/learning/DataEngineering/open-lakehouse-lab/`

```
open-lakehouse-lab/
├── README.md                 # what you'll learn, prerequisites, start/stop/reset, URLs, troubleshooting
├── docker-compose.yml
├── .env                      # pinned versions + dev credentials (non-secret, local only)
├── .gitattributes            # LF line endings (Windows safety)
├── docker/
│   ├── jupyter/Dockerfile, spark-defaults.conf, requirements.txt
│   ├── trino/catalog/iceberg.properties
│   └── cloudbeaver/ (initial config + data source)
├── data/
│   ├── products/products.json          # 12 products
│   ├── events/events_part_01..03.json  # 1,212 raw events (NDJSON)
│   └── corrections/corrections.json    # 8 corrected + 7 late events
├── scripts/
│   ├── generate_data.py      # deterministic generator (seeded); output is committed
│   └── seed_products.py      # run by `seed` service: creates iceberg.workshop_shared.products
├── notebooks/
│   ├── lab_utils.py          # EVENT_SCHEMA, clean_events, enrich_events, get_initial_snapshot, trino_sql()
│   ├── 00_start_here.ipynb
│   ├── 01_iceberg_with_spark.ipynb
│   ├── 02_sql_with_trino.ipynb
│   ├── 03_changing_data_and_history.ipynb
│   ├── 04_ml_on_the_same_table.ipynb
│   └── 99_reset_my_lab.ipynb
└── solutions/                # executed copies of the notebooks with outputs (reference)
```

## Dataset (synthetic, deterministic, committed)

`scripts/generate_data.py` (fixed seed, stdlib only) produces data that reproduces the original checkpoints exactly:

- **products.json**: 12 rows `p01..p12` with `product_id, product_name, category, product_family` (about 4 categories, 2–3 families).
- **events**: 1,212 NDJSON lines with the workshop schema (`event_id, event_ts` ISO-UTC string, `customer_id, session_id, event_type, product_id, quantity` string, `price` string, `device, channel, region, latency_ms` string, `attributes{referrer, campaign (sometimes null), browser_language, is_bot, is_test}`).
  - 1,200 valid events across **exactly 300 sessions**. Every session has ≥1 browsing event (`page_view|search|add_to_cart`). Some sessions convert (`checkout`, `purchase`). Event dates fall in one week of Oct 2026.
  - 12 invalid events: 4 `is_bot`, 4 `is_test`, 4 negative quantity. All are distinct IDs, so they get filtered.
  - All product_ids resolve against the 12 products (the left join must produce no null categories).
- **corrections.json**: 15 rows. 8 existing **purchase** events re-sent with `quantity+1`, plus 7 new `late_01..late_07` purchase events, each in its own new session with no browsing, timestamps inside the original week.
- Generator self-checks: counts, unique keys, both labels present. The ML split uses Spark's `xxhash64(session_id) % 5`, so **validate in Spark during the build** that train and test both contain both labels. Adjust the seed if not.

Expected checkpoints (asserted in notebooks): 12 products · 1,212 raw · 1,200 clean (4/4/4 rejected) · 15 changes = 8 updates + 7 inserts · 1,207 after MERGE · 7 promo rows / 1,200 null experiment · initial snapshot 1,200 vs current 1,207 · 300 training sessions.

## Modules (notebook content)

Each notebook opens with: what you'll learn, how long it takes, and what must already be done. The first code cell does `from lab_utils import *` and `spark = get_spark()`, then a **prerequisite check**. If an earlier module wasn't completed (e.g. the table doesn't exist yet), it stops with a plain message naming the notebook to run first. It never rebuilds state silently. Narrative markdown explains the *why* before each code cell in newcomer terms, and each section ends with a **Checkpoint** box. Text is original wording adapted from the workshop flow, with no Cloudera references beyond a one-line "inspired by" credit in the README.

**Newcomer support throughout:** short primers where a concept first appears (what a DataFrame is and lazy evaluation; what a table format is; Iceberg's layers: metadata.json → manifest list → manifests → Parquet files; what a catalog does; what Trino is and why a second engine matters). "Look under the hood" steps open the storage console to see the actual `metadata/` and `data/` folders appear after each write, merge and update. There's a README glossary (lakehouse, table format, catalog, snapshot, partition, copy-on-write, MERGE/upsert, schema evolution, time travel).

**"Your turn" exercises (1–2 per module):** a markdown task, an empty code cell, a collapsed hint, and a check cell that gives friendly feedback ("expected 1,200 rows, got …"). Exercises never change the main table in ways that break later asserts (they're read-only queries or work on scratch tables). Answers are in `solutions/`.

- **00 Start here.** What a lakehouse is (adapted from the slides), an architecture diagram, what each service does, URLs. A health-check cell confirms Spark → catalog, Trino is reachable, and the products table is seeded. First SQL step in CloudBeaver: `CREATE SCHEMA iceberg.open_lakehouse` (shows a schema made in Trino is immediately visible to Spark). *Your turn:* list the namespaces from Spark.
- **01 Iceberg with Spark.** Show `spark-defaults.conf` (replaces the Cloudera connection), read the governed products, read raw JSON with the explicit schema, `clean_events` defined inline for teaching (the same code lives in `lab_utils.py` for later modules), left-join enrich, `writeTo(...).using("iceberg")` v2 table partitioned by `event_date` with copy-on-write, inspect properties and snapshots, record the initial snapshot, look at the files in storage. *Your turn:* count rejected rows by reason. Find the busiest `event_date` partition.
- **02 SQL with Trino.** Primarily a guide to switch to CloudBeaver, with copy-paste SQL blocks: products sample/count, event count, region/channel revenue, category query. Optional "run it from here" cells use the `trino_sql()` helper (also used for automated verification). Browse the `"events_enriched$snapshots"` / `$files` / `$partitions` metadata tables. *Your turn:* write the top-3 products by revenue query in Trino.
- **03 Changing data & history.** Read corrections, compare against the initial snapshot (8/7), `MERGE INTO`, verify updates and inserts. `ALTER TABLE ADD COLUMNS`, `UPDATE` late events, snapshot history, time travel via the Spark snapshot reader. Then switch to CloudBeaver to confirm the changes from Trino. Run-once cells (MERGE, ADD COLUMNS) are guarded, so re-running them prints "already applied" instead of failing or duplicating. *Your turn:* Trino `FOR VERSION AS OF` to read the initial snapshot. Optional "go further": `rollback_to_snapshot` on a scratch copy, plus an explanation of `expire_snapshots`.
- **04 ML on the same table.** A gentle intro to what a classifier and AUC are. The workshop's leakage-free session features, `xxhash64` split, StringIndexer/OneHot/Assembler/LogisticRegression pipeline, AUC, the 3-panel matplotlib summary. *Your turn:* add one feature (e.g. distinct products viewed) and compare AUC.
- **99 Reset.** Drop `open_lakehouse` tables (with PURGE) so a colleague can redo modules 01–04. A full wipe is `docker compose down -v` (in the README).

## Calls I made (owner can override)

1. The guide lives **inside the notebooks + README**, not a separate MkDocs site. Self-paced learners stay in Jupyter, and a site would duplicate the content.
2. **Separate notebooks per module** with a shared `lab_utils.py`, so people can stop and resume across days (the workshop used one notebook).
3. **RustFS** for storage (MinIO images discontinued). **iceberg-rest-fixture** for the catalog.
4. Names: catalog `iceberg`, shared namespace `workshop_shared`, personal namespace `open_lakehouse`.
5. A **seed service** pre-creates the products table, so it's "ready before you arrive", like the workshop.
6. Data files are **committed** (with the generator alongside for transparency), so numbers never drift.
7. A small number of **optional "go further" exercises** (Trino time travel, rollback, metadata tables), clearly marked skippable.
8. A **`solutions/`** folder with executed notebooks, including "Your turn" answers, as a reference.
9. **Resuming:** each notebook checks that earlier steps are done and names the notebook to run if not. No automatic catch-up. Run-once steps are guarded so re-running a cell is safe.

## After approval

The first step is invoking `superpowers:writing-plans` to turn this design into a task-by-task implementation plan. It will be saved in the new repo as `docs/superpowers/specs/2026-11-18-local-lakehouse-lab-design.md` (this design) plus the plan, then built in the order below.

## Left to the builder

Exact pinned versions (newest that are multi-arch and mutually compatible), product names/categories in the synthetic data, wording of the narrative, CloudBeaver provisioning mechanics, and the fallback choices above if the primary option fails.

## Implementation steps

1. Scaffold the folder, `.env` (versions + creds), `.gitattributes`, `git init`.
2. Write `scripts/generate_data.py` and generate `data/`, with self-checks.
3. Build the stack: `docker-compose.yml` with storage + storage-init, iceberg-rest (persistent), jupyter (custom image), seed, trino, cloudbeaver. Healthchecks and `depends_on` ordering.
4. Smoke test: Spark creates/reads a table and Trino reads it back (validates catalog + S3 config both ways).
5. `seed_products.py`. Then validate the dataset in Spark (counts, ML split has both labels in both folds).
6. `lab_utils.py` + notebooks 00–04, 99 with narrative, SQL blocks, asserts.
7. CloudBeaver pre-provisioned Trino connection.
8. README for newcomers: what you'll learn, prerequisites (Docker + ≥6 GB RAM for Docker, ~5 GB disk) with install links per OS, start/stop/reset, URLs, suggested module schedule, glossary, troubleshooting (ports busy, out of memory, Apple Silicon, Windows/WSL2, "table not visible", "kernel restarted, now what?").
9. Execute all notebooks to produce `solutions/`.

## Verification

- `docker compose up -d --build` from a clean state (`down -v` first), all services healthy.
- Run notebooks in order headlessly inside the jupyter container (`jupyter nbconvert --to notebook --execute`, 01→04). Every `assert` passes, which proves all checkpoint numbers.
- Trino-side checks via `docker compose exec trino trino --execute ...`: 12 products, 1,200 then 1,207 events, 7 promo rows, `$snapshots` visible.
- Playwright: open localhost:8978, confirm the Trino connection exists, run `SELECT COUNT(*) FROM iceberg.open_lakehouse.events_enriched`, screenshot. Open localhost:8888 and confirm notebooks are listed.
- Persistence: `docker compose stop && start`, then the table and snapshots are still there.
- Reset: run `99_reset_my_lab`, then rerun 01–04, which pass again.
- Architecture: verified natively on this Mac (arm64). Confirm every image manifest lists amd64 via `docker manifest inspect`. Windows/Intel are not run end-to-end here, so flag that in the handoff.
