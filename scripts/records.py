"""Shared helpers for turning Knesset records into the site's data."""
import re

from cache import Cache
from knesset import get_all
from settings import REFRESH_DAYS


def norm(name):
    """A bill name without "הצעת חוק", the year and punctuation, for matching across Knessets."""
    n = re.sub(r"^הצעת\s+", "", name)
    n = re.sub(r",?\s*התש[א-ת\"״׳']+\s*[-–]\s*\d{4}\s*$", "", n)
    n = re.sub(r"[\s\-–־\"״'׳(),.]+", " ", n)
    return n.strip()


def short_name(name):
    """A bill name without "הצעת חוק" and the year, for display."""
    n = re.sub(r"^הצעת\s+", "", name)
    return re.sub(r",?\s*התש[א-ת\"״׳']+\s*[-–]\s*\d{4}\s*$", "", n).strip()


def bill_number(bill, knesset):
    """e.g. פ/102/26 (private), מ/5/26 (government), ועדה/3/26 (committee)."""
    kind = bill["SubTypeDesc"]
    prefix = "פ" if kind == "פרטית" else "מ" if kind == "ממשלתית" else "ועדה"
    return f"{prefix}/{bill['PrivateNumber'] or bill['Number'] or ''}/{knesset}"


def dmy(iso):
    y, m, d = iso[:10].split("-")
    return f"{int(d)}.{int(m)}.{y}"


class MemberNames:
    """Names of Knesset members by person id, cached and re-checked per settings.REFRESH_DAYS."""

    def __init__(self):
        self.cache = Cache("member_names.json")

    def __call__(self, pid):
        key = str(pid)
        if self.cache.is_stale(key, REFRESH_DAYS["member_names"]):
            p = get_all("KNS_Person", f"PersonID eq {pid}")
            self.cache.put(key, f"{p[0]['FirstName']} {p[0]['LastName']}" if p else self.cache.get(key, ""))
        return self.cache.get(key, "")

    def save(self):
        self.cache.save()


def parties_of_knesset(knesset):
    """Every member's latest faction and Knesset seat in the given Knesset (current data, fetched each run)."""
    rows = get_all("KNS_PersonToPosition", f"KnessetNum eq {knesset}")

    def info(pid):
        mine = [r for r in rows if r["PersonID"] == pid]
        faction = sorted((r for r in mine if r["PositionID"] == 54), key=lambda r: r["StartDate"])
        seat = [r for r in mine if r["PositionID"] in (43, 61)]  # member of Knesset (m/f)
        return {
            "party": faction[-1]["FactionName"] if faction else None,
            "isMK": any(r["IsCurrent"] for r in seat),
            "leftKnesset": next((r["FinishDate"][:10] for r in seat if r.get("FinishDate")), None),
        }

    return info
