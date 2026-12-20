"""Build data/bills.json: every bill of the current Knesset, with its stage, first agenda date,
sponsors (main sponsor first) and party, and — for re-proposed bills — its history in earlier Knessets.

Refresh tiers (settings.REFRESH_DAYS):
  current Knesset .............. every run
  earlier Knessets' bill lists . weekly   (cache: earlier_knessets.json)
  earlier bills' first dates ... once     (cache: earlier_bill_dates.json)
  member names ................. weekly   (cache: member_names.json)
"""
import json
from datetime import date

from cache import Cache
from knesset import BASE, get_all
from records import MemberNames, bill_number, norm, parties_of_knesset
from settings import BILL_PAGE_URL, BILLS_JSON, EARLIER_KNESSETS, KNESSET, REFRESH_DAYS


def first_agenda_dates(knesset, bill_ids):
    """The first plenum session date on which each bill appeared (current Knesset, every run)."""
    first = {}
    for s in get_all("KNS_PlenumSession", f"KnessetNum eq {knesset}"):
        day = s["StartDate"][:10]
        for item in get_all("KNS_PlmSessionItem", f"PlenumSessionID eq {s['PlenumSessionID']}"):
            bid = item["ItemID"]
            if bid in bill_ids and (bid not in first or day < first[bid]):
                first[bid] = day
    return first


def sponsors_of(bill_ids):
    """Sponsor person ids per bill, main sponsor (Ordinal 1) first."""
    by_bill = {}
    for row in get_all("KNS_BillInitiator", f"BillID ge {min(bill_ids)}"):
        if row["BillID"] in bill_ids and row["IsInitiator"]:
            by_bill.setdefault(row["BillID"], []).append((row["Ordinal"] or 99, row["PersonID"]))
    return {bid: [pid for _, pid in sorted(lst)] for bid, lst in by_bill.items()}


def earlier_knesset_index(status):
    """For each earlier Knesset: bills by normalised name, and plenum session dates. Weekly."""
    cache = Cache("earlier_knessets.json")
    for k in EARLIER_KNESSETS:
        key = str(k)
        if cache.is_stale(key, REFRESH_DAYS["earlier_knesset_bill_lists"]):
            print(f"  re-checking the {k}th Knesset's bill list…", flush=True)
            by_name = {}
            for b in get_all("KNS_Bill", f"KnessetNum eq {k}"):
                by_name.setdefault(norm(b["Name"]), {"id": b["BillID"], "num": bill_number(b, k), "status": status.get(b["StatusID"], "")})
            sessions = {str(s["PlenumSessionID"]): s["StartDate"][:10] for s in get_all("KNS_PlenumSession", f"KnessetNum eq {k}")}
            cache.put(key, {"by_name": by_name, "sessions": sessions})
    cache.save()
    return {k: cache.get(str(k)) for k in EARLIER_KNESSETS}


def earlier_first_date(dates_cache, index, k, old_id):
    """First agenda date of an earlier-Knesset bill; fetched once, then kept."""
    key = str(old_id)
    if dates_cache.is_stale(key, REFRESH_DAYS["earlier_bill_first_dates"]):
        days = [index[k]["sessions"].get(str(r["PlenumSessionID"])) for r in get_all("KNS_PlmSessionItem", f"ItemID eq {old_id}")]
        days = [d for d in days if d]
        dates_cache.put(key, min(days) if days else None)
    return dates_cache.get(key)


def main():
    print("bills of the current Knesset…", flush=True)
    bills = get_all("KNS_Bill", f"KnessetNum eq {KNESSET}")
    ids = {b["BillID"] for b in bills}
    status = {s["StatusID"]: s["Desc"] for s in get_all("KNS_Status")}
    first = first_agenda_dates(KNESSET, ids)
    sponsors = sponsors_of(ids)
    party = parties_of_knesset(KNESSET)
    names = MemberNames()

    print("earlier Knessets…", flush=True)
    index = earlier_knesset_index(status)
    dates_cache = Cache("earlier_bill_dates.json")

    def history(b):
        n = norm(b["Name"])
        out = []
        for k in EARLIER_KNESSETS:
            old = index[k]["by_name"].get(n)
            if old:
                out.append({**old, "knesset": k, "date": earlier_first_date(dates_cache, index, k, old["id"])})
        return out or None

    out_bills = []
    for b in bills:
        out_bills.append({
            "id": b["BillID"],
            "num": bill_number(b, KNESSET),
            "name": b["Name"],
            "type": b["SubTypeDesc"],
            "status": status.get(b["StatusID"], ""),
            "passed": b["StatusID"] == 118,
            "date": first.get(b["BillID"]),
            "sponsors": sponsors.get(b["BillID"], []),
            "prev": history(b),
        })
    out_bills.sort(key=lambda x: (x["date"] or "", x["id"]), reverse=True)
    dates_cache.save()

    people_ids = {pid for b in out_bills for pid in b["sponsors"]}
    data = {
        "meta": {
            "knesset": KNESSET,
            "collected": date.today().isoformat(),
            "source": {"label": "המידע הפתוח של הכנסת – הצעות חוק", "url": f"{BASE}/KNS_Bill?$filter=KnessetNum%20eq%20{KNESSET}"},
            "billUrl": BILL_PAGE_URL,
            "prevNote": "הצעה בשם זהה הוגשה בכנסת קודמת. הזיהוי לפי שם ההצעה ברשומות הכנסת.",
            "dateNote": "התאריך הוא הישיבה הראשונה שבה הופיעה הצעת החוק בסדר היום של מליאת הכנסת.",
        },
        "people": {str(pid): {"name": names(pid), "party": party(pid)["party"]} for pid in sorted(people_ids)},
        "bills": out_bills,
    }
    names.save()
    with open(BILLS_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {len(out_bills)} bills, {sum(1 for b in out_bills if b['prev'])} re-proposed, {len(people_ids)} sponsors", flush=True)


if __name__ == "__main__":
    main()
