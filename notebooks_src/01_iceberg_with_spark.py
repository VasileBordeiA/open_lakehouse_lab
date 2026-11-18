# %% [markdown]
# # 01 · Iceberg with Spark
#
# Time for the first real data-engineering job of the course. You'll take raw event files, clean them, add product details from the shared products table, and save the result as an **Apache Iceberg** table in your own namespace. Then you'll look inside the table to see how Iceberg keeps track of its files.
#
# **What you'll learn**
# - How Spark is connected to the Iceberg catalog and to object storage
# - How to read an Iceberg table and raw JSON files into Spark DataFrames
# - How to clean and enrich data with DataFrame transformations
# - How to create a partitioned Iceberg table and inspect its properties and snapshots
# - Which files Iceberg writes to storage, and why
#
# **Time:** ~45 minutes
#
# **Before you start:** run `00_start_here.ipynb`. It creates your `open_lakehouse` namespace.

# %% [markdown]
# Run the setup cell. It loads the helpers, starts Spark, and checks that notebook 00 has been done.

# %%
from lab_utils import *

spark = get_spark()

if spark.sql(f"SHOW NAMESPACES LIKE '{LAB_DB}'").count() == 0:
    raise LabPrerequisiteError(
        f"The namespace {LAB_DB} doesn't exist yet. "
        "Open and run 00_start_here.ipynb first, then come back here."
    )
print(f"Ready — Spark {spark.version} is running and the namespace {LAB_DB} exists.")

# %% [markdown]
# ## 1. How Spark finds your tables
#
# **Spark** (Apache Spark) is an engine for processing data. On a real cluster it spreads the work over many machines. Here it runs in *local mode*, using the processor cores of the JupyterLab container. The variable `spark` is a **SparkSession**: your handle on the engine. Everything you ask Spark to do goes through it.
#
# To work with Iceberg tables, Spark needs three things: the code that understands Iceberg, the address of the catalog, and a way to reach object storage. The first is a set of Java libraries (*jars*) already installed in the container. The other two are settings in a file called `spark-defaults.conf`, which Spark reads every time it starts. That's why `get_spark()` needs no extra setup. Let's print the Iceberg lines of that file.

# %%
import os
from pathlib import Path

conf_file = Path(os.environ["SPARK_HOME"]) / "conf" / "spark-defaults.conf"
for line in conf_file.read_text().splitlines():
    if "iceberg" in line and not line.startswith("#"):
        print(line)

# %% [markdown]
# What these lines mean:
#
# - `spark.sql.catalog.iceberg ... SparkCatalog`: create a catalog named `iceberg`, handled by Iceberg's code.
# - `.type rest` and `.uri http://iceberg-rest:8181`: Spark talks to the catalog through its REST web API (plain HTTP requests, as you saw in notebook 00), at this address. (`iceberg-rest` is the service's name on the lab's private Docker network. From your browser, the same service is at `localhost:8181`.)
# - `.warehouse s3://warehouse/`: the warehouse Spark asks the catalog to use. The catalog decides where each table's files go. In this lab they all live in the bucket `warehouse`, one folder per namespace (for example `s3://warehouse/open_lakehouse/`).
# - `.io-impl`, `.s3.endpoint` and `.s3.path-style-access`: read and write table files through the S3 API of the storage service, at `http://storage:9000`.
# - `.cache-enabled false`: Spark asks the catalog for the latest state of a table every time, instead of reusing an answer it remembered. So changes made by Trino or by another notebook show up immediately.
# - `spark.sql.defaultCatalog iceberg`: use this catalog when a table name doesn't say which catalog it's in. That's why you can write `workshop_shared.products` instead of `iceberg.workshop_shared.products`.
# - `spark.sql.extensions`: adds Iceberg's extra SQL commands, such as `MERGE INTO`, which you'll use in notebook 03.
#
# The storage account and password are not in the file. Spark reads them from environment variables that Docker Compose sets in the container.
#
# The running session has picked these settings up:

# %%
default_catalog = spark.conf.get("spark.sql.defaultCatalog")
print("Default catalog:", default_catalog)
print("Catalog service:", spark.conf.get("spark.sql.catalog.iceberg.uri"))
assert default_catalog == "iceberg", f"Expected the default catalog 'iceberg', got {default_catalog!r}"

# %% [markdown]
# > ✅ **Checkpoint** — Spark's default catalog is `iceberg`, served by the REST catalog at `http://iceberg-rest:8181`, with table files in the bucket `warehouse`.

