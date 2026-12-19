#!/usr/bin/env python3
"""Fetch every bill of the 26th Knesset from the Knesset's official open data (OData)
and write data/bills.json for the bill proposals page.

For each bill: number, name, type, current stage, the date it was first on the
plenum's agenda, and its sponsors (main sponsor first) with their party.

Run from the project folder:  python3 scripts/fetch_knesset_bills.py
"""
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from knesset import BASE, get_all

KNESSET = 26
EARLIER = [24, 25]  # earlier Knessets searched for the same bill (re-proposed bills)
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "bills.json")


def norm(name):
    """Bill name without "הצעת חוק", the Hebrew/Gregorian year and punctuation, for matching across Knessets."""
    n = re.sub(r"^הצעת\s+", "", name)
    n = re.sub(r",?\s*התש[א-ת\"״׳']+\s*[-–]\s*\d{4}\s*$", "", n)
    n = re.sub(r"[\s\-–־\"״'׳(),.]+", " ", n)
    return n.strip()


def main():
    print("bills…", flush=True)
    bills = get_all("KNS_Bill", f"KnessetNum eq {KNESSET}")
    ids = {b["BillID"] for b in bills}
    status = {s["StatusID"]: s["Desc"] for s in get_all("KNS_Status")}

    # First date each bill appeared on the plenum's agenda.
    print("plenum sessions…", flush=True)
    first_seen = {}
    for s in get_all("KNS_PlenumSession", f"KnessetNum eq {KNESSET}"):
        day = s["StartDate"][:10]
        for item in get_all("KNS_PlmSessionItem", f"PlenumSessionID eq {s['PlenumSessionID']}"):
            bid = item["ItemID"]
            if bid in ids and (bid not in first_seen or day < first_seen[bid]):
                first_seen[bid] = day

    # Sponsors, main sponsor first (Ordinal 1).
    print("sponsors…", flush=True)
    sponsors = {}
    for row in get_all("KNS_BillInitiator", f"BillID ge {min(ids)}"):
        if row["BillID"] in ids and row["IsInitiator"]:
            sponsors.setdefault(row["BillID"], []).append((row["Ordinal"] or 99, row["PersonID"]))

    # Party of each Knesset member (latest faction membership in this Knesset).
    print("members…", flush=True)
    party = {}
    for p in get_all("KNS_PersonToPosition", f"KnessetNum eq {KNESSET}"):
        if p.get("FactionName"):
            prev = party.get(p["PersonID"])
            if not prev or p["StartDate"] >= prev[0]:
                party[p["PersonID"]] = (p["StartDate"], p["FactionName"])

    people_ids = {pid for lst in sponsors.values() for _, pid in lst}
    names = {}
    for pid in sorted(people_ids):
        p = get_all("KNS_Person", f"PersonID eq {pid}")
        if p:
            names[pid] = f"{p[0]['FirstName']} {p[0]['LastName']}"

    # Re-proposed bills: the same bill name in an earlier Knesset. For each match: its number,
    # how far it got there, and the first date it was on that Knesset's plenum agenda.
    print("earlier Knessets…", flush=True)
    earlier = {}
    for k in EARLIER:
        session_day = {x["PlenumSessionID"]: x["StartDate"][:10] for x in get_all("KNS_PlenumSession", f"KnessetNum eq {k}")}
        by_name = {}
        for b in get_all("KNS_Bill", f"KnessetNum eq {k}"):
            by_name.setdefault(norm(b["Name"]), b)
        earlier[k] = (by_name, session_day)

    current_names = {b["BillID"]: norm(b["Name"]) for b in bills}
    wanted = {}
    for bid, n in current_names.items():
        for k in EARLIER:
            old = earlier[k][0].get(n)
            if old:
                wanted.setdefault(bid, []).append((k, old))
    old_ids = {old["BillID"]: k for lst in wanted.values() for k, old in lst}

    def first_day(item):
        old_id, k = item
        days = [earlier[k][1].get(r["PlenumSessionID"]) for r in get_all("KNS_PlmSessionItem", f"ItemID eq {old_id}")]
        days = [d for d in days if d]
        return old_id, min(days) if days else None

    print(f"  {len(old_ids)} matching earlier bills, reading their dates…", flush=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        old_day = dict(pool.map(first_day, old_ids.items()))

    def history(bid):
        out = []
        for k, old in wanted.get(bid, []):
            kind = old["SubTypeDesc"]
            out.append({
                "knesset": k,
                "id": old["BillID"],
                "num": f"{'פ' if kind == 'פרטית' else 'מ' if kind == 'ממשלתית' else 'ועדה'}/{old['PrivateNumber'] or old['Number'] or ''}/{k}",
                "status": status.get(old["StatusID"], ""),
                "date": old_day.get(old["BillID"]),
            })
        return out or None

    out_bills = []
    for b in bills:
        sp = [pid for _, pid in sorted(sponsors.get(b["BillID"], []))]
        kind = b["SubTypeDesc"]
        num = f"{'פ' if kind == 'פרטית' else 'מ' if kind == 'ממשלתית' else 'ועדה'}/{b['PrivateNumber'] or b['Number'] or ''}/{KNESSET}"
        out_bills.append({
            "id": b["BillID"],
            "num": num,
            "name": b["Name"],
            "type": kind,
            "status": status.get(b["StatusID"], ""),
            "passed": b["StatusID"] == 118,
            "date": first_seen.get(b["BillID"]),
            "sponsors": sp,
            "prev": history(b["BillID"]),
        })
    out_bills.sort(key=lambda x: (x["date"] or "", x["id"]), reverse=True)

    data = {
        "meta": {
            "knesset": KNESSET,
            "collected": date.today().isoformat(),
            "source": {"label": "המידע הפתוח של הכנסת – הצעות חוק", "url": f"{BASE}/KNS_Bill?$filter=KnessetNum%20eq%20{KNESSET}"},
            "billUrl": "https://main.knesset.gov.il/apps/legislation/main/bills/",
            "prevNote": "הצעה בשם זהה הוגשה בכנסת קודמת. הזיהוי לפי שם ההצעה ברשומות הכנסת.",
            "dateNote": "התאריך הוא הישיבה הראשונה שבה הופיעה הצעת החוק בסדר היום של מליאת הכנסת.",
        },
        "people": {str(pid): {"name": names.get(pid, ""), "party": party.get(pid, (None, None))[1]} for pid in people_ids},
        "bills": out_bills,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {len(out_bills)} bills, {len(people_ids)} sponsors → {os.path.normpath(OUT)}", flush=True)


if __name__ == "__main__":
    main()
