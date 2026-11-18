# %% [markdown]
# # 03 · Changing data and history
#
# Data rarely stays put. Orders get corrected, and some events reach you days after they happened. In this notebook you change your table in place: you apply corrections and late events in one step, add new columns, and update rows. Then you use Iceberg's snapshots to see every change, and to read the table exactly as it was before you started.
#
# **What you'll learn**
# - How to apply corrections and late arrivals in one step with `MERGE INTO`
# - How to add columns to a table without rewriting its data
# - How `UPDATE` changes rows, and what copy-on-write does in storage
# - How to list a table's snapshots and read an older one, from Spark and from Trino
# - (Optional) How to roll a table back to an earlier snapshot
#
# **Time:** ~45 minutes
#
# **Before you start:** run `01_iceberg_with_spark.ipynb`, which creates your table. Notebook `02_sql_with_trino.ipynb` is recommended too, because this notebook uses CloudBeaver the same way.

# %% [markdown]
# Run the setup cell. It loads the helpers, starts Spark and checks that notebook 01 has been done. It also looks up `initial_snapshot`: the id of your table's first snapshot, from the end of notebook 01. You'll compare against it all through this notebook.

# %%
from lab_utils import *

spark = get_spark()
require_table(spark, EVENT_TABLE, "01_iceberg_with_spark.ipynb")

initial_snapshot = get_initial_snapshot(spark, EVENT_TABLE)
print(f"Ready — Spark {spark.version} is running and {EVENT_TABLE} exists.")
print("Initial snapshot:", initial_snapshot)

# %% [markdown]
# ## 1. Read the corrections
#
# A new file has arrived: `data/corrections/corrections.json` (its path is in `CORRECTIONS_GLOB`). It holds two kinds of change, which every real pipeline has to handle:
#
# - **Corrections**: events that are already in your table, but with a wrong value. Here, eight purchases were recorded with one item too few.
# - **Late arrivals**: events that happened during the original week but reached you only now, for example from a phone that was offline. Their ids start with `late`.
#
# The file has the same raw format as the events in notebook 01, so the same steps apply: read it with `EVENT_SCHEMA`, then clean and enrich it with `enrich_events`. The result has exactly the same columns as your table.

# %%
corrections_raw = spark.read.schema(EVENT_SCHEMA).json(CORRECTIONS_GLOB)
changes = enrich_events(corrections_raw, spark.table(SHARED_TABLE))
changes.select("event_id", "event_ts", "event_type", "quantity", "gross_revenue").orderBy("event_id").show(15, truncate=False)

# %% [markdown]
# Check the changes before you use them. Each `event_id` must appear only once, because in the next sections each change is matched to a table row by its `event_id`. If a duplicated id is already in the table, Spark can't tell which change should win and stops with a `MERGE_CARDINALITY_VIOLATION` error. If it's a new id, both rows are inserted and the table silently gains a duplicate, which is why you check first.

# %%
n_changes = changes.count()
n_change_ids = changes.select("event_id").distinct().count()
n_missing = changes.filter(F.col("category").isNull()).count()
assert n_changes == 15, f"Expected 15 changes, got {n_changes}"
assert n_change_ids == 15, f"Expected 15 different event ids, got {n_change_ids}"
assert n_missing == 0, f"Expected every change to find its product, but {n_missing} have no category"
print(f"{n_changes} changes, {n_change_ids} different event ids, {n_missing} without a product category.")

# %% [markdown]
# > ✅ **Checkpoint** — **15** clean changes, each with its own `event_id`, and every one found its product.