# %% [markdown]
# ## 2. Read the governed products table
#
# In Spark you work with **DataFrames**. A DataFrame is a table of data inside your program: rows, plus named columns that each have a type. Think of a spreadsheet tab, or a pandas DataFrame, except that Spark can handle far more data than fits in memory.
#
# Spark uses **lazy evaluation**. Most DataFrame operations (`filter`, `withColumn`, `join`, ...) are *transformations*: they only add a step to a plan, and return straight away. Spark does the real work when you call an *action* that needs a result, such as `count()`, `show()` or `collect()`. Waiting until then lets Spark optimise the whole plan before it runs.
#
# The products table is **governed** reference data: one team owns it and keeps it correct, and everyone else only reads it. In this lab that's a rule you follow, not a lock.
#
# `spark.table(...)` gives you a DataFrame for a catalog table. `printSchema()` lists its columns and types, and `show(5, truncate=False)` prints the first five rows without cutting long values short.

# %%
products = spark.table(SHARED_TABLE)
products.printSchema()
products.orderBy("product_id").show(5, truncate=False)

# %% [markdown]
# Where does this table live? `DESCRIBE TABLE EXTENDED` prints a lot of detail, so the cell keeps only three lines of it. The **Location** is a folder in object storage: the table is nothing more than files under that path.

# %%
details = spark.sql(f"DESCRIBE TABLE EXTENDED {SHARED_TABLE}")
details.filter(F.col("col_name").isin("Name", "Provider", "Location")).show(truncate=False)

n_products = products.count()
n_ids = products.select("product_id").distinct().count()
assert n_products == 12, f"Expected 12 products, got {n_products}"
assert n_ids == 12, f"Expected 12 different product ids, got {n_ids}"
print(f"{n_products} products, each with its own product_id.")

# %% [markdown]
# > ✅ **Checkpoint** — You can read the **12** shared products, with the columns `product_id`, `product_name`, `category` and `product_family`.

# %% [markdown]
# ## 3. Read the raw JSON events
#
# New events (page views, searches, purchases, ...) arrive as files of **JSON Lines**: one JSON object per line, one event per object. They're in the folder `data/events/`. You can open one in the JupyterLab file browser on the left (go up to the top folder, then into `data/events/`), or print the first event from here:

# %%
first_file = sorted((DATA_DIR / "events").glob("events_part_*.json"))[0]
print(first_file)
with open(first_file) as f:
    print(f.readline())

# %% [markdown]
# Notice two things. Numbers such as `quantity` and `price` arrive as text (`"2"`, not `2`). And `attributes` is a nested object with fields of its own.
#
# A **schema** is the list of column names and types. (SQL uses the word *schema* for two things: in notebook 00 it meant a namespace, a group of tables. Here it means the columns of one table.) Spark could guess it by reading all the files first, but guesses can be wrong, and the extra pass is slow on big data. It's safer to give the schema yourself. Here every field is read as text, exactly as it arrives, and the cleaning step converts the types. That way *you* decide what happens to a bad value.
#
# The schema is stored in `lab_utils` as `EVENT_SCHEMA`, written in SQL style. `STRUCT<...>` describes the nested `attributes` object.

# %%
print(EVENT_SCHEMA)

# %% [markdown]
# `EVENTS_GLOB` is a file pattern, `/lab/data/events/events_part_*.json`. The `*` matches all three files, so Spark reads them as one DataFrame.

# %%
raw = spark.read.schema(EVENT_SCHEMA).json(EVENTS_GLOB)
raw.printSchema()
raw.select("event_id", "quantity", "attributes").show(5, truncate=False)

# %%
n_raw = raw.count()
assert n_raw == 1212, f"Expected 1,212 raw events, got {n_raw:,}"
print(f"{n_raw:,} raw events read.")

# %% [markdown]
# > ✅ **Checkpoint** — You have **1,212** raw events with a nested `attributes` column. Nothing has been written to a table yet.

