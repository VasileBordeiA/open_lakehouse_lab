# Local Open Lakehouse Lab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A self-paced, Docker Compose–based lakehouse lab (Jupyter + Spark + Iceberg + Trino + CloudBeaver) that newcomers run on their laptops, reproducing the workshop's storyline and checkpoint numbers with no Cloudera tools.

**Architecture:** Five long-running containers: `storage` (RustFS, S3 API), `iceberg-rest` (Iceberg REST catalog backed by SQLite on a volume), `jupyter` (custom image: Python 3.11 + Java 17 + PySpark 3.5 + Iceberg jars), `trino`, `cloudbeaver`. A one-shot `seed` container uses the jupyter image to create the bucket and the shared products table. Notebooks are authored as jupytext `.py` sources and built into learner versions (exercise answers blanked) and solution versions.

**Tech Stack:** Docker Compose, Apache Spark 3.5.x (PySpark), Apache Iceberg 1.10.x (`iceberg-spark-runtime-3.5_2.12`, `iceberg-aws-bundle`), `apache/iceberg-rest-fixture`, RustFS, Trino, CloudBeaver, JupyterLab, jupytext, nbclient, pytest, Python stdlib `unittest` for the host-side generator.

**Spec:** `docs/superpowers/specs/2026-11-18-local-lakehouse-lab-design.md`

## Global Constraints

- Repo root: `/Users/vasilebordei/Desktop/learning/DataEngineering/open-lakehouse-lab/`.
- Learners only ever need: `docker compose up -d --build`, a browser, and the README. `make` and the dev compose file are maintainer-only.
- Every image tag pinned in `.env`, and every pinned image must publish both `linux/amd64` and `linux/arm64`.
- All host ports bound to `127.0.0.1`, host port numbers overridable from `.env`: Jupyter `8888`, Trino `8080`, CloudBeaver `8978`, storage console `9001`, S3 API `9000`, REST catalog `8181`.
- Catalog name `iceberg` in both engines. Shared table `iceberg.workshop_shared.products`. Learner table `iceberg.open_lakehouse.events_enriched`. Spark `spark.sql.defaultCatalog=iceberg`.
- Bucket `warehouse`, warehouse location `s3://warehouse/`, region `us-east-1`, path-style access, dev credentials `lab-admin` / `lab-password-123` (in `.env`, local only).
- Checkpoint numbers (must hold exactly): 12 products · 1,212 raw events · 1,200 clean (4 bot, 4 test, 4 negative-quantity rejected) · 15 changes = 8 updates + 7 inserts · 1,207 after MERGE · 7 promo rows / 1,200 null `experiment_id` · initial snapshot 1,200 vs current 1,207 · 300 training sessions.
- Event IDs starting with `late` exist only for the 7 late arrivals (the UPDATE uses `LIKE 'late%'`).
- Text is English, newcomer-level, and original wording. No Cloudera branding. One "inspired by" credit line in the README.
- No internet needed at runtime after the first build: jars are baked into the image, never `spark.jars.packages`.
- Jupyter runs without a token (localhost-only binding makes that acceptable) and as a non-root user with UID 1000.

## Review Focus

1. **Learner re-runs cells or a whole notebook** (kernel restart, double-click Run). Expect guarded "already applied" messages, no duplicate rows, counts unchanged. Pinned by `test_notebook_03_rerun_is_safe` in Task 7.
2. **Learner skips ahead on a fresh stack** (opens 03 before 01). Expect a plain message naming the notebook to run first, not a Spark stack trace. Pinned by `test_require_table_names_notebook` (Task 4) and `test_skip_ahead_message` (Task 7).
3. **Laptop reboot / `docker compose stop` then `start`.** Expect tables, snapshots and CloudBeaver connection to still be there. Pinned by the persistence step in Task 3 and the final check in Task 10.
4. **A host port is already taken** (8080/8888 are common). Expect the port to be overridable in `.env` without editing compose. Pinned by `test_ports_overridable` in Task 3.
5. **Trino reads right after a Spark write.** Expect immediate visibility (no stale catalog cache). Pinned by `trino_sql` asserts placed directly after each Spark write in notebooks 01 and 03 (Tasks 6–7).

---

## File Structure

