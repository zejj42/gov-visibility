"""Small JSON caches in data/cache/, so data that rarely or never changes isn't re-fetched.

Each cache file holds named entries; every entry remembers when it was fetched.
`is_stale(name, days)` follows settings.REFRESH_DAYS: 0 = always stale, None = never.
"""
import json
import os
from datetime import datetime, timezone

from settings import CACHE


class Cache:
    def __init__(self, filename):
        self.path = os.path.join(CACHE, filename)
        self.data = {}
        if os.path.exists(self.path):
            with open(self.path, encoding="utf-8") as f:
                self.data = json.load(f)

    def get(self, name, default=None):
        entry = self.data.get(name)
        return entry["value"] if entry else default

    def put(self, name, value):
        self.data[name] = {"fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "value": value}

    def is_stale(self, name, days):
        if days is None:
            return name not in self.data
        if days == 0 or name not in self.data:
            return True
        fetched = datetime.fromisoformat(self.data[name]["fetched_at"])
        return (datetime.now(timezone.utc) - fetched).days >= days

    def save(self):
        os.makedirs(CACHE, exist_ok=True)
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump(self.data, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