# %% [markdown]
# ## 2. Which changes are new?
#
# Before changing the table, work out what the change will do: which of the 15 events already exist (and will be corrected), and which are new (and will be added)?
#
# Compare against the **initial snapshot**, the table exactly as notebook 01 created it, rather than the table as it is now. That way the answer stays the same even after you've applied the changes, so this notebook can be run again safely. Reading an older snapshot is called *time travel*, and section 7 explains it properly. For now, all you need is the line that does it: `spark.read.format("iceberg").option("snapshot-id", ...)` reads the table as it was in that snapshot.
#
# Two joins sort the changes. An *inner* join keeps the changes whose `event_id` is in the initial table. A *left anti* join (you met it in notebook 01) keeps the changes whose `event_id` is **not** there.

# %%
baseline = spark.read.format("iceberg").option("snapshot-id", str(initial_snapshot)).load(EVENT_TABLE)

matched = changes.join(baseline.select("event_id"), "event_id", "inner")
new_events = changes.join(baseline.select("event_id"), "event_id", "left_anti")
n_matched, n_new = matched.count(), new_events.count()
print("Updates:", n_matched, " Inserts:", n_new)
assert n_matched == 8, f"Expected 8 changes to match existing events, got {n_matched}"
assert n_new == 7, f"Expected 7 new events, got {n_new}"

# %% [markdown]
# The seven new events are the late arrivals. Their `event_date` falls inside the original week, even though they arrived only now:

# %%
new_events.select("event_id", "event_ts", "event_date", "gross_revenue").orderBy("event_id").show(truncate=False)

# %% [markdown]
# > ✅ **Checkpoint** — Of the 15 changes, **8** match events already in the table (corrections) and **7** are new (late arrivals).

# %% [markdown]
# ## 3. Upsert with MERGE INTO
#
# `MERGE INTO` compares a *source* (your changes) with a *target* (your table), matching rows on a key, and decides what to do row by row: when a source row matches a target row, update it; when it matches nothing, insert it. Doing both in one statement is called an **upsert** (update + insert). It's a single commit, so it creates a single snapshot: anyone reading the table sees either none of the 15 changes or all of them.
#
# SQL can't see Python variables, so first give the `changes` DataFrame a name that SQL can use. `createOrReplaceTempView("event_changes")` creates a **temporary view**: a name for the DataFrame's plan, valid only in this Spark session. Nothing is stored.
#
# The statement reads like a sentence:
#
# - `ON target.event_id = source.event_id`: the key that decides whether two rows are the same event.
# - `WHEN MATCHED THEN UPDATE SET *`: an existing event takes every column from the source row.
# - `WHEN NOT MATCHED THEN INSERT *`: a new event is added with all of its columns.
#
# A MERGE like this should run only once. Running it again would replace the same rows with the same values, and still commit another snapshot. And once section 4 has added two columns, `UPDATE SET *` fails, because the source has no values for them. So the cell checks first: if `late_01`, one of the late arrivals, is already in the table, the MERGE has been applied and is skipped.

# %%
changes.createOrReplaceTempView("event_changes")

already_merged = spark.table(EVENT_TABLE).filter(F.col("event_id") == "late_01").count() > 0
if already_merged:
    print("MERGE already applied — skipping (late_01 is already in the table).")
else:
    spark.sql(f"""
        MERGE INTO {EVENT_TABLE} AS target
        USING event_changes AS source
        ON target.event_id = source.event_id
        WHEN MATCHED THEN UPDATE SET *
        WHEN NOT MATCHED THEN INSERT *
    """)
    print("MERGE done: 8 events corrected and 7 late events added, in one commit.")

# %% [markdown]
# Switch engines straight away. In CloudBeaver (**http://localhost:8978**, connection **Lakehouse (Trino)**, as in notebook 02), run:
#
# ```sql
# SELECT COUNT(*) AS events
# FROM iceberg.open_lakehouse.events_enriched;
# ```
#
# It now returns **1,207**: Trino sees Spark's commit at once.

# %% [markdown]
# **Or run it from here:**

# %%
trino_events = int(trino_sql("SELECT COUNT(*) AS events FROM iceberg.open_lakehouse.events_enriched")["events"][0])
assert trino_events == 1207, f"Expected Trino to count 1,207 events after the MERGE, got {trino_events:,}"
print(f"Trino counts {trino_events:,} events.")

