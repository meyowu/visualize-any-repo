select
  event_id,
  device_id,
  amplitude
from raw.events
where amplitude is not null
