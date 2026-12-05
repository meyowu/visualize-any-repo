import os

import requests

CARRIER_URL = os.environ.get("CARRIER_URL", "")
GATEWAY_URL = os.environ.get("GATEWAY_URL", "http://gateway:8080")


def poll_carriers():
    feed = requests.get(CARRIER_URL + "/v2/positions", timeout=10).json()
    for item in feed:
        requests.post(GATEWAY_URL + "/api/pings", params={"id": item["id"]}, timeout=5)