# %% [markdown]
# Now check both outcomes in Spark, not just the total. A row count can be right for the wrong reason: for example, if a correction had been added as a new row instead of replacing the old one, while one late event went missing.
#
# The second part joins the table as it is now (`now`) with the initial snapshot (`old`) on `event_id`, and keeps the events whose quantity changed. `.alias(...)` gives each side a short name, so `now.quantity` and `old.quantity` can be told apart.

# %%
current = spark.table(EVENT_TABLE)
n_current = current.count()
n_current_ids = current.select("event_id").distinct().count()
n_late_found = current.join(new_events.select("event_id"), "event_id").count()
assert n_current == 1207, f"Expected 1,207 rows, got {n_current:,}"
assert n_current_ids == 1207, f"Expected 1,207 different event ids, got {n_current_ids:,}"
assert n_late_found == 7, f"Expected all 7 late events in the table, found {n_late_found}"

updated = (
    current.alias("now")
    .join(baseline.alias("old"), "event_id")
    .filter(F.col("now.quantity") != F.col("old.quantity"))
)
n_updated = updated.count()
n_one_more = updated.filter(F.col("now.quantity") == F.col("old.quantity") + 1).count()
n_more_revenue = updated.filter(F.col("now.gross_revenue") > F.col("old.gross_revenue")).count()
assert n_updated == 8, f"Expected 8 events with a corrected quantity, got {n_updated}"
assert n_one_more == 8, f"Expected all 8 corrected purchases to have one more item, got {n_one_more}"
assert n_more_revenue == 8, f"Expected all 8 corrected purchases to earn more revenue, got {n_more_revenue}"

updated.select(
    "event_id",
    F.col("old.quantity").alias("quantity_before"),
    F.col("now.quantity").alias("quantity_after"),
    F.col("old.gross_revenue").alias("revenue_before"),
    F.col("now.gross_revenue").alias("revenue_after"),
).orderBy("event_id").show(truncate=False)

# %% [markdown]
# > ✅ **Checkpoint** — The table has **1,207** rows, each `event_id` once. The **7** late events were added, and the **8** corrected purchases now have one more item and more revenue. The corrections replaced rows, so they didn't add any.
#
# > 🔍 **Look under the hood** — Open the storage console at **http://localhost:9001/rustfs/console/** (account `lab-admin`, key `lab-password-123`), go to `warehouse` → `open_lakehouse/` → `events_enriched/`, and click **Refresh**.
# >
# > - `metadata/` gained a new metadata file (`00001-….metadata.json`), a new manifest list (`snap-<new snapshot id>-….avro`) and new manifests (`….avro`). Then the catalog's pointer moved to the new metadata file.
# > - In `data/`, copy-on-write rewrote only the files that contained a corrected event, and wrote the late events into new files in their own day's folder. A file with nothing to change is left untouched. This time every day received a correction or a late event, so every `event_date=` folder gained a new Parquet file.
# > - In our test runs, the four days with a correction (2026-10-01, 10-03, 10-04 and 10-06) each got a rewritten copy of their file, with the corrected rows in it (plus any late event from that day). The other three days (10-02, 10-05 and 10-07) only received a late event: they got a small new file holding just that row, and kept their old file in use. Spark decides how rows are split into files, so your file names and counts may differ slightly. That's normal.
# > - Nothing was deleted. The replaced files are no longer part of the current snapshot, but the initial snapshot still needs them. That's what made the before-and-after comparison above possible.

