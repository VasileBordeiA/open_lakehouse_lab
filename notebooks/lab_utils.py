"""Shared helpers for the lakehouse lab notebooks.

Every notebook starts with:

    from lab_utils import *

so the names listed in ``__all__`` below are available without any extra imports
(including ``F``, short for ``pyspark.sql.functions``).
"""
import os
from pathlib import Path

import pandas as pd
import trino
from pyspark.sql import DataFrame, SparkSession
from pyspark.sql import functions as F

__all__ = [
    "F",
    "SHARED_TABLE", "LAB_DB", "EVENT_TABLE",
    "DATA_DIR", "EVENTS_GLOB", "CORRECTIONS_GLOB", "EVENT_SCHEMA",
    "get_spark", "clean_events", "enrich_events",
    "table_exists", "column_exists", "require_table", "LabPrerequisiteError",
    "get_initial_snapshot", "trino_sql", "check",
]

# ---------------------------------------------------------------------------
# Names and locations
# ---------------------------------------------------------------------------

SHARED_TABLE = "workshop_shared.products"        # the governed products table
LAB_DB = "open_lakehouse"                        # the database you create in this lab
EVENT_TABLE = "open_lakehouse.events_enriched"   # the table you build in notebook 01

DATA_DIR = Path(os.environ.get("LAB_DATA_DIR", "/lab/data"))
EVENTS_GLOB = str(DATA_DIR / "events" / "events_part_*.json")
CORRECTIONS_GLOB = str(DATA_DIR / "corrections" / "corrections.json")

# The raw JSON files store numbers as text, so everything starts as a string
# and clean_events() converts it to proper types.
EVENT_SCHEMA = """
    event_id STRING,
    event_ts STRING,
    customer_id STRING,
    session_id STRING,
    event_type STRING,
    product_id STRING,
    quantity STRING,
    price STRING,
    device STRING,
    channel STRING,
    region STRING,
    latency_ms STRING,
    attributes STRUCT<
        referrer: STRING,
        campaign: STRING,
        browser_language: STRING,
        is_bot: BOOLEAN,
        is_test: BOOLEAN
    >
"""

# Trino is reached over the Docker network, so these are the in-network values
# (not the port published on your own computer).
_TRINO_HOST = os.environ.get("TRINO_HOST", "trino")
_TRINO_PORT = int(os.environ.get("TRINO_INTERNAL_PORT", "8080"))


# ---------------------------------------------------------------------------
# Spark
# ---------------------------------------------------------------------------

def get_spark() -> SparkSession:
    """Return the Spark session for this lab (creating it the first time).

    The Iceberg catalog is already configured by the lab's Spark settings,
    so there is nothing else to set up here.
    """
    spark = SparkSession.builder.appName("open-lakehouse-lab").getOrCreate()
    spark.conf.set("spark.sql.session.timeZone", "UTC")
    spark.sparkContext.setLogLevel("WARN")
    return spark


def clean_events(frame: DataFrame) -> DataFrame:
    """Turn raw events into clean, typed events.

    Converts the text columns to real types, drops rows that are unusable
    (missing ids or timestamp, negative or zero numbers, bot and test traffic),
    adds ``event_date`` and ``gross_revenue`` (only purchases earn revenue),
    and flattens the nested ``attributes`` column.
    """
    typed = (
        frame
        .withColumn("event_ts", F.to_timestamp("event_ts", "yyyy-MM-dd'T'HH:mm:ssX").cast("timestamp_ntz"))
        .withColumn("quantity", F.col("quantity").cast("int"))
        .withColumn("price", F.col("price").cast("decimal(10,2)"))
        .withColumn("latency_ms", F.col("latency_ms").cast("double"))
    )
    valid = typed.filter(
        F.col("event_id").isNotNull()
        & F.col("session_id").isNotNull()
        & F.col("event_ts").isNotNull()
        & (F.col("quantity") > 0)
        & (F.col("price") >= 0)
        & (F.col("latency_ms") >= 0)
        & ~F.coalesce(F.col("attributes.is_bot"), F.lit(False))
        & ~F.coalesce(F.col("attributes.is_test"), F.lit(False))
    )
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


def enrich_events(frame: DataFrame, products: DataFrame) -> DataFrame:
    """Clean the raw events, then add the product columns (name, category, family)."""
    return clean_events(frame).join(products, "product_id", "left")


# ---------------------------------------------------------------------------
# Checking that earlier steps were done
# ---------------------------------------------------------------------------

def _full_name(name: str) -> str:
    """Add the ``iceberg.`` catalog prefix when a table name has only two parts."""
    return f"iceberg.{name}" if len(name.split(".")) == 2 else name


def table_exists(spark: SparkSession, name: str) -> bool:
    """True if the table exists, for example ``table_exists(spark, EVENT_TABLE)``."""
    # A missing table or database gives False. Real problems (for example the
    # catalog being down) are not hidden: they raise, so you see the true cause.
    return spark.catalog.tableExists(_full_name(name))


def column_exists(spark: SparkSession, table: str, column: str) -> bool:
    """True if the table has this column (upper or lower case does not matter)."""
    full_name = _full_name(table)
    spark.sql(f"REFRESH TABLE {full_name}")  # pick up columns added a moment ago
    return column.lower() in [c.lower() for c in spark.table(full_name).columns]


class LabPrerequisiteError(Exception):
    """Raised when a notebook needs something an earlier notebook should have created."""


def require_table(spark: SparkSession, name: str, notebook: str) -> None:
    """Stop with a friendly message if a table from an earlier notebook is missing."""
    if not table_exists(spark, name):
        raise LabPrerequisiteError(
            f"This step needs the table {_full_name(name)}, which doesn't exist yet. "
            f"Open and run {notebook} first, then come back here."
        )


def get_initial_snapshot(spark: SparkSession, table: str) -> int:
    """Return the id of the first snapshot ever committed to an Iceberg table."""
    row = spark.sql(
        f"SELECT snapshot_id FROM {_full_name(table)}.snapshots "
        "ORDER BY committed_at, snapshot_id LIMIT 1"
    ).first()
    return row["snapshot_id"]


# ---------------------------------------------------------------------------
# Trino and self-checks
# ---------------------------------------------------------------------------

def trino_sql(sql: str) -> pd.DataFrame:
    """Run a SQL statement in Trino and return the result as a pandas DataFrame.

    Statements that return no rows (like CREATE SCHEMA) give an empty DataFrame.
    """
    connection = trino.dbapi.connect(host=_TRINO_HOST, port=_TRINO_PORT, user="lab", catalog="iceberg")
    try:
        cursor = connection.cursor()
        cursor.execute(sql)
        rows = cursor.fetchall()
        if cursor.description is None:
            return pd.DataFrame()
        return pd.DataFrame(rows, columns=[column[0] for column in cursor.description])
    finally:
        connection.close()


def check(label: str, actual, expected) -> None:
    """Compare your answer with the expected one and print a friendly result.

    Prints a ✅ line when they match, or a "❌ Not yet" line saying what was
    expected. It only prints (it returns nothing) and it never raises, so a
    wrong or missing answer does not stop the notebook.
    """
    if actual is None:
        print(f"❌ Not yet — {label}: no answer yet")
        return
    try:
        matches = bool(actual == expected)
    except Exception:  # e.g. comparing arrays; show it as "not yet" rather than failing
        matches = False
    if matches:
        print(f"✅ {label}: {actual}")
    else:
        print(f"❌ Not yet — {label}: expected {expected}, got {actual}")