# %% [markdown]
# ## 4. Clean the events
#
# Raw data is rarely ready to use. **Cleaning** means converting text into real types, dropping rows you can't trust, and adding the columns analysts will need. The function `clean_events` below does this in three steps:
#
# 1. **Convert types.** `event_ts` becomes a timestamp, `quantity` a whole number (`int`), `price` an exact `decimal` (which matters for money) and `latency_ms` an ordinary number with a fraction (`double`). A value that can't be converted becomes `null` (empty) instead of causing an error.
# 2. **Keep only valid rows.** An event needs an event id, a session id and a timestamp. Quantity must be above zero, price and latency can't be negative, and bot traffic and test traffic are removed.
# 3. **Add columns.** `event_date` is the day of the event, which you'll use to organise the table's files. `gross_revenue` is quantity × price for purchases only, so browsing a product doesn't count as a sale. Finally the three useful fields inside `attributes` become ordinary columns (this is called *flattening*).
#
# The raw timestamps are in UTC (the `Z` at the end means UTC). They're stored as `timestamp_ntz` ("no time zone"), so every engine and every laptop shows the same clock time.
#
# A few building blocks you'll see in the code. `withColumn("name", ...)` adds a column, or replaces it if the name already exists. `filter(...)` keeps only the rows where a condition is true. `.cast("int")` converts a column to another type, and `drop(...)` removes a column.
#
# `F` is short for `pyspark.sql.functions`. `F.col("price")` means "the price column", `F.when(...).otherwise(...)` is an if/else for a column, and `F.coalesce(x, F.lit(False))` means "x, or `False` if x is missing". In a filter, `&` means *and* and `~` means *not*.
#
# The identical function is saved in `lab_utils.py`, so later notebooks can simply import it. Defining it here lets you read what it does, and this copy replaces the imported one in this notebook.

# %%
def clean_events(frame):
    """Turn raw events into clean, typed events (the same code as in lab_utils.py)."""
    # 1. Convert text into real types. Values that can't be converted become null.
    typed = (
        frame
        .withColumn("event_ts", F.to_timestamp("event_ts", "yyyy-MM-dd'T'HH:mm:ssX").cast("timestamp_ntz"))
        .withColumn("quantity", F.col("quantity").cast("int"))
        .withColumn("price", F.col("price").cast("decimal(10,2)"))
        .withColumn("latency_ms", F.col("latency_ms").cast("double"))
    )
    # 2. Keep only the rows we can trust.
    valid = typed.filter(
        F.col("event_id").isNotNull()
        & F.col("session_id").isNotNull()
        & F.col("event_ts").isNotNull()
        & (F.col("quantity") > 0)
        & (F.col("price") >= 0)
        & (F.col("latency_ms") >= 0)
        & ~F.coalesce(F.col("attributes.is_bot"), F.lit(False))   # not bot traffic
        & ~F.coalesce(F.col("attributes.is_test"), F.lit(False))  # not test traffic
    )
    # 3. Add the columns analysts need, and flatten the nested attributes.
    return (
        valid
        .withColumn("event_date", F.to_date("event_ts"))
        .withColumn(
            "gross_revenue",
            F.when(F.col("event_type") == "purchase", F.col("quantity") * F.col("price"))
            .otherwise(F.lit(0))
            .cast("decimal(12,2)"),
        )
        .withColumn("referrer", F.col("attributes.referrer"))
        .withColumn("campaign", F.col("attributes.campaign"))
        .withColumn("browser_language", F.col("attributes.browser_language"))
        .drop("attributes")
    )

# %% [markdown]
# Defining the function did no work yet, and neither does calling it: `clean` is only a plan. The `count()` calls are actions, so they make Spark run the plan.

# %%
clean = clean_events(raw)
n_clean = clean.count()
n_unique = clean.select("event_id").distinct().count()
assert n_clean == 1200, f"Expected 1,200 clean events, got {n_clean:,}"
assert n_unique == 1200, f"Expected 1,200 different event ids, got {n_unique:,}"
print(f"Accepted: {n_clean:,} clean events, each with its own event_id.")

# %% [markdown]
# > ✅ **Checkpoint** — **1,200** clean events, each with a unique `event_id`. (A missing `campaign` is allowed: not every visit comes from a campaign.) `clean` is still just a plan. Spark ran it to count, but saved nothing.

# %% [markdown]
# ### ✍️ Your turn: how many events were rejected?
#
# `clean_events` dropped some of the raw events. How many? Store the number (a whole number) in a variable called **`rejected`**.
#
# Bonus: find out *why* each one was dropped.
#
# <details><summary>💡 Hint</summary>
#
# You already have both DataFrames, `raw` and `clean`, and `.count()` counts rows.
#
# For the bonus, a *left anti join* keeps the rows of one DataFrame that have **no** match in the other: `raw.join(clean, "event_id", "left_anti")` gives the dropped raw rows. Show their `quantity` and `attributes` columns and look for the pattern.
#
# </details>

# %% tags=["solution"]
rejected = raw.count() - clean.count()
print("Rejected:", rejected)

