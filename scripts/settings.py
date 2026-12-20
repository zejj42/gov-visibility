"""All the knobs of the data refresh, in one place.

How often each kind of data is re-fetched depends on how often it can change:

  - The current Knesset and government (bills, stages, sponsors, laws, ministers):
    change every day, so they are fetched on every run.
  - Earlier Knessets (24th, 25th): closed. Their bill lists are only re-checked weekly,
    in case of a rare correction.
  - The first agenda date of an earlier-Knesset bill: never changes, so it is fetched
    once per bill and kept forever.
  - Names of Knesset members: almost never change; re-checked weekly.

Runs happen twice a day, in Israel time (see RUN_TIMES). The schedule itself is set in
.github/workflows/daily.yml (cron + time zone); keep the two in step.
"""
import os

# Which government and Knesset the site follows.
GOVERNMENT = 38
KNESSET = 26
EARLIER_KNESSETS = [24, 25]  # searched for re-proposed bills

# Refresh intervals, in days. 0 = every run; None = fetch once, keep forever.
REFRESH_DAYS = {
    "current_knesset": 0,
    "earlier_knesset_bill_lists": 7,
    "earlier_bill_first_dates": None,
    "member_names": 7,
}

# Schedule of the automatic runs (the workflow file is the source of truth; keep in step).
TIMEZONE = "Asia/Jerusalem"
RUN_TIMES = {
    "22:00": "after the Knesset's day: the day's sessions, votes and new bills",
    "06:00": "catches late-night Knesset sessions and votes that ran past 22:00",
}

# Politeness towards the Knesset open-data server (see knesset.py).
MIN_SECONDS_BETWEEN_REQUESTS = 0.35
BACKOFF_SECONDS = [10, 30, 60, 120, 240]

# Files.
ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
CACHE = os.path.join(DATA, "cache")
BILLS_JSON = os.path.join(DATA, "bills.json")
GOVERNMENT_JSON = os.path.join(DATA, "government.json")
UPDATED_JSON = os.path.join(DATA, "updated.json")

BILL_PAGE_URL = "https://main.knesset.gov.il/apps/legislation/main/bills/"
