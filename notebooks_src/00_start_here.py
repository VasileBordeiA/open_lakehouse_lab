# %% [markdown]
# # 00 · Start here
#
# Welcome! In this course you build a small **lakehouse** on your own computer, then take one dataset all the way from raw files to SQL analytics and a machine-learning model. This first notebook is a short tour: what a lakehouse is, which services are running, and a health check to make sure everything works.
#
# **What you'll learn**
# - What a lakehouse is, and why it keeps storage, catalog and compute apart
# - Which services make up this lab, and the web page for each one
# - How to check that every service is healthy
# - How to create your own database and see it from two different engines
#
# **Time:** ~20 minutes
#
# **Before you start:** nothing — start here. You only need the lab running (`docker compose up -d --build`, as described in the README).
#
# **How to use a notebook.** A notebook is a list of cells. Text cells, like this one, explain things. Code cells run Python. Click a code cell and press **Shift+Enter** to run it and move to the next cell. Always run the cells in order, from top to bottom. While a cell is running it shows `[*]` on its left, and when it finishes a number appears there instead.

# %% [markdown]
# Run the first code cell. It loads the lab's helper functions from `lab_utils.py` (a Python file in this folder) and starts **Spark**, the data-processing engine you'll use from Python. Starting Spark takes 10–30 seconds.

# %%
from lab_utils import *

spark = get_spark()
print(f"Ready — Spark {spark.version} is running.")

# %% [markdown]
# ## 1. A lakehouse on your laptop
#
# ### What is a lakehouse?
#
# For decades, companies kept their analytics data in a **data warehouse**: a database built for reports and dashboards. Data is cleaned before it goes in (a process called ETL: extract, transform, load), stored in the warehouse's own internal format, and queried with SQL. Warehouses are reliable and fast, but storage in them is expensive, and the data can only be used through that one product.
#
# Around 2010, **data lakes** became popular. The idea: put every file (raw JSON, CSV, logs, images) into cheap storage and decide later how to use it. Lakes are cheap and flexible, and many tools can read the files. But a folder of files is not a table. There are no transactions, so a reader can see a half-written result. There is no reliable schema, and changing a single row means rewriting files by hand. Many lakes turned into messy "data swamps".
#
# A **lakehouse** combines the two. The data stays as open files in cheap storage, like a lake. A **table format** adds a layer of small metadata files on top, so the files behave like proper warehouse tables: with a schema, safe concurrent writes, row-level updates and a history of every change. Reporting, data engineering and machine learning can then all work on the *same* copy of the data.
#
# The word **open** matters too. The files use open formats (Apache Parquet for the data, Apache Iceberg for the tables), so no single product owns your data. Any engine that understands Iceberg can read and write the tables, and in this lab you'll use two different engines on the same table.
#
# A lakehouse has three separate layers:
#
# | Layer | Its job | In this lab |
# |---|---|---|
# | **Storage** | Holds the files: the data itself, plus the table format's metadata files | Object storage, bucket `warehouse` |
# | **Catalog** | The directory of tables: which tables exist, and where each table's current metadata file is | Iceberg REST catalog |
# | **Compute** | The engines that run your queries and jobs | Spark (from Python) and Trino (SQL) |
#
# The catalog in this lab is an **Iceberg REST catalog**. *REST* is a common style of web API: programs talk to the service by sending ordinary HTTP requests, the same kind your browser sends. So you can even open the catalog in a browser.
#
# **Object storage** is a service that keeps files (called *objects*) in containers called **buckets**, and is used over HTTP. Amazon S3 is the best-known example, and many other products speak the same "S3 API". This lab runs one on your computer.
#
# Because the layers are separate, you can add another engine without copying the data. That is the central idea of this course: *one copy of the data, many engines*.

# %% [markdown]
# ### How the pieces fit together
#
# Each box below is a service (a container) started by Docker Compose. The numbers are the ports each service uses on your computer. The table after the diagram lists the pages you can open in a browser.
#
# ```text
#                        you, in a web browser
#                  ┌───────────────┴───────────────┐
#                  ▼                               ▼
#           ┌─────────────┐                 ┌─────────────┐
#           │ JupyterLab  │                 │ CloudBeaver │
#           │ :8888       │                 │ :8978       │
#           └──────┬──────┘                 └──────┬──────┘
#                  ▼                               ▼
#           ┌─────────────┐                 ┌─────────────┐
# COMPUTE   │ Spark       │                 │ Trino       │
#           │ in Jupyter  │                 │ :8080       │
#           └──┬───────┬──┘                 └──┬───────┬──┘
#              │       │                       │       │
#              │       └───────────┬───────────┘       │
#              │                   ▼                   │
#              │      ┌─────────────────────────┐      │
# CATALOG      │      │ Iceberg REST catalog    │      │
#              │      │ :8181                   │      │
#              │      └────────────┬────────────┘      │
#              │                   │                   │
#              └───────────────────┼───────────────────┘
#                                  ▼
#              ┌───────────────────────────────────────┐
# STORAGE      │ Object storage                        │
#              │ S3 API :9000 · web console :9001      │
#              │ bucket "warehouse": data + metadata   │
#              └───────────────────────────────────────┘
# ```
#
# Spark and Trino never talk to each other. To use a table, each engine first asks the catalog *"where is this table?"*. The catalog answers with the table's current metadata file. The engine then reads (or writes) the data files directly in object storage. The catalog uses storage too: it keeps each table's metadata files there. So when Spark writes a table, Trino can query it a second later, because both follow the same pointer to the same files.