# Bonus: why was each event dropped?
dropped = raw.join(clean.select("event_id"), "event_id", "left_anti")
reason = (
    F.when(F.col("attributes.is_bot"), "bot traffic")
    .when(F.col("attributes.is_test"), "test traffic")
    .when(F.col("quantity").cast("int") <= 0, "quantity not above zero")
    .otherwise("other")
)
dropped.groupBy(reason.alias("reason")).count().orderBy("reason").show(truncate=False)

# %%
check("rejected", globals().get("rejected"), 12)

# %% [markdown]
# ## 5. Enrich with product data
#
# **Enriching** means adding useful context from another table. Each event only carries a `product_id`, but analysts want the product's name, category and family.
#
# A **join** matches the rows of two DataFrames on a shared column, here `product_id`. This is a **left join**: every event is kept, even if its product is missing from the products table, and then its product columns are `null`. Missing reference data becomes something you can see and count. With an inner join, those events would silently disappear.
#
# `enrich_events(raw, products)` from `lab_utils` does it all in one call. It re-applies the same cleaning to the raw events, then left-joins the products. It uses the copy of `clean_events` saved in `lab_utils.py`, so editing the function above would not change `enriched`.
#
# ```python
# def enrich_events(frame, products):
#     return clean_events(frame).join(products, "product_id", "left")
# ```
#
# Starting from raw rows means notebook 03 can reuse the same function on a new batch of raw corrections.

# %%
enriched = enrich_events(raw, products)
enriched.select(
    "event_id", "event_type", "category", "product_family", "event_date", "gross_revenue"
).orderBy("event_id").show(8, truncate=False)

# %%
n_enriched = enriched.count()
n_missing = enriched.filter(F.col("category").isNull()).count()
assert n_enriched == 1200, f"Expected 1,200 enriched events, got {n_enriched:,}"
assert n_missing == 0, f"Expected every event to find its product, but {n_missing} have no category"
print(f"{n_enriched:,} enriched events, {n_missing} without a product category.")

# %% [markdown]
# > ✅ **Checkpoint** — **1,200** enriched events and **0** with a missing category. The shared products table was only read, never changed. `clean` and `enriched` are still plans, not stored tables.

# %% [markdown]
# ## 6. Create your Iceberg table
#
# Each Parquet file knows its own columns, but a folder full of them can't tell you which files belong to the table right now, what the one official schema is, or what changed and when. Nor can two programs safely change it at the same time. A **table format** answers those questions: it's a set of rules plus small metadata files, stored next to the data files. **Apache Iceberg** is an open table format. Any engine that follows its rules (Spark, Trino, Flink and many more) can safely read and write the same table.
#
# Every successful write to an Iceberg table creates a new **snapshot**: a complete, consistent version of the table at that moment. Readers always see one whole snapshot, never a half-finished write. Old snapshots are kept, which is what makes *time travel* (reading an older version) possible. You'll try that in notebook 03.
#
# The next cell creates the table with these options:
#
# - `using("iceberg")`: make it an Iceberg table.
# - `format-version = 2`: use version 2 of the Iceberg rules. Version 2 adds *delete files*: small files that mark individual rows as deleted, so a row can change without rewriting a whole data file.
# - `write.format.default = parquet`: store the rows in **Parquet** files. Parquet is an open, compressed file format that stores data column by column, so a query reads only the columns it needs.
# - `write.merge.mode` and `write.update.mode` = `copy-on-write`: these choose how Spark changes rows later, with `MERGE` and `UPDATE` in notebook 03. With **copy-on-write**, Spark writes new copies of the affected data files with the changes applied, and the next snapshot points to the new files. The other option, *merge-on-read*, writes only the changed rows plus delete files that hide the old versions, and every read combines them. That makes writes faster and reads slower. Copy-on-write keeps reading simple. Either way the old files stay, because older snapshots still use them. These settings are read by Spark. Trino always changes rows with delete files (merge-on-read), whatever the table says.
# - `partitionedBy("event_date")`: **partitioning** splits the data files by a column's value, here one group of files per day. A query that asks for one day can skip the files of every other day. Iceberg records the partitions in its metadata, so queries simply filter on `event_date` as usual.
#
# `writeTo(...).create()` fails if the table already exists, so the cell checks first. Re-running it is safe: it just prints a message. The cell also remembers in `created_now` whether it created the table just now, so the checks below know what to expect. Creating the table is an action, so this is when Spark finally runs the whole plan: read the JSON, clean, join, write.

