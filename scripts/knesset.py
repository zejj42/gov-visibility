"""Client for the Knesset's official open data (OData): https://knesset.gov.il/Odata/ParliamentInfo.svc

Requests are paced and back off when the server is busy, so the refresh stays a polite,
low-rate reader. `request_count()` reports how many requests a run made.
"""
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from settings import BACKOFF_SECONDS, MIN_SECONDS_BETWEEN_REQUESTS

BASE = "https://knesset.gov.il/Odata/ParliamentInfo.svc"
HEADERS = {"User-Agent": "gov-visibility (open-data reader; github.com/zejj42/gov-visibility)", "Accept": "application/json"}

_lock = threading.Lock()
_last = [0.0]
_count = [0]


def request_count():
    return _count[0]


def _pace():
    with _lock:
        wait = _last[0] + MIN_SECONDS_BETWEEN_REQUESTS - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.monotonic()
        _count[0] += 1


def _open(url):
    for attempt in range(len(BACKOFF_SECONDS) + 1):
        _pace()
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            if attempt == len(BACKOFF_SECONDS):
                raise
            code = getattr(e, "code", None)
            retry_after = getattr(e, "headers", None) and e.headers.get("Retry-After")
            wait = int(retry_after) if retry_after and str(retry_after).isdigit() else BACKOFF_SECONDS[attempt]
            print(f"  server answered {code or e}; waiting {wait}s before retrying", flush=True)
            time.sleep(wait)


def get_all(entity, flt=None, order=None):
    """Read every row of an OData entity, 100 rows per page."""
    rows, skip = [], 0
    while True:
        q = {"$format": "json", "$skip": str(skip)}
        if flt:
            q["$filter"] = flt
        if order:
            q["$orderby"] = order
        page = _open(f"{BASE}/{entity}?" + urllib.parse.urlencode(q, quote_via=urllib.parse.quote))["value"]
        rows += page
        skip += len(page)
        if len(page) < 100:
            return rows