```
open-lakehouse-lab/
├── README.md                         # learner-facing (Task 10)
├── Makefile                          # maintainer targets (Task 3, extended later)
├── docker-compose.yml                # learner stack (Task 3; cloudbeaver in Task 9)
├── docker-compose.dev.yml            # maintainer mounts: tests/, notebooks_src/, scripts/ (Task 3)
├── .env                              # pinned versions, ports, dev creds (Task 1)
├── .gitattributes / .gitignore       # (Task 1)
├── docker/
│   ├── jupyter/Dockerfile            # (Task 3)
│   ├── jupyter/spark-defaults.conf   # (Task 3)
│   ├── jupyter/requirements.txt      # (Task 3)
│   ├── trino/catalog/iceberg.properties   # (Task 3)
│   └── cloudbeaver/                  # conf + data-sources.json (Task 9)
├── scripts/
│   ├── check_images.sh               # manifest arch check (Task 1)
│   ├── generate_data.py              # (Task 2)
│   ├── seed.py                       # bucket + products table (Task 3)
│   └── build_notebooks.py            # jupytext → learner + solutions (Task 5)
├── data/                             # generated, committed (Task 2)
├── notebooks_src/                    # jupytext percent sources (Tasks 6–8)
├── notebooks/                        # built learner notebooks + lab_utils.py (Tasks 4–8)
├── solutions/                        # built + executed solution notebooks (Tasks 5–10)
└── tests/
    ├── test_generate_data.py         # host, stdlib unittest (Task 2)
    ├── test_stack.py                 # in container, pytest (Task 3)
    ├── test_lab_utils.py             # in container (Task 4)
    ├── test_build_notebooks.py       # in container (Task 5)
    └── test_notebooks.py             # executes notebooks via nbclient (Tasks 6–8)
```

Container paths: `/lab/notebooks` (Jupyter root dir, kernel cwd), `/lab/data` (read-only), `/lab/solutions`. Dev overlay adds `/lab/tests`, `/lab/notebooks_src`, `/lab/scripts`. Image sets `PYTHONPATH=/lab/notebooks` and `LAB_DATA_DIR=/lab/data`.

---

### Task 1: Scaffold repo and pin versions

**Files:**
- Create: `.env`, `.gitattributes` (`* text=auto eol=lf`, `*.ipynb text eol=lf`), `.gitignore` (`.ipynb_checkpoints/`, `__pycache__/`, `.DS_Store`, `spark-warehouse/`, `metastore_db/`), `scripts/check_images.sh`

**Interfaces:**
- Produces: `.env` variables used by every later task: `RUSTFS_IMAGE`, `ICEBERG_REST_IMAGE`, `TRINO_IMAGE`, `CLOUDBEAVER_IMAGE`, `PYTHON_BASE_IMAGE`, `SPARK_VERSION`, `ICEBERG_VERSION`, `S3_ACCESS_KEY=lab-admin`, `S3_SECRET_KEY=lab-password-123`, `S3_REGION=us-east-1`, `CB_ADMIN_NAME=labadmin`, `CB_ADMIN_PASSWORD=LabAdmin123`, and ports `JUPYTER_PORT=8888 TRINO_PORT=8080 CLOUDBEAVER_PORT=8978 S3_PORT=9000 S3_CONSOLE_PORT=9001 REST_PORT=8181`.

- [ ] **Step 1:** Start Docker Desktop (`open -a Docker`), then wait until `docker info` succeeds.
- [ ] **Step 2:** Resolve pins. Pick the newest stable tag of each: `rustfs/rustfs`, `apache/iceberg-rest-fixture` (matching the `ICEBERG_VERSION` minor), `trinodb/trino`, `dbeaver/cloudbeaver`, and `python:3.11-slim-bookworm`. Use PySpark latest `3.5.x` from PyPI and Iceberg latest `1.10.x` (it must ship `iceberg-spark-runtime-3.5_2.12`). Write them to `.env`.
- [ ] **Step 3:** Write `scripts/check_images.sh`. It reads the image vars from `.env`, runs `docker manifest inspect` on each, and fails unless both `amd64` and `arm64` appear.
- [ ] **Step 4:** Run `bash scripts/check_images.sh`. Expected: one `OK <image>` line per image, exit 0. If an image fails, pick the newest tag that passes, or the spec's fallback (SeaweedFS for storage).
- [ ] **Step 5:** `git init -b main`, then commit the scaffold together with the existing `docs/` (`chore: scaffold lab repo with pinned versions`).

### Task 2: Deterministic synthetic dataset

**Files:**
- Create: `scripts/generate_data.py`, `tests/test_generate_data.py`, `data/products/products.json`, `data/events/events_part_01.json`..`events_part_03.json`, `data/corrections/corrections.json`