# %%
if table_exists(spark, EVENT_TABLE):
    created_now = False
    print(f"Already created — skipping ({EVENT_TABLE} exists).")
else:
    (
        enriched.writeTo(EVENT_TABLE)
        .using("iceberg")
        .tableProperty("format-version", "2")
        .tableProperty("write.format.default", "parquet")
        .tableProperty("write.merge.mode", "copy-on-write")
        .tableProperty("write.update.mode", "copy-on-write")
        .partitionedBy("event_date")
        .create()
    )
    created_now = True
    print(f"Created {EVENT_TABLE}.")

# %% [markdown]
# Now ask the *other* engine. Trino has never seen this data, because Spark just wrote it. Trino asks the same catalog where the table is, then reads the same Parquet files. There is no export, no copy and no load job.

# %%
trino_events = int(trino_sql("SELECT COUNT(*) AS events FROM iceberg.open_lakehouse.events_enriched")["events"][0])
print(f"Trino counts {trino_events:,} events.")
if globals().get("created_now", False):
    assert trino_events == 1200, f"Expected 1,200 rows, got {trino_events:,}"

# %% [markdown]
# And read it back in Spark:

# %%
events = spark.table(EVENT_TABLE)
events.select(
    "event_id", "event_ts", "event_type", "product_name", "event_date", "gross_revenue"
).orderBy("event_id").show(5, truncate=False)

n_events = events.count()
print(f"Spark counts {n_events:,} events in {EVENT_TABLE}.")
assert n_events == trino_events, (
    f"Spark and Trino should see the same table, but Spark counts {n_events:,} and Trino {trino_events:,}"
)
if globals().get("created_now", False):
    assert n_events == 1200, f"Expected 1,200 rows, got {n_events:,}"
elif n_events != 1200:
    print(
        "The table already existed and has changed since it was created "
        "(notebook 03 adds and updates rows), so this is expected. "
        "Section 7 still checks the original 1,200 rows."
    )

# %% [markdown]
# > ✅ **Checkpoint** — `iceberg.open_lakehouse.events_enriched` exists, and Spark and Trino both count the same **1,200** rows. (If you re-run this notebook after notebook 03, both engines count the newer total instead. That's expected.)

# %% [markdown]
# ## 7. Look inside your table
#
# An Iceberg table is a small tree of files. An engine reading the table walks it from the top down:
#
# ```text
# catalog          "open_lakehouse.events_enriched: the current metadata file is ..."
#    │
#    ▼
# metadata file    *.metadata.json   schema, partitioning, properties, list of snapshots
#    │
#    ▼
# manifest list    snap-*.avro       one per snapshot: which manifests make up this version
#    │
#    ▼
# manifests        *-m0.avro         lists of data files, with row counts and min/max values
#    │
#    ▼
# data files       *.parquet         the rows themselves, in one folder per partition
# ```
#
# Manifests and manifest lists are **Avro** files, another open file format, which stores data row by row. The row counts and min/max values in the manifests let an engine skip files that can't match a query, without opening them.
#
# A write never changes existing files. The engine adds new data files and manifests, then asks the catalog to *commit*. The catalog writes a new metadata file and switches its pointer to it, in a single step. That one pointer switch is what makes every write all-or-nothing.
#
# First, the table's **properties**: settings stored in the metadata file. `SHOW TBLPROPERTIES` lists them all, and the cell keeps the interesting ones.

# %%
interesting = ["format-version", "write.format.default", "write.merge.mode", "write.update.mode", "current-snapshot-id"]
properties = spark.sql(f"SHOW TBLPROPERTIES {EVENT_TABLE}")
properties.filter(F.col("key").isin(interesting)).orderBy("key").show(truncate=False)

props = {row.key: row.value for row in properties.collect()}
expected_props = {
    "format-version": "2",
    "write.format.default": "parquet",
    "write.merge.mode": "copy-on-write",
    "write.update.mode": "copy-on-write",
}
for key, value in expected_props.items():
    assert props.get(key) == value, f"Expected {key} = {value}, got {props.get(key)}"
print("Properties as expected: Iceberg v2, Parquet, copy-on-write.")

# %% [markdown]
# Next, the **snapshots**. Iceberg gives every table some read-only *metadata tables*: add `.snapshots` to the table name to list its snapshots. Each snapshot also has a `summary`, which includes the number of rows in the table at that moment.
#
# You should see one snapshot, made by an `append` (adding rows) and holding 1,200 rows. If you've already done notebook 03, you'll see more.

