CREATE TABLE shipments (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL
);

CREATE TABLE pings (
  shipment_id TEXT REFERENCES shipments (id),
  seen_at TIMESTAMPTZ DEFAULT now()
);
