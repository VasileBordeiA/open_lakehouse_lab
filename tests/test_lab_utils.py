"""Tests for lab_utils: the shared helpers validated against the committed dataset.

Runs inside the jupyter container (`make test`).
"""
import pytest
from pyspark.sql import functions as F

from lab_utils import (
    EVENT_SCHEMA,
    EVENTS_GLOB,
    CORRECTIONS_GLOB,
    SHARED_TABLE,
    LabPrerequisiteError,
    table_exists,
    check,
    clean_events,
    enrich_events,
    require_table,
    trino_sql,
)


@pytest.fixture(scope="module")
def raw(spark):
    return spark.read.schema(EVENT_SCHEMA).json(EVENTS_GLOB)


@pytest.fixture(scope="module")
def products(spark):
    return spark.table(SHARED_TABLE)


@pytest.fixture(scope="module")
def enriched(raw, products):
    return enrich_events(raw, products)


def test_clean_counts(raw):
    assert raw.count() == 1212
    clean = clean_events(raw)
    assert clean.count() == 1200
    assert clean.select("event_id").distinct().count() == 1200


def test_clean_events_output_shape(raw):
    clean = clean_events(raw)
    types = {f.name: f.dataType.simpleString() for f in clean.schema.fields}
    assert types["event_ts"] == "timestamp_ntz"
    assert types["event_date"] == "date"
    assert types["quantity"] == "int"
    assert types["price"] == "decimal(10,2)"
    assert types["latency_ms"] == "double"
    assert types["gross_revenue"] == "decimal(12,2)"
    for flattened in ("referrer", "campaign", "browser_language"):
        assert types[flattened] == "string"
    assert "attributes" not in types


def test_gross_revenue_is_purchase_only(raw):
    clean = clean_events(raw)
    other = clean.filter(F.col("event_type") != "purchase")
    assert other.agg(F.sum("gross_revenue")).first()[0] == 0
    purchases = clean.filter(F.col("event_type") == "purchase")
    assert purchases.count() > 0
    assert purchases.filter(
        F.col("gross_revenue") != F.col("quantity") * F.col("price")
    ).count() == 0
    assert purchases.filter(F.col("gross_revenue") <= 0).count() == 0


def test_enrich_no_missing_category(enriched):
    assert enriched.count() == 1200
    assert enriched.filter(F.col("category").isNull()).count() == 0


def test_corrections_split(spark, products, enriched):
    corrections = enrich_events(spark.read.schema(EVENT_SCHEMA).json(CORRECTIONS_GLOB), products)
    assert corrections.count() == 15
    clean_ids = enriched.select("event_id")
    assert corrections.join(clean_ids, "event_id", "left_semi").count() == 8
    assert corrections.join(clean_ids, "event_id", "left_anti").count() == 7


def test_ml_split_has_both_labels(enriched):
    browsing = enriched.filter(F.col("event_type").isin("page_view", "search", "add_to_cart"))
    features = browsing.groupBy("session_id").agg(
        F.count("*").alias("number_of_events"),
        F.sum(F.when(F.col("event_type") == "page_view", 1).otherwise(0)).alias("page_views"),
        F.sum(F.when(F.col("event_type") == "search", 1).otherwise(0)).alias("searches"),
        F.sum(F.when(F.col("event_type") == "add_to_cart", 1).otherwise(0)).alias("adds_to_cart"),
        F.avg("latency_ms").alias("avg_latency_ms"),
        F.first("region").alias("region"),
        F.first("device").alias("device"),
        F.first("channel").alias("channel"),
    )
    labels = enriched.groupBy("session_id").agg(
        F.max(F.when(F.col("event_type") == "purchase", 1.0).otherwise(0.0)).alias("label")
    )
    training_data = features.join(labels, "session_id")
    assert training_data.count() == 300

    fold = F.pmod(F.xxhash64("session_id"), F.lit(5))
    test_part = training_data.filter(fold == 0)
    train_part = training_data.filter(fold != 0)
    for name, part in [("test", test_part), ("train", train_part)]:
        found = {row["label"] for row in part.select("label").distinct().collect()}
        assert found == {0.0, 1.0}, f"{name} split only has labels {found}"


def test_require_table_names_notebook(spark):
    with pytest.raises(LabPrerequisiteError) as err:
        require_table(spark, "open_lakehouse.does_not_exist", "01_iceberg_with_spark.ipynb")
    assert "01_iceberg_with_spark.ipynb" in str(err.value)
    assert "iceberg.open_lakehouse.does_not_exist" in str(err.value)


def test_table_exists_false_for_missing_namespace_and_table(spark):
    assert table_exists(spark, "no_such_namespace.no_such_table") is False
    assert table_exists(spark, "workshop_shared.no_such_table") is False
    assert table_exists(spark, SHARED_TABLE) is True


# check() only prints feedback and returns None, so a notebook check cell shows
# just the ✅/❌ line (no stray True/False output). It never raises.

def test_check_correct_prints_tick(capsys):
    assert check("x", 3, 3) is None
    assert capsys.readouterr().out == "✅ x: 3\n"


def test_check_mismatch_prints_not_yet(capsys):
    assert check("x", 2, 3) is None
    assert capsys.readouterr().out == "❌ Not yet — x: expected 3, got 2\n"


def test_check_no_answer_prints_not_yet(capsys):
    assert check("x", None, 3) is None
    assert capsys.readouterr().out == "❌ Not yet — x: no answer yet\n"


def test_check_uncomparable_answer_does_not_raise(capsys):
    class Uncomparable:
        def __eq__(self, other):
            raise ValueError("cannot compare")

        def __repr__(self):
            return "Uncomparable()"

    assert check("x", Uncomparable(), 3) is None
    assert capsys.readouterr().out == "❌ Not yet — x: expected 3, got Uncomparable()\n"


def test_trino_sql_roundtrip():
    assert trino_sql("SELECT 1 AS one")["one"][0] == 1
