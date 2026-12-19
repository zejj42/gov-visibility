"""Small helper for the Knesset's official open data (OData): https://knesset.gov.il/Odata/ParliamentInfo.svc

Requests are paced (a short pause between them) and back off for longer when the server
signals it is busy, so the daily job stays a polite, low-rate reader.
"""
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://knesset.gov.il/Odata/ParliamentInfo.svc"
HEADERS = {"User-Agent": "gov-visibility (open-data reader; github.com/zejj42/gov-visibility)", "Accept": "application/json"}
MIN_INTERVAL = 0.35          # seconds between requests
BACKOFF = [10, 30, 60, 120, 240]  # waits after "busy" answers (e.g. 429, 481, 503)

_lock = threading.Lock()
_last = [0.0]


def _pace():
    with _lock:
        wait = _last[0] + MIN_INTERVAL - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.monotonic()


def _open(url):
    for attempt in range(len(BACKOFF) + 1):
        _pace()
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            if attempt == len(BACKOFF):
                raise
            code = getattr(e, "code", None)
            retry_after = getattr(e, "headers", None) and e.headers.get("Retry-After")
            wait = int(retry_after) if retry_after and str(retry_after).isdigit() else BACKOFF[attempt]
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
