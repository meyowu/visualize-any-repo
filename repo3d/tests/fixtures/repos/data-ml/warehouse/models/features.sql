select
  device_id,
  avg(amplitude) as mean_amplitude
from {{ ref('stg_events') }}
group by device_id
