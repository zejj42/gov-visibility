"""Small helper for the Knesset's official open data (OData): https://knesset.gov.il/Odata/ParliamentInfo.svc"""
import json
import time
import urllib.parse
import urllib.request

BASE = "https://knesset.gov.il/Odata/ParliamentInfo.svc"
HEADERS = {"User-Agent": "gov-visibility (open-data reader; github.com/zejj42/gov-visibility)", "Accept": "application/json"}


def _open(url, tries=4):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(2 * (attempt + 1))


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
