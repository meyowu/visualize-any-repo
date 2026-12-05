package wavelet.etl.schema

import org.apache.spark.sql.DataFrame

object Events {
  def clean(df: DataFrame): DataFrame = df.na.drop(Seq("event_id"))
}