# %% [markdown]
# ## 4. Add columns (schema evolution)
#
# The marketing team wants to tag events with a promotion code, and with the A/B experiment they were part of. (An *A/B experiment* shows two versions of something, such as a page, to different visitors, to find out which one works better.) That means two new columns: `promo_code` and `experiment_id`.
#
# In many older systems, changing a table's columns means creating a new table and copying all the data into it. **Schema evolution** means changing the columns of an existing table in place. Iceberg gives every column a permanent id and keeps track of columns by that id, so adding a column only changes the metadata: the existing Parquet files stay exactly as they are. Rows written before the change simply read the new columns as `NULL` (empty).
#
# `ALTER TABLE … ADD COLUMNS` adds the columns. It runs once: if `promo_code` already exists, the cell skips it. The cell also counts the snapshots before and after.

# %%
snapshots_before = spark.sql(f"SELECT COUNT(*) AS n FROM {EVENT_TABLE}.snapshots").first()["n"]

if column_exists(spark, EVENT_TABLE, "promo_code"):
    print("ADD COLUMNS already applied — skipping (promo_code exists).")
else:
    spark.sql(f"""
        ALTER TABLE {EVENT_TABLE}
        ADD COLUMNS (promo_code STRING, experiment_id STRING)
    """)
    print("Added the columns promo_code and experiment_id.")

snapshots_after = spark.sql(f"SELECT COUNT(*) AS n FROM {EVENT_TABLE}.snapshots").first()["n"]
print(f"Snapshots before: {snapshots_before}, after: {snapshots_after}.")
assert snapshots_after == snapshots_before, "Adding columns should not create a new snapshot"

# %% [markdown]
# The new columns are there, and the original rows read them as `NULL`:

# %%
evolved = spark.table(EVENT_TABLE)
evolved.select("event_id", "promo_code", "experiment_id").orderBy("event_id").show(5)

n_original_empty = evolved.filter(
    ~F.col("event_id").like("late%") & F.col("promo_code").isNull() & F.col("experiment_id").isNull()
).count()
assert column_exists(spark, EVENT_TABLE, "experiment_id"), "The column experiment_id is missing"
assert n_original_empty == 1200, f"Expected the 1,200 original rows to have no promo code or experiment, got {n_original_empty:,}"
print(f"{n_original_empty:,} original rows read the new columns as NULL.")

# %% [markdown]
# If adding columns made no snapshot, where did the change go? Into a new metadata file. The `metadata_log_entries` metadata table lists every metadata file the table has had, with the snapshot that was current when it was written.

# %%
spark.sql(f"""
    SELECT timestamp, element_at(split(file, '/'), -1) AS metadata_file, latest_snapshot_id
    FROM {EVENT_TABLE}.metadata_log_entries
    ORDER BY timestamp
""").show(truncate=False)

# %% [markdown]
# The file written by `ADD COLUMNS` is `00002-….metadata.json`. It has the same snapshot id as the file before it: a new metadata file holding the new schema, but no new snapshot and no new data. (If you've run this notebook before, you'll also see a later file, from the update in the next section.)
#
# > ✅ **Checkpoint** — The table has two new columns, `promo_code` and `experiment_id`. All **1,200** original rows read them as `NULL`, and the number of snapshots didn't change.
#
# > 🔍 **Look under the hood** — In the storage console, click **Refresh**: `metadata/` gained exactly one file, `00002-….metadata.json`, and `data/` didn't change at all.

# %% [markdown]
# ## 5. Update the late events
#
# The seven late events came from a promotion that was also an experiment. `UPDATE` changes values in rows that already exist. `LIKE 'late%'` matches every `event_id` that starts with `late` (`%` stands for any text), which is exactly the seven late arrivals.
#
# Unlike adding a column, `UPDATE` is a data change. With copy-on-write, Spark rewrites every data file that contains a matching row, and commits a new snapshot.
#
# Running this `UPDATE` a second time would rewrite the same files again and commit another snapshot, even though no value changes. (Even an `UPDATE` that matches no rows at all commits an empty snapshot.) So the cell runs it only while some late event still has no promo code.

