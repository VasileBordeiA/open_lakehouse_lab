# %% [markdown]
# # 02 · SQL with Trino
#
# In notebook 01 you built `events_enriched` with Spark. Now you'll query the same table with a second engine, **Trino**, mostly from a SQL editor in your browser. Nothing is exported or copied: Trino reads the very files Spark wrote.
#
# **What you'll learn**
# - What Trino is, and why a second engine on the same table is useful
# - How to run SQL in the CloudBeaver editor
# - How to summarise your events with SQL: counts, sums and groups
# - How to look at a table's snapshots, partitions and files from Trino
#
# **Time:** ~30 minutes
#
# **Before you start:** run `01_iceberg_with_spark.ipynb`. It creates the `events_enriched` table you query here.

# %% [markdown]
# Run the setup cell. It loads the helpers, starts Spark, and checks that notebook 01 has been done. In this notebook Spark has a small part: it double-checks Trino's answers.

# %%
from lab_utils import *

spark = get_spark()
require_table(spark, EVENT_TABLE, "01_iceberg_with_spark.ipynb")
print(f"Ready — Spark {spark.version} is running and {EVENT_TABLE} exists.")

# %% [markdown]
# ## 1. Meet Trino
#
# **Trino** is a SQL query engine. You send it a SQL statement, it reads the data, does the work and sends back the result. It's built for *interactive* analytics: answering questions in seconds, for many people at once. That's why it's often the engine behind dashboards and SQL editors. On a real cluster, one Trino server plans each query and many others read the files in parallel. In this lab, a single container does both jobs.
#
# Trino stores no data of its own. It reaches data through **connectors**, and each configured connector appears in Trino as a *catalog*. This lab gives Trino an Iceberg catalog called `iceberg`, set up with the same two addresses Spark uses: the Iceberg REST catalog and the object storage.
#
# **Why a second engine?** Different jobs suit different tools. Spark is strong at data pipelines written in Python and at machine learning. Trino is strong at fast SQL for analysts and dashboards. In an older setup, each tool would keep its own copy of the data, refreshed by export jobs that can fail or fall behind. In a lakehouse, both engines use the same open table directly: one copy of the data, and both always see the latest committed snapshot.
#
# Ask Trino which catalogs it has. Next to `iceberg` you'll see a few that come with Trino: `system` holds information about Trino itself, `tpch` and `tpcds` generate sample data for benchmarks, and `jmx` and `memory` are for monitoring and testing.

# %%
catalogs = trino_sql("SHOW CATALOGS")
assert "iceberg" in catalogs["Catalog"].tolist(), "Trino has no catalog called iceberg. Is the lab fully started?"
catalogs

# %% [markdown]
# > ✅ **Checkpoint** — Trino answers, and it has a catalog called `iceberg`: the same Iceberg catalog that Spark uses.

# %% [markdown]
# ## 2. Open the SQL editor
#
# **CloudBeaver** is a database tool that runs in your browser. The lab has already set up a connection to Trino in it, called **Lakehouse (Trino)**. You used it once in notebook 00, to create your schema. In this notebook most of the SQL is meant for CloudBeaver, because writing and adjusting queries in a SQL editor is the everyday work of a data analyst.
#
# 1. Open **http://localhost:8978** in a new browser tab.
# 2. In the navigator on the left, click the connection **Lakehouse (Trino)** to select it.
# 3. Open a SQL editor for this connection with the **SQL** button in the top toolbar.
# 4. Paste a SQL block from this notebook. Click anywhere in the statement you want to run, then press **Ctrl+Enter** (**Cmd+Enter** on a Mac) or click the ▶ (*Execute SQL Statement*) button on the editor's left side. Only the statement under the cursor runs, and its result appears under the editor.
#
# A block can hold several statements, each ending with `;`. Run them one at a time: click in a statement, run it, then move on to the next.
#
# Every SQL block is followed by an **Or run it from here** cell that sends the same statement to Trino with `trino_sql(...)`. Run those cells too, even if you used CloudBeaver: they check the answers automatically. `trino_sql` sends exactly one statement, so the code leaves out the `;`.

# %% [markdown]
# ## 3. The shared products
#
# Start with the shared products table that the lab created for you. The first statement shows the first five products, sorted by id: `ORDER BY` sorts the rows and `LIMIT 5` keeps only the first five. The second counts all products.
#
# ```sql
# SELECT product_id, product_name, category, product_family
# FROM iceberg.workshop_shared.products
# ORDER BY product_id
# LIMIT 5;
#
# SELECT COUNT(*) AS products
# FROM iceberg.workshop_shared.products;
# ```
#
# You should see the same products, and the same count of 12, as Spark showed in notebook 01.

