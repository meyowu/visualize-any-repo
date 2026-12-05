package wavelet.etl

import org.apache.spark.sql.SparkSession
import wavelet.etl.schema.Events

object Ingest {
  def main(args: Array[String]): Unit = {
    val spark = SparkSession.builder.appName("ingest").getOrCreate()
    val raw = spark.read.json("s3a://wavelet-events/landing/")
    Events.clean(raw).write.mode("append").saveAsTable("raw.events")
  }
}