# %% [markdown]
# ### The services and their web pages
#
# Open each link in a new browser tab to see that it's running. Nothing here needs changing.
#
# | Service | What it does | Open it |
# |---|---|---|
# | **JupyterLab** | Where you are now: notebooks that run Python and Spark | http://localhost:8888 |
# | **Spark** | Processing engine, used from Python. It runs inside the JupyterLab container, so it has no page of its own here | — |
# | **Trino** | A fast SQL engine: you send it SQL, it reads the table files and returns results | http://localhost:8080 (shows the queries Trino has run; if it asks you to log in, type any name, there is no password) |
# | **CloudBeaver** | A SQL editor in the browser, already connected to Trino (connection **Lakehouse (Trino)**) | http://localhost:8978 |
# | **Iceberg REST catalog** | The catalog: keeps the list of tables and a pointer to each table's current metadata file | http://localhost:8181/v1/namespaces (plain JSON) |
# | **Object storage** | S3-compatible storage holding every file of every table | http://localhost:9001/rustfs/console/ (account `lab-admin`, key `lab-password-123`) |
#
# These passwords are for this local lab only. Every service listens only on your own computer (`localhost`).

# %% [markdown]
# ### Health check
#
# The next cells check each layer in turn. If one fails, the most common reason is that a service is still starting: wait a minute and run the cell again. If it keeps failing, see *Troubleshooting* in the README.
#
# First: can Spark reach the catalog? `spark.sql(...)` runs a SQL statement in Spark, and `.show()` prints the result as a small table. `SHOW NAMESPACES` asks the catalog for its **namespaces**: named groups of tables, like folders. (Spark says *namespace*, Trino says *schema*, and many tools say *database*. Here they all mean the same thing.) You should see `workshop_shared`, which the lab created for you.

# %%
spark.sql("SHOW NAMESPACES").show()

# %% [markdown]
# Second: does Trino answer? `trino_sql(...)` is a helper from `lab_utils`. It sends one SQL statement to Trino and returns the result as a small table (a *pandas DataFrame*; pandas is Python's best-known library for tables).
#
# The `assert` line is an automatic check. If the condition is false, the cell stops with the message after the comma. You'll see asserts at every checkpoint in this course: when a cell finishes without an error, its checks passed.

# %%
ping = trino_sql("SELECT 1 AS ok")
assert ping["ok"][0] == 1, "Trino did not answer. Wait a minute and run this cell again."
print("Trino is reachable.")

# %% [markdown]
# Third: is the shared data there? The lab loaded a small table of 12 products for you: `workshop_shared.products` (the name is stored in the variable `SHARED_TABLE`). Imagine it belongs to another team. You read it, but you never change it.
#
# `spark.table(...)` opens a table, and `.count()` counts its rows.

# %%
n_products = spark.table(SHARED_TABLE).count()
assert n_products == 12, f"Expected 12 products, got {n_products}"
print(f"Spark: {SHARED_TABLE} has {n_products} products.")

# %% [markdown]
# Now ask Trino about the same table. In Trino you always write the full three-part name, `catalog.schema.table`. In this lab the catalog is called `iceberg` in both engines. Spark uses `iceberg` by default, which is why the two-part name was enough above.

# %%
trino_products = int(trino_sql("SELECT COUNT(*) AS products FROM iceberg.workshop_shared.products")["products"][0])
assert trino_products == 12, f"Expected 12 products in Trino, got {trino_products}"
print(f"Trino: iceberg.{SHARED_TABLE} has {trino_products} products. Same table, same files, no copy.")

# %% [markdown]
# > ✅ **Checkpoint** — Spark reaches the catalog, Trino answers, and both engines see the **12** products in `iceberg.workshop_shared.products`.

