export interface Shipment {
  id: string;
  status: string;
}

export async function listShipments(): Promise<Shipment[]> {
  const res = await fetch("/api/shipments");
  return res.json();
}