# %%
pending = (
    spark.table(EVENT_TABLE)
    .filter(F.col("event_id").like("late%") & F.col("promo_code").isNull())
    .count()
)
if pending == 0:
    print("UPDATE already applied — skipping (every late event has a promo code).")
else:
    spark.sql(f"""
        UPDATE {EVENT_TABLE}
        SET promo_code = 'AUTUMN10', experiment_id = 'latency_test'
        WHERE event_id LIKE 'late%'
    """)
    print(f"Updated the {pending} late events.")

# %% [markdown]
# Check from Trino straight away. In CloudBeaver, run:
#
# ```sql
# SELECT
#     COUNT(*) AS events,
#     count_if(promo_code IS NOT NULL) AS promoted_events,
#     count_if(experiment_id IS NULL) AS rows_without_experiment
# FROM iceberg.open_lakehouse.events_enriched;
# ```
#
# Expect 1,207 events, 7 promoted events and 1,200 rows without an experiment. Trino sees the new columns with no setup at all, because it reads the schema from the same metadata file.

# %% [markdown]
# **Or run it from here:**

# %%
from_trino = trino_sql("""
    SELECT
        COUNT(*) AS events,
        count_if(promo_code IS NOT NULL) AS promoted_events,
        count_if(experiment_id IS NULL) AS rows_without_experiment
    FROM iceberg.open_lakehouse.events_enriched
""")
row = from_trino.iloc[0]
assert row["events"] == 1207, f"Expected 1,207 events, got {row['events']:,}"
assert row["promoted_events"] == 7, f"Expected 7 promoted events, got {row['promoted_events']}"
assert row["rows_without_experiment"] == 1200, f"Expected 1,200 rows without an experiment, got {row['rows_without_experiment']:,}"
from_trino

# %% [markdown]
# And in Spark, with the seven updated rows:

# %%
evolved = spark.table(EVENT_TABLE)
n_rows = evolved.count()
n_promo = evolved.filter(F.col("promo_code").isNotNull()).count()
n_no_experiment = evolved.filter(F.col("experiment_id").isNull()).count()
assert n_rows == 1207, f"Expected 1,207 rows, got {n_rows:,}"
assert n_promo == 7, f"Expected 7 rows with a promo code, got {n_promo}"
assert n_no_experiment == 1200, f"Expected 1,200 rows without an experiment, got {n_no_experiment:,}"

evolved.filter(F.col("promo_code").isNotNull()).select(
    "event_id", "event_date", "promo_code", "experiment_id"
).orderBy("event_id").show(truncate=False)

# %% [markdown]
# > ✅ **Checkpoint** — Still **1,207** rows. **7** of them have a promo code and an experiment, and **1,200** have no experiment. Old and new rows live side by side under the new schema, in the same table.
#
# > 🔍 **Look under the hood** — Refresh the storage console. `metadata/` gained a new metadata file (`00003-….metadata.json`), a new manifest list and new manifests. In `data/`, Spark rewrote only the files that contain a late event and left the others alone. So `event_date=2026-10-04`, the only day without a late event, gained no new file. In our test runs, the other six days each gained one new Parquet file (your numbers may differ slightly). Copy-on-write has a cost, though: to change 7 rows it rewrites whole files, which in our runs meant 6 files holding 670 rows. That's fine for occasional changes. For frequent small changes, merge-on-read (from notebook 01) writes far less.
# >
# > If you kept the CloudBeaver tab from notebook 02, run its revenue by category query again and compare: the corrected and late purchases raised the totals.

# %% [markdown]
# ## 6. Snapshot history
#
# Every commit to the table made a snapshot. The `snapshots` metadata table lists them. Its `summary` column also records how many data files each commit added and removed, and how many rows the table held afterwards.

# %%
spark.sql(f"""
    SELECT snapshot_id, committed_at, operation,
           summary['added-data-files'] AS added_files,
           summary['deleted-data-files'] AS removed_files,
           summary['total-records'] AS total_records
    FROM {EVENT_TABLE}.snapshots
    ORDER BY committed_at, snapshot_id
""").show(truncate=False)

