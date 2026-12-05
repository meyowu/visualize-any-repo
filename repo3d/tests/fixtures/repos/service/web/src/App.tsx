import { useEffect, useState } from "react";
import { listShipments, Shipment } from "@api/client";

export function App() {
  const [rows, setRows] = useState<Shipment[]>([]);
  useEffect(() => {
    listShipments().then(setRows);
  }, []);
  return <ul>{rows.map((s) => <li key={s.id}>{s.status}</li>)}</ul>;
}
