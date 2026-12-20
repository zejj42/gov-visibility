"""Refresh the Knesset-based parts of data/government.json (every run):

  - members: who is in the government and in which role
  - people:  each member's party, and whether they sit in the Knesset
  - laws:    laws the current Knesset passed, with sponsors and official publication

Government decisions are NOT updated here: gov.il has no open machine-readable feed of them,
so they are added by hand (see README). Hand-written short titles and summaries are kept.
"""
import json
from datetime import date

from knesset import get_all
from records import MemberNames, bill_number, dmy, parties_of_knesset, short_name
from settings import BILL_PAGE_URL, GOVERNMENT, GOVERNMENT_JSON, KNESSET

PASSED = 118                # "התקבלה בקריאה שלישית"
THIRD_READING = (117, 114)  # on the plenum agenda for third / second-third reading


def government_members(names):
    members = []
    for p in get_all("KNS_PersonToPosition", f"GovernmentNum eq {GOVERNMENT}"):
        if not p.get("IsCurrent"):
            continue
        duty = (p.get("DutyDesc") or "").strip()
        members.append({
            "name": names(p["PersonID"]),
            "duty": duty if duty not in ("", ".") else None,
            "ministry": p.get("GovMinistryName"),
            "start": p["StartDate"][:10],
            "personId": p["PersonID"],
            "positionId": p["PositionID"],
        })
    return members


def passed_laws(names, party, existing):
    sessions = {s["PlenumSessionID"]: s["StartDate"][:10] for s in get_all("KNS_PlenumSession", f"KnessetNum eq {KNESSET}")}
    laws = []
    for b in get_all("KNS_Bill", f"KnessetNum eq {KNESSET} and StatusID eq {PASSED}"):
        bid = b["BillID"]
        third = [sessions.get(i["PlenumSessionID"]) for i in get_all("KNS_PlmSessionItem", f"ItemID eq {bid}") if i.get("StatusID") in THIRD_READING]
        third = [d for d in third if d]
        sponsors = sorted((r for r in get_all("KNS_BillInitiator", f"BillID eq {bid}") if r["IsInitiator"]), key=lambda r: r["Ordinal"] or 99)
        sponsor_list = [{"name": names(r["PersonID"]), "party": party(r["PersonID"])["party"]} for r in sponsors]

        pub = None
        if b.get("PublicationDate"):
            pub = f"{b['PublicationSeriesDesc']} {b['MagazineNumber']}, {dmy(b['PublicationDate'])}"
            if b.get("PageNumber"):
                pub += f", עמ' {b['PageNumber']}"

        old = existing.get(f"bill-{bid}", {})
        laws.append({
            "id": f"bill-{bid}",
            "kind": "law",
            "date": max(third) if third else b["LastUpdatedDate"][:10],
            "number": bill_number(b, KNESSET),
            "title": b["Name"],
            "summary": old.get("summary"),
            "status": "התקבלה בקריאה שלישית",
            "inForce": old.get("inForce"),
            "sponsors": [s["name"] for s in sponsor_list],
            "publication": pub or old.get("publication"),
            "source": {"label": "מאגר החקיקה הלאומי – הכנסת", "url": BILL_PAGE_URL + str(bid)},
            "short": old.get("short") or short_name(b["Name"]),
            "sponsorList": sponsor_list,
        })
    return sorted(laws, key=lambda x: (x["date"], x["id"]))


def main():
    with open(GOVERNMENT_JSON, encoding="utf-8") as f:
        data = json.load(f)
    names = MemberNames()
    party = parties_of_knesset(KNESSET)

    print("government members…", flush=True)
    data["members"] = government_members(names)
    data["people"] = {str(pid): party(pid) for pid in sorted({m["personId"] for m in data["members"]})}

    print("laws…", flush=True)
    existing = {it["id"]: it for it in data["items"] if it["kind"] == "law"}
    laws = passed_laws(names, party, existing)
    data["items"] = [it for it in data["items"] if it["kind"] != "law"] + laws
    data["meta"]["collected"] = date.today().isoformat()

    names.save()
    with open(GOVERNMENT_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"  {len(data['members'])} member roles, {len(laws)} laws", flush=True)


if __name__ == "__main__":
    main()