# %% [markdown]
# Reading the history from top to bottom (the file counts in brackets are from our test runs, and yours may differ slightly):
#
# 1. `append`: notebook 01 created the table with 1,200 rows (7 files, one per day). Nothing was removed, so `removed_files` is empty (`NULL`).
# 2. `overwrite`: the MERGE added new files and removed the ones it replaced (7 added, 4 removed), leaving 1,207 rows.
# 3. `overwrite`: the UPDATE replaced the files holding late events with rewritten copies (6 for 6). Still 1,207 rows.
#
# If you've changed the table yourself, for example in CloudBeaver, you'll see extra snapshots after these. That's fine.
#
# The operation names describe what happened to the *files*, not the SQL you typed. Iceberg says `append` when a commit only adds files, and `overwrite` when it replaces some. That's why both the MERGE and the UPDATE show up as `overwrite`. "Removed" means removed from the snapshot: the files are still in storage, because older snapshots use them.
#
# `ADD COLUMNS` isn't in the list at all. It changed only the metadata (a new metadata file), so it made no snapshot.

# %%
history = spark.sql(f"""
    SELECT snapshot_id, operation, summary['total-records'] AS total_records
    FROM {EVENT_TABLE}.snapshots
    ORDER BY committed_at, snapshot_id
""").collect()
operations = [snapshot["operation"] for snapshot in history]
print(f"{len(history)} snapshots: {', '.join(operations)}.")

oldest = history[0]
assert oldest["snapshot_id"] == initial_snapshot, f"Expected the oldest snapshot to be {initial_snapshot}, got {oldest['snapshot_id']}"
assert oldest["operation"] == "append", f"Expected the oldest snapshot to be an append, got {oldest['operation']}"
assert int(oldest["total_records"]) == 1200, f"Expected the oldest snapshot to hold 1,200 rows, got {oldest['total_records']}"
assert len(history) >= 3, f"Expected at least 3 snapshots (create, MERGE, UPDATE), got {len(history)}"

# %% [markdown]
# > ✅ **Checkpoint** — At least **3** snapshots. The oldest is your `initial_snapshot`, an `append` of **1,200** rows, followed by the MERGE and the UPDATE (both `overwrite`). No `events_v2` or `events_final` copies: the history lives inside the one table.

# %% [markdown]
# ## 7. Time travel
#
# **Time travel** means reading a table as it was at an earlier snapshot. It works because Iceberg never changes a file in place, and each old snapshot still points to its own files. It's useful to audit what a report saw last week, to rebuild a machine-learning training set exactly, to compare before and after a change (as you did in section 3), or to recover from a mistake.
#
# In Spark you choose the snapshot with the `snapshot-id` option. The cell below adds up the events and revenue of the initial snapshot and of the current table, and stacks the two results with `unionByName`.

# %%
earlier = spark.read.format("iceberg").option("snapshot-id", str(initial_snapshot)).load(EVENT_TABLE)
latest = spark.table(EVENT_TABLE)

comparison = (
    earlier.agg(F.count("*").alias("events"), F.sum("gross_revenue").alias("revenue"))
    .withColumn("state", F.lit("initial snapshot"))
    .unionByName(
        latest.agg(F.count("*").alias("events"), F.sum("gross_revenue").alias("revenue"))
        .withColumn("state", F.lit("current table"))
    )
)
comparison.select("state", "events", "revenue").show(truncate=False)

# %% [markdown]
# The current table has 7 more events and more revenue: the late purchases, plus one extra item in each corrected purchase.
#
# Each snapshot is also read with the columns it had at the time, so the initial snapshot has no `promo_code` column. And time travel only *reads*. It doesn't roll the live table back: after reading the old snapshot, the table still has 1,207 rows.

