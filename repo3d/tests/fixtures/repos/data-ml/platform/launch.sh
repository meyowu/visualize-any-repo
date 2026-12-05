#!/usr/bin/env bash
set -euo pipefail
. ./platform/env.sh

spark-submit --class wavelet.etl.Ingest --master "$SPARK_MASTER" spark.jar
(cd warehouse && dbt build)
