#!/usr/bin/env python3
"""Refresh the parts of data/government.json that come from the Knesset's official open data:

  - members:  who is in the 38th government and in which role
  - people:   each member's party, and whether they sit in the Knesset
  - laws:     laws the 26th Knesset passed (third reading), their sponsors and publication

Government decisions are NOT updated here: gov.il has no open machine-readable feed of them,
so they are added by hand (see README). Hand-written short titles and summaries are kept.

Run from the project folder:  python3 scripts/update_government.py
"""
import json
import os
import re
from datetime import date

from knesset import BASE, get_all

GOV = 38
KNESSET = 26
PATH = os.path.join(os.path.dirname(__file__), "..", "data", "government.json")
BILL_URL = "https://main.knesset.gov.il/apps/legislation/main/bills/"
PASSED = 118          # "התקבלה בקריאה שלישית"
THIRD_READING = (117, 114)  # on the plenum agenda for third / second-third reading


def dmy(iso):
    y, m, d = iso[:10].split("-")
    return f"{int(d)}.{int(m)}.{y}"


def short_name(name):
    n = re.sub(r"^הצעת\s+", "", name)
    return re.sub(r",?\s*התש[א-ת\"״׳']+\s*[-–]\s*\d{4}\s*$", "", n).strip()


def bill_number(b):
    kind = b["SubTypeDesc"]
    prefix = "פ" if kind == "פרטית" else "מ" if kind == "ממשלתית" else "ועדה"
    return f"{prefix}/{b['PrivateNumber'] or b['Number'] or ''}/{KNESSET}"


def main():
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)

    names = {}

    def name_of(pid):
        if pid not in names:
            p = get_all("KNS_Person", f"PersonID eq {pid}")
            names[pid] = f"{p[0]['FirstName']} {p[0]['LastName']}" if p else ""
        return names[pid]

    # Party and Knesset seat of everyone in the 26th Knesset.
    print("Knesset members…", flush=True)
    k_rows = get_all("KNS_PersonToPosition", f"KnessetNum eq {KNESSET}")

    def person_info(pid):
        rows = [r for r in k_rows if r["PersonID"] == pid]
        faction = sorted((r for r in rows if r["PositionID"] == 54), key=lambda r: r["StartDate"])
        seat = [r for r in rows if r["PositionID"] in (43, 61)]  # member of Knesset (m/f)
        return {
            "party": faction[-1]["FactionName"] if faction else None,
            "isMK": any(r["IsCurrent"] for r in seat),
            "leftKnesset": next((r["FinishDate"][:10] for r in seat if r.get("FinishDate")), None),
        }

    # Members of the government.
    print("government members…", flush=True)
    members = []
    for p in get_all("KNS_PersonToPosition", f"GovernmentNum eq {GOV}"):
        if not p.get("IsCurrent"):
            continue
        duty = (p.get("DutyDesc") or "").strip()
        members.append({
            "name": name_of(p["PersonID"]),
            "duty": duty if duty not in ("", ".") else None,
            "ministry": p.get("GovMinistryName"),
            "start": p["StartDate"][:10],
            "personId": p["PersonID"],
            "positionId": p["PositionID"],
        })
    data["members"] = members
    data["people"] = {str(pid): person_info(pid) for pid in sorted({m["personId"] for m in members})}

    # Laws passed in this Knesset.
    print("laws…", flush=True)
    party_of = {}
    existing = {it["id"]: it for it in data["items"] if it["kind"] == "law"}
    sessions = {s["PlenumSessionID"]: s["StartDate"][:10] for s in get_all("KNS_PlenumSession", f"KnessetNum eq {KNESSET}")}
    laws = []
    for b in get_all("KNS_Bill", f"KnessetNum eq {KNESSET} and StatusID eq {PASSED}"):
        bid = b["BillID"]
        items = get_all("KNS_PlmSessionItem", f"ItemID eq {bid}")
        third = [sessions.get(i["PlenumSessionID"]) for i in items if i.get("StatusID") in THIRD_READING]
        third = [d for d in third if d]
        when = max(third) if third else b["LastUpdatedDate"][:10]

        sponsors = sorted(
            (r for r in get_all("KNS_BillInitiator", f"BillID eq {bid}") if r["IsInitiator"]),
            key=lambda r: r["Ordinal"] or 99,
        )
        sponsor_list = []
        for r in sponsors:
            pid = r["PersonID"]
            if pid not in party_of:
                party_of[pid] = person_info(pid)["party"]
            sponsor_list.append({"name": name_of(pid), "party": party_of[pid]})

        pub = None
        if b.get("PublicationDate"):
            pub = f"{b['PublicationSeriesDesc']} {b['MagazineNumber']}, {dmy(b['PublicationDate'])}"
            if b.get("PageNumber"):
                pub += f", עמ' {b['PageNumber']}"

        old = existing.get(f"bill-{bid}", {})
        laws.append({
            "id": f"bill-{bid}",
            "kind": "law",
            "date": when,
            "number": bill_number(b),
            "title": b["Name"],
            "summary": old.get("summary"),
            "status": "התקבלה בקריאה שלישית",
            "inForce": old.get("inForce"),
            "sponsors": [s["name"] for s in sponsor_list],
            "publication": pub or old.get("publication"),
            "source": {"label": "מאגר החקיקה הלאומי – הכנסת", "url": BILL_URL + str(bid)},
            "short": old.get("short") or short_name(b["Name"]),
            "sponsorList": sponsor_list,
        })

    data["items"] = [it for it in data["items"] if it["kind"] != "law"] + sorted(laws, key=lambda x: (x["date"], x["id"]))
    data["meta"]["collected"] = date.today().isoformat()

    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"{len(members)} member roles, {len(data['people'])} people, {len(laws)} laws → {os.path.normpath(PATH)}", flush=True)


if __name__ == "__main__":
    main()