# %%
n_earlier = earlier.count()
n_latest = spark.table(EVENT_TABLE).count()
revenue = {row["state"]: row["revenue"] for row in comparison.collect()}
assert n_earlier == 1200, f"Expected 1,200 rows in the initial snapshot, got {n_earlier:,}"
assert n_latest == 1207, f"Expected the live table to still have 1,207 rows, got {n_latest:,}"
assert revenue["current table"] > revenue["initial snapshot"], "Expected more revenue now than in the initial snapshot"
assert "promo_code" not in earlier.columns, "The initial snapshot should not have the promo_code column"
print(f"Initial snapshot: {n_earlier:,} rows. Current table: {n_latest:,} rows.")

# %% [markdown]
# Spark SQL can time-travel too: `SELECT COUNT(*) FROM open_lakehouse.events_enriched VERSION AS OF <snapshot id>`. `TIMESTAMP AS OF '<date and time>'` picks the snapshot that was current at that moment.
#
# > ✅ **Checkpoint** — The initial snapshot has **1,200** rows and the current table **1,207**, with more revenue. Reading the past didn't change the present.

# %% [markdown]
# ### ✍️ Your turn: time travel in Trino
#
# Trino can read old snapshots too, in plain SQL: put `FOR VERSION AS OF <snapshot id>` right after the table name. Use Trino to count the rows in the initial snapshot, and store the number in a variable called **`initial_count`**.
#
# Try it in CloudBeaver first: paste the snapshot id that the setup cell printed. Then run it here with `trino_sql(...)`.
#
# <details><summary>💡 Hint</summary>
#
# An f-string puts the id into your SQL: `f"... FROM iceberg.open_lakehouse.events_enriched FOR VERSION AS OF {initial_snapshot}"`. `trino_sql` returns a DataFrame. If you name the count column `events`, then `result["events"][0]` is the number, and `int(...)` turns it into a plain Python number.
#
# </details>

# %% tags=["solution"]
result = trino_sql(f"""
    SELECT COUNT(*) AS events
    FROM iceberg.open_lakehouse.events_enriched FOR VERSION AS OF {initial_snapshot}
""")
initial_count = int(result["events"][0])
print("Rows in the initial snapshot, according to Trino:", initial_count)

# %%
answer = globals().get("initial_count")
if hasattr(answer, "iloc"):  # the whole trino_sql result: take its single value
    try:
        answer = int(answer.iloc[0, 0])
    except Exception:
        pass  # leave the answer as it is; check() will say what it expected
check("initial_count", answer, 1200)

# %% [markdown]
# ## 8. Go further (optional): roll back a table
#
# This section is optional: you can skip straight to **Finish**. It works on a scratch copy of your table, so `events_enriched` isn't touched.
#
# Time travel *reads* an old snapshot. A **rollback** makes an old snapshot the *current* one again: the undo button for a bad write. Iceberg provides it as a **procedure**, a built-in command you run with `CALL`. In Spark, Iceberg's procedures live in the catalog's `system` namespace, so the full name is `iceberg.system.rollback_to_snapshot`.
#
# On a real table a rollback is a big step: everything committed after that snapshot disappears from the current table. So practise on a copy. `CREATE TABLE … AS SELECT` (often shortened to *CTAS*) creates a new table and fills it with the result of a query, in one step. The copy starts its own history, with one snapshot.
#
# The first line drops any copy left over from an earlier run. `PURGE` deletes the table's files from storage too, instead of only removing the table from the catalog.

# %%
SCRATCH_TABLE = "open_lakehouse.events_scratch"

spark.sql(f"DROP TABLE IF EXISTS {SCRATCH_TABLE} PURGE")
spark.sql(f"CREATE TABLE {SCRATCH_TABLE} USING iceberg AS SELECT * FROM {EVENT_TABLE}")

