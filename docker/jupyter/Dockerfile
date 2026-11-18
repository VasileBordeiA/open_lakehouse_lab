ARG PYTHON_BASE_IMAGE
FROM ${PYTHON_BASE_IMAGE}

ARG SPARK_VERSION
ARG ICEBERG_VERSION

RUN apt-get update \
    && apt-get install -y --no-install-recommends openjdk-17-jre-headless curl \
    && rm -rf /var/lib/apt/lists/*

# PySpark ships a full Spark distribution; expose it at a stable path.
RUN pip install --no-cache-dir "pyspark==${SPARK_VERSION}" \
    && ln -s "$(python -c 'import os, pyspark; print(os.path.dirname(pyspark.__file__))')" /opt/spark
ENV SPARK_HOME=/opt/spark

# Iceberg jars are baked in, so no internet is needed at runtime.
RUN maven=https://repo1.maven.org/maven2/org/apache/iceberg \
    && curl -fsSL -o "${SPARK_HOME}/jars/iceberg-spark-runtime-3.5_2.12-${ICEBERG_VERSION}.jar" \
        "${maven}/iceberg-spark-runtime-3.5_2.12/${ICEBERG_VERSION}/iceberg-spark-runtime-3.5_2.12-${ICEBERG_VERSION}.jar" \
    && curl -fsSL -o "${SPARK_HOME}/jars/iceberg-aws-bundle-${ICEBERG_VERSION}.jar" \
        "${maven}/iceberg-aws-bundle/${ICEBERG_VERSION}/iceberg-aws-bundle-${ICEBERG_VERSION}.jar"

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

COPY spark-defaults.conf ${SPARK_HOME}/conf/spark-defaults.conf

RUN useradd --create-home --uid 1000 --shell /bin/bash lab \
    && mkdir -p /lab/notebooks /lab/solutions /lab/data \
    && chown -R lab:lab /lab

ENV PYTHONPATH=/lab/notebooks \
    LAB_DATA_DIR=/lab/data

USER lab
WORKDIR /lab
EXPOSE 8888

CMD ["jupyter", "lab", "--ip=0.0.0.0", "--no-browser", "--ServerApp.root_dir=/lab", "--IdentityProvider.token="]