**Interfaces:**
- Produces: `generate(seed: int = 42) -> dict[str, list[dict]]` with keys `products`, `events`, `corrections`. Also `write(data: dict, out_dir: Path) -> None` (NDJSON, one object per line, keys in schema order, events split 404/404/404 across three files), and the CLI `python3 scripts/generate_data.py --out data [--seed 42]`.
- Record shapes: product `{product_id, product_name, category, product_family}`. Event: the workshop's `EVENT_SCHEMA` fields, with `quantity`, `price`, `latency_ms` as strings and `event_ts` like `2026-10-03T14:05:00Z`. `attributes` is `{referrer, campaign|null, browser_language, is_bot, is_test}`.

- [ ] **Step 1: Write failing tests** in `tests/test_generate_data.py` (stdlib `unittest`, imports `generate` via `sys.path` insert of `scripts/`):
  - `test_counts`: 12 products (`p01`..`p12`), 1,212 events, 15 corrections.
  - `test_invalid_rows`: exactly 4 `is_bot`, 4 `is_test`, and 4 with `int(quantity) < 0`, all disjoint. The remaining 1,200 have unique `event_id`, non-null session/ts, quantity > 0, price ≥ 0, latency ≥ 0.
  - `test_sessions`: the 1,200 valid events span exactly 300 `session_id`s. Every one has ≥1 event in `{page_view, search, add_to_cart}`. Both sessions with and without a `purchase` exist.
  - `test_products_resolve`: every event `product_id` is in the product set.
  - `test_corrections`: 8 rows reuse valid **purchase** `event_id`s with `quantity == original + 1` and other fields equal. 7 rows have ids `late_01`..`late_07`, `event_type == "purchase"`, each with a distinct session not among the 300, timestamps between 2026-10-01 and 2026-10-07. No other id starts with `late`.
  - `test_unique_answers`: among valid events, the busiest `event_date` is unique (no tie), and the top 3 `product_id`s by purchase revenue are unique (no ties at positions 3/4). The Your-turn checks rely on this.
  - `test_deterministic`: `generate(42) == generate(42)`.
  - `test_written_files_match`: `write` to a temp dir, re-read, and equal to `generate(42)`. The committed `data/` equals a fresh write.