scratch_rows = spark.table(SCRATCH_TABLE).count()
scratch_first_snapshot = get_initial_snapshot(spark, SCRATCH_TABLE)
print(f"Created {SCRATCH_TABLE} with {scratch_rows:,} rows. Its first snapshot: {scratch_first_snapshot}")

# %% [markdown]
# Now make a mistake on purpose: delete every event from the `north` region. The `DELETE` commits a new snapshot.

# %%
spark.sql(f"DELETE FROM {SCRATCH_TABLE} WHERE region = 'north'")
after_delete = spark.table(SCRATCH_TABLE).count()
print(f"After the DELETE: {after_delete:,} rows.")
assert after_delete < scratch_rows, "The DELETE should have removed some rows"

# %% [markdown]
# Undo it by rolling back to the copy's first snapshot. The procedure prints the snapshot that was current before and the one that is current now.

# %%
spark.sql(f"CALL iceberg.system.rollback_to_snapshot('{SCRATCH_TABLE}', {scratch_first_snapshot})").show()

restored = spark.table(SCRATCH_TABLE).count()
print(f"After the rollback: {restored:,} rows.")
assert restored == scratch_rows, f"Expected the rollback to restore {scratch_rows:,} rows, got {restored:,}"

# %% [markdown]
# The `history` metadata table records every time a snapshot became the current one. The rollback shows up as the first snapshot becoming current again. The DELETE's snapshot is still listed, but it's no longer part of the table's current line of history (`is_current_ancestor` is `false`).

# %%
spark.sql(f"""
    SELECT made_current_at, snapshot_id, is_current_ancestor
    FROM {SCRATCH_TABLE}.history
    ORDER BY made_current_at
""").show(truncate=False)

# %% [markdown]
# Finally, drop the scratch copy and its files:

# %%
spark.sql(f"DROP TABLE IF EXISTS {SCRATCH_TABLE} PURGE")
assert not table_exists(spark, SCRATCH_TABLE), f"{SCRATCH_TABLE} should be gone"
print(f"Dropped {SCRATCH_TABLE} and deleted its files.")

# %% [markdown]
# ### Cleaning up old snapshots: `expire_snapshots`
#
# Every commit adds a snapshot, and every snapshot keeps its files alive. A production table that changes every few minutes collects thousands of snapshots, plus many old copies of its data that nobody reads. So production teams regularly run Iceberg's **`expire_snapshots`** procedure, for example once a day. It removes the snapshots older than a cut-off (always keeping the current one, plus as many recent ones as you ask for), then deletes the data files, manifests and manifest lists that no remaining snapshot needs. That saves storage, keeps the metadata small and fast to read, and is also how deleted rows finally disappear from storage, which matters for privacy rules.
#
# ```sql
# -- Spark: remove snapshots older than the given time, but always keep the last 5
# CALL iceberg.system.expire_snapshots(
#     table => 'my_namespace.my_table',
#     older_than => TIMESTAMP '2026-11-01 00:00:00',
#     retain_last => 5
# );
# ```
#
# Trino has the same feature: `ALTER TABLE … EXECUTE expire_snapshots(retention_threshold => '7d')`.
#
# **Don't run it on `events_enriched`.** Once a snapshot is expired, you can no longer read it or roll back to it. This notebook and notebook 01 compare against the initial snapshot, and with its default settings (snapshots older than 5 days, keeping only the latest one) `expire_snapshots` would remove it as soon as the lab is a few days old.

# %% [markdown]
# ## Finish
#
# What you did:
# - Applied 15 changes with a single `MERGE INTO`: 8 corrections and 7 late arrivals, giving 1,207 rows in one commit.
# - Added two columns without rewriting any data, then updated the 7 late events. Trino saw every change at once.
# - Read the table's history: each data change is a snapshot, and you read the initial snapshot back from Spark and from Trino.
# - (Optional) Rolled a scratch copy back to an earlier snapshot.
#
# **Next:** open `04_ml_on_the_same_table.ipynb`, where you train a small machine-learning model straight from this table.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
