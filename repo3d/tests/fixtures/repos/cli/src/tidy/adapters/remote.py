import os

import requests


def push(notes):
    url = os.environ["TIDY_SYNC_URL"]
    payload = [{"text": n.text, "tags": n.tags} for n in notes]
    requests.post(url + "/notes", json=payload, timeout=10).raise_for_status()