# %% [markdown]
# **Or run it from here:**

# %%
trino_sql("""
    SELECT product_id, product_name, category, product_family
    FROM iceberg.workshop_shared.products
    ORDER BY product_id
    LIMIT 5
""")

# %%
n_products = int(trino_sql("SELECT COUNT(*) AS products FROM iceberg.workshop_shared.products")["products"][0])
assert n_products == 12, f"Expected 12 products, got {n_products}"
print(f"Trino counts {n_products} products, the same as Spark.")

# %% [markdown]
# > ✅ **Checkpoint** — Trino reads the shared products table and counts **12** products, just as Spark did.

# %% [markdown]
# ## 4. Count your events
#
# Now your own table, the one Spark wrote in notebook 01. Remember to use the three-part name `catalog.schema.table`.
#
# ```sql
# SELECT COUNT(*) AS events
# FROM iceberg.open_lakehouse.events_enriched;
# ```
#
# If you haven't done notebook 03 yet, the answer is **1,200**. Notebook 03 adds seven late-arriving events, so after it the answer is **1,207**. Either way, Trino and Spark must agree.

# %% [markdown]
# **Or run it from here:** this cell also asks Spark, and checks that the two engines give the same answer.

# %%
trino_events = int(trino_sql("SELECT COUNT(*) AS events FROM iceberg.open_lakehouse.events_enriched")["events"][0])
spark_events = spark.table(EVENT_TABLE).count()
print(f"Trino counts {trino_events:,} events. Spark counts {spark_events:,} events.")
assert trino_events == spark_events, (
    f"Spark and Trino should see the same table, but Trino counts {trino_events:,} and Spark {spark_events:,}"
)

# %% [markdown]
# > ✅ **Checkpoint** — Trino and Spark count the same number of events in your table: **1,200** before notebook 03, **1,207** after it. You changed engines without exporting or copying any data.

# %% [markdown]
# ## 5. Summarise with GROUP BY
#
# Counting all rows is a start, but analysts usually want totals *per group*. `GROUP BY region, channel` makes one result row for each combination of region and channel, and the *aggregate functions* summarise the rows in each group:
#
# - `COUNT(*)` counts the events in the group.
# - `COUNT(DISTINCT customer_id)` counts the different customers, so a customer with ten events counts once.
# - `SUM(gross_revenue)` adds up the revenue. Only purchases have revenue (notebook 01 set it to 0 for every other event).
#
# `ORDER BY gross_revenue DESC` puts the biggest revenue first (`DESC` means descending).
#
# ```sql
# SELECT
#     region,
#     channel,
#     COUNT(*) AS events,
#     COUNT(DISTINCT customer_id) AS customers,
#     SUM(gross_revenue) AS gross_revenue
# FROM iceberg.open_lakehouse.events_enriched
# GROUP BY region, channel
# ORDER BY gross_revenue DESC;
# ```

# %% [markdown]
# **Or run it from here:**

# %%
by_region_channel = trino_sql("""
    SELECT
        region,
        channel,
        COUNT(*) AS events,
        COUNT(DISTINCT customer_id) AS customers,
        SUM(gross_revenue) AS gross_revenue
    FROM iceberg.open_lakehouse.events_enriched
    GROUP BY region, channel
    ORDER BY gross_revenue DESC
""")
by_region_channel

# %% [markdown]
# The second query groups by product category. `count_if(condition)` is a Trino function that counts the rows where the condition is true, here the purchases. (Other databases write the same thing as `SUM(CASE WHEN event_type = 'purchase' THEN 1 ELSE 0 END)`.)
#
# ```sql
# SELECT
#     category,
#     COUNT(*) AS events,
#     count_if(event_type = 'purchase') AS purchases,
#     SUM(gross_revenue) AS gross_revenue
# FROM iceberg.open_lakehouse.events_enriched
# GROUP BY category
# ORDER BY gross_revenue DESC;
# ```
#
# Keep this CloudBeaver tab open if you can. In notebook 03 you'll correct some purchases and add late ones, and these totals will change.

# %% [markdown]
# **Or run it from here:**