- [ ] **Step 2:** Run `python3 -m unittest discover -s tests -p 'test_generate_data.py' -v`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `generate`/`write` with `random.Random(seed)`. Make purchase probability rise with the session's `add_to_cart` count, so the Task 8 model has signal. Use about 4 categories and 2–3 families, plus a per-product list price.
- [ ] **Step 4:** Run `python3 scripts/generate_data.py --out data`, then the tests. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: deterministic synthetic dataset matching workshop checkpoints`.

### Task 3: Docker stack (storage, catalog, jupyter, seed, trino)

**Files:**
- Create: `docker-compose.yml`, `docker-compose.dev.yml`, `Makefile`, `docker/jupyter/{Dockerfile,spark-defaults.conf,requirements.txt}`, `docker/trino/catalog/iceberg.properties`, `scripts/seed.py`, `tests/test_stack.py`

**Interfaces:**
- Consumes: `.env` (Task 1), `data/products/products.json` (Task 2).
- Produces: services `storage`, `iceberg-rest`, `jupyter`, `seed`, `trino`. The bucket `warehouse`. The table `iceberg.workshop_shared.products` (12 rows). Make targets `up`, `down`, `reset` (= `down -v`), `test-stack`, `test` (all in-container pytest via dev overlay), `shell`.
- Dockerfile: `FROM ${PYTHON_BASE_IMAGE}`, apt `openjdk-17-jre-headless`, `pip install pyspark==${SPARK_VERSION}` + requirements (`jupyterlab`, `pandas`, `matplotlib`, `trino`, `boto3`, `jupytext`, `nbclient`, `nbformat`, `ipykernel`, `pytest`). It `curl`s `iceberg-spark-runtime-3.5_2.12-${ICEBERG_VERSION}.jar` and `iceberg-aws-bundle-${ICEBERG_VERSION}.jar` from Maven Central into `$SPARK_HOME/jars`, then copies `spark-defaults.conf` to `$SPARK_HOME/conf/`. User `lab` with UID 1000. CMD `jupyter lab --ip=0.0.0.0 --no-browser --ServerApp.root_dir=/lab/notebooks --IdentityProvider.token=`.
- `spark-defaults.conf`: Iceberg extensions, `spark.sql.catalog.iceberg=org.apache.iceberg.spark.SparkCatalog`, `type=rest`, `uri=http://iceberg-rest:8181`, `warehouse=s3://warehouse/`, `io-impl=org.apache.iceberg.aws.s3.S3FileIO`, `s3.endpoint=http://storage:9000`, `s3.path-style-access=true`, `spark.sql.defaultCatalog=iceberg`, `spark.sql.session.timeZone=UTC`, `spark.driver.memory=2g`, `spark.ui.showConsoleProgress=false`. Credentials come from env `AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY/AWS_REGION`.
- `iceberg-rest`: env `CATALOG_URI=jdbc:sqlite:file:/catalog/iceberg.db`, `CATALOG_JDBC_USER`, `CATALOG_JDBC_PASSWORD`, `CATALOG_WAREHOUSE=s3://warehouse/`, `CATALOG_IO__IMPL=org.apache.iceberg.aws.s3.S3FileIO`, `CATALOG_S3_ENDPOINT=http://storage:9000`, `CATALOG_S3_PATH__STYLE__ACCESS=true`, AWS env. Volume `catalog-data:/catalog`. If SQLite won't persist (permissions or driver), add a `postgres` service as the JDBC backend.
- `trino/catalog/iceberg.properties`: `connector.name=iceberg`, `iceberg.catalog.type=rest`, `iceberg.rest-catalog.uri=http://iceberg-rest:8181`, `iceberg.rest-catalog.warehouse=s3://warehouse/`, native S3 enabled (property name per pinned version), `s3.endpoint=http://storage:9000`, `s3.path-style-access=true`, `s3.region`, `s3.aws-access-key`, `s3.aws-secret-key`.
- `seed.py` (replaces the spec's separate `storage-init` container, so no extra image is needed): `ensure_bucket(name="warehouse") -> None` (boto3, idempotent), then `seed_products(spark) -> int`. It creates namespace `workshop_shared` and table `products` if missing, inserts from `products.json` only when empty, and returns the row count. The `seed` service has `restart: "no"`, and `jupyter` and `trino` depend on it with `service_completed_successfully`.
- Healthchecks: storage (S3 port), iceberg-rest (`/v1/config`), trino (`/v1/info` `starting:false`), jupyter (`/api`). `mem_limit`: jupyter 4g, trino 2g.

- [ ] **Step 1: Write failing tests** `tests/test_stack.py` (pytest, runs in the jupyter container):
  - `test_bucket_exists`: boto3 `head_bucket("warehouse")` succeeds.
  - `test_products_seeded_spark`: `spark.table("workshop_shared.products").count() == 12`.
  - `test_products_visible_in_trino`: `trino.dbapi` `SELECT count(*) FROM iceberg.workshop_shared.products` returns 12.
  - `test_spark_write_trino_read`: Spark creates `iceberg.lab_test.t` (3 rows) and Trino counts 3, then Trino inserts 1 row and Spark counts 4 (`REFRESH TABLE` first). Teardown drops the table with PURGE and the namespace.
  - `test_ports_overridable`: a host-side Makefile target `check-ports` (not pytest). It runs `TRINO_PORT=18080 docker compose config | grep -q '127.0.0.1:18080'` and exits non-zero if the mapping is missing. `make test-stack` calls it first.
- [ ] **Step 2:** Run `make up && make test-stack`. Expected: FAIL (services or files missing).
- [ ] **Step 3:** Implement the compose files, Dockerfile, configs, `seed.py` and the Makefile per the Interfaces above.
- [ ] **Step 4:** Run `make up && make test-stack`. Expected: all PASS.
- [ ] **Step 5: Persistence check:** `docker compose stop && docker compose start`, wait for healthy, then `make test-stack`. Expected: PASS, and products is still 12 with no re-insert (seed is idempotent).
- [ ] **Step 6:** Commit `feat: local lakehouse stack with REST catalog, S3 storage, Spark and Trino`.

### Task 4: `lab_utils.py` and dataset validation in Spark

**Files:**
- Create: `notebooks/lab_utils.py`, `tests/test_lab_utils.py`

**Interfaces:**
- Consumes: the stack (Task 3) and `data/` (Task 2).
- Produces (all importable via `from lab_utils import *`; define `__all__`):
  - Constants `SHARED_TABLE = "workshop_shared.products"`, `LAB_DB = "open_lakehouse"`, `EVENT_TABLE = "open_lakehouse.events_enriched"`, `DATA_DIR: Path` (from `LAB_DATA_DIR`), `EVENTS_GLOB`, `CORRECTIONS_GLOB`, `EVENT_SCHEMA` (the workshop's DDL string verbatim).
  - `get_spark() -> SparkSession`
  - `clean_events(frame: DataFrame) -> DataFrame`: the workshop's logic verbatim (to_timestamp → `timestamp_ntz`, casts, validity filter, `event_date`, purchase-only `gross_revenue` as `decimal(12,2)`, flatten `attributes`).
  - `enrich_events(frame: DataFrame, products: DataFrame) -> DataFrame`: `clean_events(frame).join(products, "product_id", "left")`.
  - `table_exists(spark, name: str) -> bool`, `column_exists(spark, table: str, column: str) -> bool`
  - `class LabPrerequisiteError(Exception)` and `require_table(spark, name: str, notebook: str) -> None`. The message must contain the `notebook` filename and plain words ("This step needs the table … Open and run `01_iceberg_with_spark.ipynb` first.").
  - `get_initial_snapshot(spark, table: str) -> int` (earliest `committed_at`, then `snapshot_id`).
  - `trino_sql(sql: str) -> pandas.DataFrame`: host `TRINO_HOST` (default `trino`), port 8080, user `lab`, catalog `iceberg`. Returns an empty DataFrame for statements without rows.
  - `check(label: str, actual, expected) -> bool`: prints `✅ {label}: {actual}` or `❌ Not yet — {label}: expected {expected}, got {actual}`, never raises. Prints `❌ Not yet — {label}: no answer yet` when `actual is None`.

- [ ] **Step 1: Write failing tests** `tests/test_lab_utils.py`:
  - `test_clean_counts`: raw read with `EVENT_SCHEMA` = 1,212, `clean_events` = 1,200 with distinct ids 1,200.
  - `test_enrich_no_missing_category`: `enrich_events(raw, products)` has 1,200 rows and 0 null `category`.
  - `test_corrections_split`: enriched corrections = 15. Against the clean ids, 8 matched and 7 anti-joined.
  - `test_ml_split_has_both_labels`: build the workshop's `training_data` from the enriched 1,200 events. Count 300, and `pmod(xxhash64(session_id), 5)` gives both labels in fold 0 and in folds 1–4. If this fails, change the seed in Task 2 and regenerate.
  - `test_require_table_names_notebook`: `require_table(spark, "open_lakehouse.does_not_exist", "01_iceberg_with_spark.ipynb")` raises `LabPrerequisiteError`, and `"01_iceberg_with_spark.ipynb" in str(err)`.
  - `test_check_never_raises`: `check("x", None, 3)` returns False, `check("x", 3, 3)` returns True, and neither raises.
  - `test_trino_sql_roundtrip`: `trino_sql("SELECT 1 AS one")["one"][0] == 1`.
- [ ] **Step 2:** Run `make test`. Expected: the new tests FAIL (import error).
- [ ] **Step 3:** Implement `notebooks/lab_utils.py` per the Interfaces.
- [ ] **Step 4:** Run `make test`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat: lab_utils helpers with Spark-validated dataset`.

### Task 5: Notebook build pipeline

**Files:**
- Create: `scripts/build_notebooks.py`, `tests/test_build_notebooks.py`. Add the `notebooks` target to the `Makefile`.

**Interfaces:**
- Produces: `build(src_dir: Path, learner_dir: Path, solutions_dir: Path) -> list[Path]`. For each `notebooks_src/NN_name.py` (jupytext percent format), it writes `learner_dir/NN_name.ipynb` and `solutions_dir/NN_name.ipynb`, outputs cleared, kernelspec `python3`. In the learner version, every code cell tagged `solution` (`# %% tags=["solution"]`) gets its source replaced by `# ✍️ Your code here\n`, keeping the tag. Solutions are unchanged. Returns the written learner paths. CLI: `python scripts/build_notebooks.py` (defaults `/lab/notebooks_src`, `/lab/notebooks`, `/lab/solutions`). `make notebooks` runs it in the container.

- [ ] **Step 1: Write failing tests** `tests/test_build_notebooks.py` using a tmp src containing one markdown cell, one normal code cell, and one `solution` cell:
  - `test_learner_blanks_solution_cells`: the learner solution cell source equals `# ✍️ Your code here\n`. The normal cell is unchanged.
  - `test_solutions_keep_answers`: the solution cell keeps its original source.
  - `test_outputs_cleared_and_kernel`: no outputs, `metadata.kernelspec.name == "python3"`.
- [ ] **Step 2:** Run `make test`. Expected: FAIL.
- [ ] **Step 3:** Implement with `jupytext.read` / `nbformat.write`.
- [ ] **Step 4:** Run `make test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: build learner and solution notebooks from jupytext sources`.

### Task 6: Notebooks 00 and 01

**Files:**
- Create: `notebooks_src/00_start_here.py`, `notebooks_src/01_iceberg_with_spark.py`, `tests/test_notebooks.py`. Built outputs go to `notebooks/` and `solutions/`.

**Interfaces:**
- Consumes: `lab_utils` (Task 4), `build` (Task 5).
- Produces for later notebooks: table `iceberg.open_lakehouse.events_enriched` (Iceberg v2, parquet, `write.merge.mode`/`write.update.mode` = `copy-on-write`, partitioned by `event_date`, 1,200 rows). Namespace `open_lakehouse` created in 00.
- `tests/test_notebooks.py` helpers: `run_notebook(path: Path, timeout=600) -> nbformat.NotebookNode` (nbclient, cwd `/lab/notebooks`), `reset_lab()` (drops `open_lakehouse` tables with PURGE and the namespace via Spark), and `outputs_text(nb) -> str`.

Content requirements (newcomer level, per the spec's "Modules" section). Every notebook has a header (what you'll learn, ~time, prerequisites), a first cell `from lab_utils import *; spark = get_spark()`, a primer markdown before each new concept, a Checkpoint box per section, and a "Look under the hood" pointer to the storage console (`http://localhost:9001`, bucket `warehouse`).
- **00:** lakehouse primer, architecture diagram (ASCII), service table with URLs, health-check cell (Spark lists namespaces, `trino_sql("SELECT 1")`, products = 12). A CloudBeaver instruction to run `CREATE SCHEMA IF NOT EXISTS iceberg.open_lakehouse`, plus an equivalent `trino_sql(...)` cell labelled "or run it from here". *Your turn:* `namespaces = [...]` from Spark, checked with `check("namespaces", sorted(namespaces), ["open_lakehouse","workshop_shared"])` (filter out `lab_test`, if present).
- **01:** prints `spark-defaults.conf` iceberg lines, then products (assert 12), raw (assert 1,212), with an inline `clean_events` definition for teaching (note: identical copy in `lab_utils`). Assert clean 1,200 and enrich 0 nulls. Guarded create (`if table_exists(...)`: print "already created — skipping"), then properties, snapshots and `initial_snapshot`. `trino_sql` count = 1,200 right after the write. *Your turn 1:* `rejected = ...` → `check(..., 12)`. *Your turn 2:* `busiest_date = ...` → checked against the date computed in the check cell from the table.

- [ ] **Step 1: Write failing tests** in `tests/test_notebooks.py`:
  - `test_learner_00_01_execute`: `reset_lab()`, then run learner `00` and `01` with no errors, and the table count is 1,200.
  - `test_solutions_00_01_all_correct`: `reset_lab()`, run solutions `00` and `01`, `"❌" not in outputs_text(nb)` for each.
- [ ] **Step 2:** Run `make test`. Expected: FAIL (notebooks missing).
- [ ] **Step 3:** Write both jupytext sources, then `make notebooks`.
- [ ] **Step 4:** Run `make test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: notebooks 00 start-here and 01 Iceberg with Spark`.

### Task 7: Notebooks 02 and 03

**Files:**
- Create: `notebooks_src/02_sql_with_trino.py`, `notebooks_src/03_changing_data_and_history.py`. Modify: `tests/test_notebooks.py`.

**Interfaces:**
- Consumes: the table from Task 6, `require_table`, `get_initial_snapshot`, `trino_sql`, `check`.
- Produces: final table state for 04: 1,207 rows, columns `promo_code`, `experiment_id`, 7 promo rows.

Content requirements:
- **02:** `require_table(spark, EVENT_TABLE, "01_iceberg_with_spark.ipynb")`. A CloudBeaver how-to (open localhost:8978, pick "Lakehouse (Trino)", run a highlighted statement with Ctrl/Cmd+Enter). Then the workshop's four Trino queries without `${username}`, against `iceberg.open_lakehouse.events_enriched`, each as a SQL block plus a "run it from here" `trino_sql` cell. Then the `$snapshots`, `$files`, `$partitions` metadata tables. *Your turn:* `top3 = trino_sql(...)` for the top 3 products by `gross_revenue`, checked against the Spark-computed list of `product_id`s.
- **03:** same prerequisite check. Read corrections (assert 15), compare against `get_initial_snapshot` (assert 8/7). **Guarded MERGE**: skip with "already applied" if `late_01` exists. Verify 1,207 and 8 changed quantities. **Guarded `ADD COLUMNS`**: skip if `column_exists(..., "promo_code")`. Run the `UPDATE … LIKE 'late%'` (idempotent). Assert 7 promo rows and 1,200 null experiment. Show snapshot history, then the Spark snapshot-reader comparison (1,200 vs 1,207). Run `trino_sql` checks right after the MERGE and after the UPDATE. *Your turn:* `initial_count = trino_sql(f"… FOR VERSION AS OF {initial_snapshot}")` → `check(..., 1200)`. Optional "go further" markdown + cells: `rollback_to_snapshot` on a scratch `CREATE TABLE … AS SELECT` copy (`open_lakehouse.events_scratch`, dropped at the end), plus a paragraph on `expire_snapshots`.

- [ ] **Step 1: Write failing tests:**
  - `test_learner_02_03_execute`: `reset_lab()`, run learner 00–03 in order with no errors. Then the table is 1,207 rows, with 7 non-null `promo_code`.
  - `test_solutions_02_03_all_correct`: `reset_lab()`, run solutions 00–03, no `❌` in 02/03 outputs.
  - `test_notebook_03_rerun_is_safe`: after the above, run learner 03 again with no errors. The count is still 1,207, and `"already applied"` is in the outputs.
  - `test_skip_ahead_message`: `reset_lab()` then run learner 00 only, then run 03. It raises `CellExecutionError` whose text contains `01_iceberg_with_spark.ipynb`.
- [ ] **Step 2:** Run `make test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Write both sources, then `make notebooks`.
- [ ] **Step 4:** Run `make test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: notebooks 02 Trino SQL and 03 changing data and history`.

### Task 8: Notebooks 04 and 99

**Files:**
- Create: `notebooks_src/04_ml_on_the_same_table.py`, `notebooks_src/99_reset_my_lab.py`. Modify: `tests/test_notebooks.py`.

**Interfaces:**
- Consumes: the 1,207-row table from Task 7.

Content requirements:
- **04:** prerequisite: `require_table` plus a check that `late_01` exists, else name `03_changing_data_and_history.ipynb`. A gentle primer on classification, train/test split and AUC. Then the workshop's leakage-free features (browsing events only; assert training sessions = 300), `xxhash64` fold split with both-label asserts, the StringIndexer/OneHotEncoder/VectorAssembler/LogisticRegression(maxIter=20, regParam=0.1) pipeline, AUC print, and the 3-panel matplotlib figure (title without a username, e.g. "Raw data to ML | 1,207 events | AUC …"). *Your turn:* add `distinct_products` (countDistinct of `product_id` over browsing events) to the features, retrain, and set `auc_with_new_feature`. The check verifies it's a float in (0, 1) and prints the comparison (open-ended, no fixed expected value).
- **99:** explains what reset does. One guarded cell drops `open_lakehouse.events_enriched` and `events_scratch` (if present) with PURGE and the namespace, and leaves `workshop_shared` untouched. It prints what was dropped. A markdown note gives `docker compose down -v` for a full wipe.

- [ ] **Step 1: Write failing tests:**
  - `test_full_learner_path`: `reset_lab()`, run learner 00–04 with no errors.
  - `test_solutions_04_auc_signal`: run solution 04 after 00–03, no `❌`, and the printed AUC (parse `ROC AUC: x.xxx`) is > 0.6. If not, strengthen the add_to_cart→purchase relation in Task 2 and regenerate.
  - `test_reset_then_redo`: run 99, then `table_exists(EVENT_TABLE)` is False and products is still 12. Run learner 00–01 again with no errors.
- [ ] **Step 2:** Run `make test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Write both sources, then `make notebooks`.
- [ ] **Step 4:** Run `make test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: notebook 04 ML on the same table and 99 reset`.

### Task 9: CloudBeaver with a pre-provisioned Trino connection

**Files:**
- Create: `docker/cloudbeaver/` (server config enabling anonymous access, plus `data-sources.json` with connection name `Lakehouse (Trino)`: Trino driver, host `trino`, port 8080, user `lab`, no password, default catalog `iceberg`). Modify: `docker-compose.yml` (service `cloudbeaver`, image `${CLOUDBEAVER_IMAGE}`, env `CB_SERVER_NAME=Open Lakehouse Lab`, `CB_SERVER_URL=http://localhost:${CLOUDBEAVER_PORT}`, `CB_ADMIN_NAME`, `CB_ADMIN_PASSWORD`, volume `cloudbeaver-workspace`, depends_on trino healthy).

**Interfaces:**
- Produces: localhost:8978 opens straight into the SQL UI with no setup wizard and no login, and the connection is listed. If anonymous/pre-provisioning proves fragile after reasonable effort, fall back to documented manual connection steps (Task 10 README) and record that in the commit message.

- [ ] **Step 1: Define the check** (Playwright MCP, manual-scripted). Navigate to `http://localhost:8978` and expect no setup wizard. Expect `Lakehouse (Trino)` in the navigator. Open a SQL editor on it, run `SELECT count(*) FROM iceberg.open_lakehouse.events_enriched`, expect `1207` (after Task 8 state), and take a screenshot.
- [ ] **Step 2:** Run the check before the change. Expected: FAIL (service absent).
- [ ] **Step 3:** Add the service and config. The workspace volume must keep user-created scripts across restarts, while the provisioned connection still appears on a fresh volume.
- [ ] **Step 4:** Run `docker compose up -d`, then the check. Expected: PASS. Then `docker compose stop && start` and re-check: the connection is still present.
- [ ] **Step 5:** Re-run `bash scripts/check_images.sh`, which now includes cloudbeaver. Expected: OK.
- [ ] **Step 6:** Commit `feat: CloudBeaver SQL editor with pre-provisioned Trino connection`.

### Task 10: README, solutions, and end-to-end verification

**Files:**
- Create: `README.md`. Regenerate: `solutions/*.ipynb` (executed). Modify: `Makefile` (target `solutions`).

**Interfaces:**
- `make solutions`: run 99, then execute `solutions/00`–`04` in place (nbclient), leaving outputs saved.

README sections (newcomer voice): what this lab is and what you'll learn; the "inspired by the Big Data Week Bucharest 2026 lakehouse hands-on lab" credit; prerequisites (Docker Desktop / Rancher Desktop / Colima / Podman links per OS, ≥6 GB RAM allotted to Docker, ~5 GB disk, first build needs internet); start (`docker compose up -d --build`, first build ~5–10 min); URLs table; a suggested schedule (modules with ~times); how to stop/resume/reset (`docker compose stop`, `start`, notebook 99, `docker compose down -v`); a "How the pieces fit" diagram; glossary (lakehouse, table format, catalog, snapshot, partition, copy-on-write, MERGE/upsert, schema evolution, time travel); troubleshooting (port in use → edit `.env`; out of memory → Docker settings; Apple Silicon/Windows WSL2 notes; "table not visible in CloudBeaver" → refresh navigator; "kernel restarted" → rerun from the top, cells are guarded; CloudBeaver fallback manual connection if Task 9 fell back); a maintainer section (`make test`, `make notebooks`, `make solutions`, regenerating data).

- [ ] **Step 1:** Write `README.md`.
- [ ] **Step 2: Clean-slate run:** `docker compose down -v && docker compose up -d --build`. Expected: all services healthy and `seed` exited 0.
- [ ] **Step 3:** Run `make test` (whole suite). Expected: all PASS.
- [ ] **Step 4:** Run `make solutions`. Expected: no errors, and `grep -c "❌" solutions/*.ipynb` gives 0 for every file.
- [ ] **Step 5:** Trino-side spot check: `docker compose exec trino trino --execute "SELECT count(*), count_if(promo_code IS NOT NULL) FROM iceberg.open_lakehouse.events_enriched"`. Expected `"1207","7"`.
- [ ] **Step 6:** Repeat the Task 9 Playwright check and screenshot JupyterLab at localhost:8888 showing the notebook list.
- [ ] **Step 7: Persistence:** `docker compose stop && docker compose start`, then repeat Step 5. Expected: same result.
- [ ] **Step 8:** Commit `docs: learner README and executed solutions`.
- [ ] **Step 9:** Hand off. Report what was verified (arm64 natively) and what was not (amd64/Windows end-to-end, only the manifest check).