# %%
spark.sql(f"""
    SELECT snapshot_id, committed_at, operation, summary['total-records'] AS total_records
    FROM {EVENT_TABLE}.snapshots
    ORDER BY committed_at
""").show(truncate=False)

# %% [markdown]
# Keep the id of this first snapshot: notebook 03 compares the table against it and travels back to it. You don't need to write it down. `get_initial_snapshot(spark, EVENT_TABLE)` finds it again at any time, because it's simply the oldest snapshot.

# %%
initial_snapshot = get_initial_snapshot(spark, EVENT_TABLE)
print("Initial snapshot:", initial_snapshot)

first = spark.sql(f"""
    SELECT operation, summary['total-records'] AS total_records
    FROM {EVENT_TABLE}.snapshots
    WHERE snapshot_id = {initial_snapshot}
""").first()
initial_rows = int(first["total_records"])
assert first["operation"] == "append", f"Expected the initial snapshot to be an append, got {first['operation']}"
assert initial_rows == 1200, f"Expected the initial snapshot to hold 1,200 rows, got {initial_rows:,}"
print(f"The initial snapshot is an {first['operation']} of {initial_rows:,} rows.")

# %% [markdown]
# > ✅ **Checkpoint** — The table uses `format-version` **2**, Parquet, and copy-on-write for merges and updates. Its initial snapshot is an `append` of **1,200** rows, and its id is saved in `initial_snapshot`.
#
# > 🔍 **Look under the hood** — Open the storage console at **http://localhost:9001/rustfs/console/** (account `lab-admin`, key `lab-password-123`), click the bucket **warehouse**, then `open_lakehouse/` → `events_enriched/`. If you don't see the folder, click **Refresh**. You'll find the tree from the diagram above:
# >
# > - `metadata/` holds three files (more after notebook 03): one `00000-….metadata.json` (the metadata file), one `snap-<snapshot id>-1-….avro` (the manifest list, and the number after `snap-` is your `initial_snapshot`), and one `….-m0.avro` (the manifest).
# > - `data/` holds seven folders, `event_date=2026-10-01` to `event_date=2026-10-07`: one per partition (day), each with one `.parquet` file.
# >
# > Then ask the catalog about your table: http://localhost:8181/v1/namespaces/open_lakehouse/tables/events_enriched. The first field, `metadata-location`, is the pointer to the current metadata file. That pointer is all the catalog keeps for your table. The rest of the page is the content of the metadata file itself.

# %% [markdown]
# ### ✍️ Your turn: find the busiest day
#
# Which `event_date` has the most events in your table? Store that date in a variable called **`busiest_date`**. A date object or text such as `"2026-10-01"` are both fine. Read from the table (`EVENT_TABLE`), not from the `enriched` DataFrame.
#
# Afterwards, look at the `data/` folders in the storage console. Is the busiest day also the largest Parquet file?
#
# <details><summary>💡 Hint</summary>
#
# `spark.table(EVENT_TABLE).groupBy("event_date").count()` gives one row per day, with a column called `count`. Sort it with `.orderBy(F.desc("count"))`, take the top row with `.first()`, and pick the date out of that row with `["event_date"]`.
#
# </details>

# %% tags=["solution"]
per_day = spark.table(EVENT_TABLE).groupBy("event_date").count()
per_day.orderBy("event_date").show()
busiest_date = per_day.orderBy(F.desc("count")).first()["event_date"]
print("Busiest day:", busiest_date)

# %%
expected_busiest = (
    spark.table(EVENT_TABLE).groupBy("event_date").count()
    .orderBy(F.desc("count"), "event_date")
    .first()["event_date"]
)
answer = globals().get("busiest_date")
check("busiest_date", None if answer is None else str(answer), str(expected_busiest))

# %% [markdown]
# ## Finish
#
# What you did:
# - Saw how Spark reaches Iceberg tables through settings in `spark-defaults.conf`: a REST catalog plus S3 object storage.
# - Read the governed products and 1,212 raw JSON events, cleaned them down to 1,200, and enriched them with product details.
# - Wrote `open_lakehouse.events_enriched` (Iceberg v2, Parquet, copy-on-write, partitioned by day), and Trino read it at once with no copy.
# - Found Iceberg's layers in storage: metadata file → manifest list → manifests → Parquet data files.
#
# **Next:** open `02_sql_with_trino.ipynb`, where you query your new table with SQL from CloudBeaver.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