# %%
by_category = trino_sql("""
    SELECT
        category,
        COUNT(*) AS events,
        count_if(event_type = 'purchase') AS purchases,
        SUM(gross_revenue) AS gross_revenue
    FROM iceberg.open_lakehouse.events_enriched
    GROUP BY category
    ORDER BY gross_revenue DESC
""")
by_category

# %% [markdown]
# Do the two engines agree on the details too? The next cell compares Trino's totals with the same totals computed by Spark.

# %%
events = spark.table(EVENT_TABLE)
spark_revenue = events.agg(F.sum("gross_revenue")).first()[0]
spark_purchases = events.filter(F.col("event_type") == "purchase").count()
n_categories = spark.table(SHARED_TABLE).select("category").distinct().count()

trino_revenue = by_region_channel["gross_revenue"].sum()
trino_purchases = int(by_category["purchases"].sum())
print(f"Total revenue: Trino {trino_revenue}, Spark {spark_revenue}")
print(f"Purchases:     Trino {trino_purchases}, Spark {spark_purchases}")

assert trino_revenue == spark_revenue, f"Trino's revenue {trino_revenue} differs from Spark's {spark_revenue}"
assert trino_purchases == spark_purchases, f"Trino counts {trino_purchases} purchases, Spark {spark_purchases}"
assert len(by_category) == n_categories == 4, f"Expected one row for each of the 4 categories, got {len(by_category)}"

# %% [markdown]
# > ✅ **Checkpoint** — The region and channel totals add up to exactly the revenue Spark computes, to the cent. The category query has one row for each of the **4** product categories, and its purchases match Spark's count.

# %% [markdown]
# ## 6. The table's metadata, seen from Trino
#
# In notebook 01 you listed the table's snapshots in Spark with `events_enriched.snapshots`. Trino has the same kind of read-only *metadata tables*, with a `$` in the name:
#
# | Metadata table | One row per | Useful for |
# |---|---|---|
# | `events_enriched$snapshots` | snapshot (version of the table) | the history of changes |
# | `events_enriched$partitions` | partition (here: one day) | how much data each day holds |
# | `events_enriched$files` | data file | which Parquet files make up the current snapshot |
#
# A plain SQL name can't contain `$`, so you put the whole table name in double quotes: `iceberg.open_lakehouse."events_enriched$snapshots"`. (In SQL, double quotes are for names, and single quotes are for text values.)
#
# Two new bits of syntax appear below. `summary` is a *map* (a set of key → value pairs), and `summary['total-records']` picks one value from it. `partition` is a *row* (a small record with named fields), and `partition.event_date` picks one field. The tables have many more columns. These queries pick a few.
#
# ```sql
# SELECT snapshot_id, committed_at, operation, summary['total-records'] AS total_records
# FROM iceberg.open_lakehouse."events_enriched$snapshots"
# ORDER BY committed_at;
#
# SELECT partition.event_date AS event_date, record_count, file_count
# FROM iceberg.open_lakehouse."events_enriched$partitions"
# ORDER BY event_date;
#
# SELECT partition.event_date AS event_date, record_count, file_size_in_bytes
# FROM iceberg.open_lakehouse."events_enriched$files"
# ORDER BY event_date;
# ```
#
# Trino answers these from Iceberg's metadata files (the metadata file, manifest lists and manifests), without opening a single Parquet data file.

# %% [markdown]
# **Or run it from here.** The snapshots: before notebook 03 there is one, the `append` that created the table with 1,200 rows. After notebook 03 there are three (more if you've changed the table yourself).

# %%
snapshots = trino_sql("""
    SELECT snapshot_id, committed_at, operation, summary['total-records'] AS total_records
    FROM iceberg.open_lakehouse."events_enriched$snapshots"
    ORDER BY committed_at
""")
snapshots

# %% [markdown]
# The partitions: one row per day, seven in all, with the number of rows and data files in each.

# %%
partitions = trino_sql("""
    SELECT partition.event_date AS event_date, record_count, file_count
    FROM iceberg.open_lakehouse."events_enriched$partitions"
    ORDER BY event_date
""")
partitions

# %% [markdown]
# The data files of the current snapshot: before notebook 03 you'll typically see seven, one per day.

# %%
files = trino_sql("""
    SELECT partition.event_date AS event_date, record_count, file_size_in_bytes
    FROM iceberg.open_lakehouse."events_enriched$files"
    ORDER BY event_date
""")
files

