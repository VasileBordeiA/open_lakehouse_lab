"""Stack smoke tests: storage, REST catalog, Spark and Trino see the same tables.

Runs inside the jupyter container (`make test-stack`).
"""
import urllib.error
import urllib.request

import boto3
import pytest
import trino

S3_ENDPOINT = "http://storage:9000"
# This container's own Jupyter server. Its Host check reads only the Host header, not where
# the request comes from, so localhost with an explicit header exercises the same check as
# a browser on the host (which sends Host: localhost:<port>).
JUPYTER_KERNELS_URL = "http://localhost:8888/api/kernels"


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


def jupyter_status(host_header):
    request = urllib.request.Request(JUPYTER_KERNELS_URL, headers={"Host": host_header})
    try:
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


def test_jupyter_rejects_foreign_host_header():
    # DNS rebinding: a web page whose domain now resolves to 127.0.0.1 sends its own
    # domain as Host. The token-less server must refuse it, and still serve localhost.
    assert jupyter_status("evil.example") == 403
    assert jupyter_status("evil.example:8888") == 403
    assert jupyter_status("localhost:8888") == 200
    assert jupyter_status("127.0.0.1:8888") == 200
