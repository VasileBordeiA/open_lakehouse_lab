"""Stack smoke tests: storage, REST catalog, Spark and Trino see the same tables.

Runs inside the jupyter container (`make test-stack`).
"""
import boto3
import pytest
import trino

S3_ENDPOINT = "http://storage:9000"


def trino_rows(sql):
    conn = trino.dbapi.connect(host="trino", port=8080, user="lab", catalog="iceberg")
    try:
        cur = conn.cursor()
        cur.execute(sql)
        return cur.fetchall()
    finally:
        conn.close()


def test_bucket_exists():
    boto3.client("s3", endpoint_url=S3_ENDPOINT).head_bucket(Bucket="warehouse")


def test_products_seeded_spark(spark):
    assert spark.table("workshop_shared.products").count() == 12


def test_products_visible_in_trino():
    assert trino_rows("SELECT count(*) FROM iceberg.workshop_shared.products") == [[12]]


@pytest.fixture
def lab_test_table(spark):
    spark.sql("CREATE NAMESPACE IF NOT EXISTS iceberg.lab_test")
    spark.sql("DROP TABLE IF EXISTS iceberg.lab_test.t PURGE")
    yield "iceberg.lab_test.t"
    spark.sql("DROP TABLE IF EXISTS iceberg.lab_test.t PURGE")
    spark.sql("DROP NAMESPACE IF EXISTS iceberg.lab_test")


def test_spark_write_trino_read(spark, lab_test_table):
    spark.sql(f"CREATE TABLE {lab_test_table} (id INT, label STRING) USING iceberg")
    spark.sql(f"INSERT INTO {lab_test_table} VALUES (1, 'a'), (2, 'b'), (3, 'c')")
    assert trino_rows(f"SELECT count(*) FROM {lab_test_table}") == [[3]]

    trino_rows(f"INSERT INTO {lab_test_table} VALUES (4, 'd')")
    spark.sql(f"REFRESH TABLE {lab_test_table}")
    assert spark.table(lab_test_table).count() == 4
