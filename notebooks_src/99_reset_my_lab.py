# %% [markdown]
# # 99 · Reset my lab
#
# This notebook removes everything you built during the course, so you can do the course again from the start, or hand the lab to a colleague in a clean state.
#
# **What it does**
# - Drops your table `open_lakehouse.events_enriched` and, if it's still there, the scratch copy `open_lakehouse.events_scratch` from notebook 03, and deletes their files from storage
# - Drops your namespace `open_lakehouse`
# - Leaves the shared products table `workshop_shared.products` exactly as it is
#
# **Time:** ~2 minutes
#
# **Before you start:** nothing. You can run this notebook at any point, and running it twice in a row is fine.
#
# > **Warning** — This permanently deletes your work in `open_lakehouse`: the table, its whole snapshot history and all its files. There's no undo, and time travel can't help either, because the snapshots are deleted too. Your notebook files, including your answers to the exercises, are ordinary files in the lab folder, and they're not touched.

# %% [markdown]
# Run the setup cell. It loads the helpers and starts Spark.

# %%
from lab_utils import *

spark = get_spark()
print(f"Ready — Spark {spark.version} is running.")

# %% [markdown]
# ## 1. Drop your tables and your namespace
#
# `DROP TABLE` removes a table from the catalog, so no engine can find it any more. Adding **`PURGE`** also deletes the table's files from object storage: every data file and every metadata file, of every snapshot. Without `PURGE`, the catalog would forget the table, but its files could stay behind in the bucket, taking up space with nothing pointing to them. (You used `PURGE` on the scratch copy in notebook 03.)
#
# Once the tables are gone, `DROP NAMESPACE` removes the empty `open_lakehouse` namespace. A namespace can only be dropped when it's empty. If you created tables of your own in it, for example in CloudBeaver, the cell lists them and keeps the namespace, so nothing you made yourself disappears without you knowing.
#
# Each step checks first, so the cell reports what it dropped and what was already gone. If you run it again, it simply reports that everything is already absent.

# %%
lab_tables = [EVENT_TABLE, f"{LAB_DB}.events_scratch"]

for table in lab_tables:
    if table_exists(spark, table):
        spark.sql(f"DROP TABLE IF EXISTS {table} PURGE")
        print(f"Dropped {table} and deleted its files.")
    else:
        print(f"{table}: already absent.")

if spark.sql(f"SHOW NAMESPACES LIKE '{LAB_DB}'").count() == 0:
    print(f"Namespace {LAB_DB}: already absent.")
else:
    own_tables = [row["tableName"] for row in spark.sql(f"SHOW TABLES IN {LAB_DB}").collect()]
    if own_tables:
        print(f"Kept the namespace {LAB_DB}: it still holds tables you created yourself: {', '.join(own_tables)}.")
        print(f"To remove them too, run DROP TABLE {LAB_DB}.<name> PURGE for each one, then run this cell again.")
    else:
        spark.sql(f"DROP NAMESPACE IF EXISTS {LAB_DB}")
        print(f"Dropped the namespace {LAB_DB}.")

# %% [markdown]
# Check the result. Your tables are gone, and the shared products table, which belongs to "another team", still has all its rows.

# %%
assert not table_exists(spark, EVENT_TABLE), f"{EVENT_TABLE} still exists. Run the cell above again."
assert not table_exists(spark, f"{LAB_DB}.events_scratch"), f"{LAB_DB}.events_scratch still exists. Run the cell above again."
if spark.sql(f"SHOW NAMESPACES LIKE '{LAB_DB}'").count() > 0:
    assert spark.sql(f"SHOW TABLES IN {LAB_DB}").count() > 0, f"The namespace {LAB_DB} is empty but still there. Run the cell above again."

n_products = spark.table(SHARED_TABLE).count()
assert n_products == 12, f"Expected the shared products table to still have 12 products, got {n_products}"
print(f"Your tables are gone, and {SHARED_TABLE} still has {n_products} products.")

# %% [markdown]
# > ✅ **Checkpoint** — `open_lakehouse.events_enriched` and `open_lakehouse.events_scratch` no longer exist, and neither does the namespace `open_lakehouse` (unless it holds tables you created yourself). The shared table `workshop_shared.products` still has its **12** products.
#
# > 🔍 **Look under the hood** — Open http://localhost:8181/v1/namespaces: the catalog now lists only `workshop_shared`. Then open the storage console at **http://localhost:9001/rustfs/console/** (account `lab-admin`, key `lab-password-123`), click the bucket **warehouse** and click **Refresh**. The `open_lakehouse/` folder is gone, because `PURGE` deleted every file in it, and a "folder" in object storage only exists while some file's name starts with it. `workshop_shared/` is still there.

# %% [markdown]
# ## 2. Start again
#
# Open `00_start_here.ipynb` and work through the notebooks in order. Notebook 00 creates the `open_lakehouse` namespace again, and notebook 01 rebuilds the table from the raw files in `data/`, which the course never changes. So you get exactly the same numbers as the first time: 1,200 rows, then 1,207 after notebook 03.
#
# If CloudBeaver is open in your browser, its navigator may still show `open_lakehouse`: it remembers what it loaded earlier. In the navigator on the left, right-click the connection **Lakehouse (Trino)** and choose **Refresh** to load the current list of schemas.
#
# ### The full wipe: `docker compose down -v`
#
# This notebook resets only your own work. To reset the *whole* lab, as if you had just downloaded it, open a terminal in the lab folder (the folder with `docker-compose.yml`) and run:
#
# ```bash
# docker compose down -v
# docker compose up -d --build
# ```
#
# `docker compose down` stops and removes the lab's containers. The `-v` flag also deletes the lab's **volumes**: the storage space Docker keeps for the services, so that their data survives a restart. That includes the object storage, with every file of every table (the shared products table too), the catalog's list of tables, and CloudBeaver's workspace, where it keeps its settings and the **Lakehouse (Trino)** connection. `docker compose up -d --build` then starts a fresh lab: its seed step creates the bucket and the products table again, and CloudBeaver sets up the **Lakehouse (Trino)** connection again, exactly as on the first start.
#
# Even the full wipe leaves the files in the lab folder alone: the notebooks (with your answers), the solutions and the raw data stay on your computer. The SQL in your CloudBeaver editor tabs stays too, because your browser keeps it, not Docker.

# %% [markdown]
# ## Finish
#
# What this notebook did:
# - Dropped your tables with `PURGE`, so their files were deleted from storage, not just forgotten by the catalog.
# - Dropped the `open_lakehouse` namespace, and left the shared products table and its 12 products untouched.
# - Showed the full wipe, `docker compose down -v`, for a completely fresh lab.
#
# **Next:** open `00_start_here.ipynb` to start the course again.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