# %% [markdown]
# The metadata tables are only useful if they tell the truth. The next cell checks them against the table itself.

# %%
first_snapshot = snapshots.iloc[0]
assert first_snapshot["operation"] == "append", f"Expected the first snapshot to be an append, got {first_snapshot['operation']}"
assert int(first_snapshot["total_records"]) == 1200, (
    f"Expected the first snapshot to hold 1,200 rows, got {first_snapshot['total_records']}"
)
assert len(partitions) == 7, f"Expected 7 partitions (one per day), got {len(partitions)}"
assert int(partitions["record_count"].sum()) == trino_events, "The partition row counts don't add up to COUNT(*)"
assert int(files["record_count"].sum()) == trino_events, "The file row counts don't add up to COUNT(*)"
assert len(files) == int(partitions["file_count"].sum()), "$files and $partitions disagree on the number of files"
print(
    f"{len(snapshots)} snapshot(s), {len(partitions)} partitions and {len(files)} data files, "
    f"holding {trino_events:,} rows in total."
)

# %% [markdown]
# > ✅ **Checkpoint** — The first snapshot is an `append` of **1,200** rows. The table has **7** partitions, one per day, and the row counts in `$partitions` and in `$files` both add up to the table's `COUNT(*)`.
#
# > 🔍 **Look under the hood** — In CloudBeaver, add `file_path` to the `$files` query and run it again. Each path is a real object in storage: open the storage console at **http://localhost:9001/rustfs/console/** (account `lab-admin`, key `lab-password-123`), click the bucket **warehouse**, then `open_lakehouse/` → `events_enriched/` → `data/`, and find the same files in their `event_date=…` folders.
# >
# > Trino also keeps a list of the queries it ran recently. Open the Trino web page at **http://localhost:8080** (if it asks you to log in, type any name; there is no password). The queries sent from this notebook show the user `lab`, and you can click one to see how long it took and how much data it read.

# %% [markdown]
# ### ✍️ Your turn: the top 3 products by revenue
#
# Which three products brought in the most revenue? Write a Trino query that returns the 3 `product_id`s with the highest total `gross_revenue`, biggest first. Try it in CloudBeaver first, then run it here with `trino_sql(...)` and store the result in a variable called **`top3`**.
#
# Either is fine: the DataFrame that `trino_sql` returns (it needs a `product_id` column), or a Python list of the ids in order, such as `["p01", "p02", "p03"]`.
#
# <details><summary>💡 Hint</summary>
#
# Start from the region and channel query in section 5: group by `product_id` instead, and keep only the revenue column. `ORDER BY ... DESC` puts the biggest first, and `LIMIT 3` keeps the top three. Use the three-part table name, and leave out the `;` inside `trino_sql(...)`.
#
# </details>

# %% tags=["solution"]
top3 = trino_sql("""
    SELECT product_id, SUM(gross_revenue) AS revenue
    FROM iceberg.open_lakehouse.events_enriched
    GROUP BY product_id
    ORDER BY revenue DESC
    LIMIT 3
""")
top3

# %%
expected_top3 = [
    row["product_id"]
    for row in spark.table(EVENT_TABLE)
    .groupBy("product_id").agg(F.sum("gross_revenue").alias("revenue"))
    .orderBy(F.desc("revenue"), "product_id")
    .limit(3)
    .collect()
]
answer = globals().get("top3")
try:
    if hasattr(answer, "columns") and "product_id" in answer.columns:  # a DataFrame: keep the ids, in order
        if hasattr(answer, "collect"):  # a Spark DataFrame
            answer = [row["product_id"] for row in answer.select("product_id").collect()]
        else:  # a pandas DataFrame, as trino_sql returns
            answer = answer["product_id"].tolist()
    elif isinstance(answer, tuple):
        answer = list(answer)
except Exception:
    pass  # leave the answer as it is; check() will say what it expected
check("top3", answer, expected_top3)

# %% [markdown]
# ## Finish
#
# What you did:
# - Queried your Iceberg table from a second engine, Trino, with no export and no copy, and checked that Trino and Spark agree.
# - Ran SQL in the CloudBeaver editor: counts, `GROUP BY` summaries and `count_if`.
# - Looked at the table's snapshots, partitions and data files through Trino's `$` metadata tables.
#
# **Next:** open `03_changing_data_and_history.ipynb`. There you change the table with `MERGE`, new columns and `UPDATE`, then travel back in time to its first snapshot.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
