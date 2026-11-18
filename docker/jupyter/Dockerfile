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

# constraints.txt pins every indirect dependency too (pip freeze of the tested image),
# so a build weeks later installs the same packages. See README, "For maintainers".
COPY requirements.txt constraints.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements.txt -c /tmp/constraints.txt

COPY spark-defaults.conf log4j2.properties ${SPARK_HOME}/conf/

RUN useradd --create-home --uid 1000 --shell /bin/bash lab \
    && mkdir -p /lab/notebooks /lab/solutions /lab/data \
    && chown -R lab:lab /lab

ENV PYTHONPATH=/lab/notebooks \
    LAB_DATA_DIR=/lab/data

USER lab
WORKDIR /lab
EXPOSE 8888

# No token: the port is published on 127.0.0.1 only. --ip=0.0.0.0 lets Docker's port mapping
# reach the server, but would also switch off Jupyter's Host-header check, so
# allow_remote_access=False turns it back on: only Host localhost or 127.0.0.1 is served,
# which stops web pages from reaching the server through DNS rebinding.
# preferred_dir opens the file browser in notebooks/, one of the folders saved on the host.
CMD ["jupyter", "lab", "--ip=0.0.0.0", "--no-browser", \
     "--ServerApp.root_dir=/lab", "--FileContentsManager.preferred_dir=notebooks", \
     "--ServerApp.allow_remote_access=False", "--IdentityProvider.token="]