# %% [markdown]
# ## 2. Create your own database
#
# Your own tables will live in a namespace of your own called `open_lakehouse` (stored in the variable `LAB_DB`), kept apart from the shared one. You'll create it with Trino, from the CloudBeaver SQL editor, and then check that Spark sees it straight away. The two engines agree because they share one catalog.
#
# In CloudBeaver:
#
# 1. Open **http://localhost:8978** in a new browser tab.
# 2. In the navigator on the left, click the connection **Lakehouse (Trino)** to select it.
# 3. Open a SQL editor for this connection with the **SQL** button in the top toolbar.
# 4. Paste the two statements below. Click anywhere in the first statement, then press **Ctrl+Enter** (**Cmd+Enter** on a Mac) or click the ▶ (*Execute SQL Statement*) button on the editor's left side. Only the statement under the cursor runs, and its result appears under the editor. Then do the same for the second one.
#
# ```sql
# CREATE SCHEMA IF NOT EXISTS iceberg.open_lakehouse;
#
# SHOW SCHEMAS FROM iceberg LIKE 'open_lakehouse';
# ```
#
# `iceberg.open_lakehouse` means *the schema `open_lakehouse` in the catalog `iceberg`*. `IF NOT EXISTS` makes the statement safe to repeat: if the schema is already there, nothing happens. The second statement should return one row, `open_lakehouse`.

# %% [markdown]
# **Or run it from here:** the cell below sends the same two statements to Trino. It's fine to run it even if you already did the CloudBeaver step.

# %%
trino_sql("CREATE SCHEMA IF NOT EXISTS iceberg.open_lakehouse")
trino_sql("SHOW SCHEMAS FROM iceberg LIKE 'open_lakehouse'")

# %% [markdown]
# Now switch engines. Spark had no part in creating the schema, yet it sees it straight away:

# %%
spark.sql("SHOW NAMESPACES").show()

found = spark.sql(f"SHOW NAMESPACES LIKE '{LAB_DB}'").count()
assert found == 1, f"Spark can't see {LAB_DB} yet. Run the 'Or run it from here' cell above, then this one again."
print(f"Spark sees {LAB_DB}, which you created with Trino.")

# %% [markdown]
# > ✅ **Checkpoint** — The namespace `open_lakehouse` exists. You created it with Trino and Spark saw it at once, with no copying or syncing, because both engines use the same catalog.
#
# > 🔍 **Look under the hood** — The catalog is a plain web service, so you can ask it questions yourself. Open http://localhost:8181/v1/namespaces in your browser: the JSON answer lists `workshop_shared` and `open_lakehouse`. This is exactly the question Spark and Trino just asked. http://localhost:8181/v1/namespaces/open_lakehouse shows where its tables will be stored: `s3://warehouse/open_lakehouse`.
# >
# > Then open the storage console at **http://localhost:9001/rustfs/console/** and log in with account `lab-admin` and key `lab-password-123`. Click the bucket **warehouse**. You'll see a `workshop_shared/` folder, but no `open_lakehouse/` folder yet. Object storage has no real folders: a "folder" is just the shared start of some file names, so it only appears once a file is written there. That happens in the next notebook. Meanwhile, click into `workshop_shared/` → `products/` for a preview: a `data/` folder and a `metadata/` folder, the two halves of every Iceberg table.

# %% [markdown]
# ### ✍️ Your turn: list the namespaces as a Python list
#
# `.show()` only prints a result. To use the result in Python, call `.collect()` instead. It returns a Python list of **Row** objects, and each row of `SHOW NAMESPACES` has one field, called `namespace`.
#
# Build a Python list with the name (a string) of every namespace Spark can see, and store it in a variable called **`namespaces`**. The order doesn't matter. If you see a namespace called `lab_test`, leave it out: it's left over from the lab's automatic tests.
#
# Write your code in the empty cell below, then run the cell after it to check your answer. ✅ means correct. ❌ *Not yet* means try again: it never stops the notebook, and the solution is in the `solutions/` folder if you get stuck.
#
# <details><summary>💡 Hint</summary>
#
# `rows = spark.sql("SHOW NAMESPACES").collect()` gives you the rows, and `rows[0].namespace` is the first name. A list comprehension builds the whole list in one line: `[row.namespace for row in rows if ...]`.
#
# </details>

# %% tags=["solution"]
rows = spark.sql("SHOW NAMESPACES").collect()
namespaces = [row.namespace for row in rows if row.namespace != "lab_test"]
print(namespaces)

# %%
answer = globals().get("namespaces")
if isinstance(answer, (list, tuple, set)):
    answer = sorted(answer, key=str)  # the order doesn't matter
check("namespaces", answer, ["open_lakehouse", "workshop_shared"])

# %% [markdown]
# ## Finish
#
# What you did:
# - Learned the three layers of a lakehouse (storage, catalog, compute) and which service plays each role in this lab.
# - Checked that every service is healthy, and that Spark and Trino both read the same shared products table.
# - Created the `open_lakehouse` namespace with Trino and saw it at once from Spark: one catalog, two engines.
#
# **Next:** open `01_iceberg_with_spark.ipynb`. There you load raw events with Spark, clean them, and write your first Iceberg table.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
