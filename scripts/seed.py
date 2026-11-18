"""Prepare the lab: create the `warehouse` bucket and the shared products table.

Runs once in the `seed` container on every `docker compose up`. Safe to re-run:
it only creates what is missing and only loads products into an empty table.
"""
import os
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

S3_ENDPOINT = "http://storage:9000"
BUCKET = "warehouse"
NAMESPACE = "workshop_shared"
TABLE = f"{NAMESPACE}.products"
PRODUCTS_FILE = Path(os.environ.get("LAB_DATA_DIR", "/lab/data")) / "products" / "products.json"
PRODUCT_SCHEMA = "product_id STRING, product_name STRING, category STRING, product_family STRING"


def ensure_bucket(name: str = BUCKET) -> None:
    s3 = boto3.client("s3", endpoint_url=S3_ENDPOINT)
    try:
        s3.head_bucket(Bucket=name)
    except ClientError as err:
        if err.response["Error"]["Code"] not in ("404", "NoSuchBucket"):
            raise
        s3.create_bucket(Bucket=name)
        print(f"seed: created bucket '{name}'")


def seed_products(spark) -> int:
    spark.sql(f"CREATE NAMESPACE IF NOT EXISTS {NAMESPACE}")
    spark.sql(f"CREATE TABLE IF NOT EXISTS {TABLE} ({PRODUCT_SCHEMA}) USING iceberg")
    if spark.table(TABLE).isEmpty():
        spark.read.schema(PRODUCT_SCHEMA).json(str(PRODUCTS_FILE)).writeTo(TABLE).append()
        print(f"seed: loaded {PRODUCTS_FILE} into {TABLE}")
    return spark.table(TABLE).count()


def main() -> None:
    from pyspark.sql import SparkSession

    ensure_bucket()
    spark = SparkSession.builder.appName("seed").getOrCreate()
    spark.sparkContext.setLogLevel("ERROR")
    try:
        count = seed_products(spark)
    finally:
        spark.stop()
    print(f"seed: bucket '{BUCKET}' ready, {TABLE} has {count} rows")


if __name__ == "__main__":
    main()
