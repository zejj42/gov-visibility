#!/usr/bin/env python3
"""Refresh all automatically-updated data. This is what the nightly GitHub Action runs.

    python3 scripts/update.py

Steps: bills of the current Knesset (data/bills.json), then the Knesset-based parts of the
government data (data/government.json), then the "last updated" stamp (data/updated.json)
shown in the site's footer. What is re-fetched when is set in settings.py.
"""
import json
from datetime import datetime
from zoneinfo import ZoneInfo

import bills
import government
from knesset import request_count
from settings import TIMEZONE, UPDATED_JSON


def main():
    bills.main()
    government.main()
    now = datetime.now(ZoneInfo(TIMEZONE))
    with open(UPDATED_JSON, "w", encoding="utf-8") as f:
        json.dump({"updatedAt": now.isoformat(timespec="minutes"), "timezone": TIMEZONE}, f)
    print(f"done: {request_count()} requests to the Knesset open data, updated {now:%d.%m.%Y %H:%M} ({TIMEZONE})", flush=True)


if __name__ == "__main__":
    main()
