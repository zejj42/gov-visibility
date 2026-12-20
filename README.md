# מה הממשלה עושה? · gov-visibility

A read-only Hebrew site that shows what the Israeli government and Knesset are doing, built **only from official records**, with a link to the source on every item. Missing information is shown as missing, never guessed.

## Pages

- **ראשי**: key numbers, milestones, a daily activity chart, latest updates
- **פעילות הממשלה**: timeline of government decisions and Knesset laws (bills as an optional view)
- **הרכב**: the 38th government by party, with deputy ministers and Knesset seats
- **הצעות חוק**: every bill tabled in the 26th Knesset, with stage, sponsors, and re-proposed bills
- **אודות**: principles, legend, sources, and known limits

## Sources

| Data | Source | Updated |
|---|---|---|
| Bills, laws, sponsors, parties, Knesset seats, government members | [Knesset open data (OData)](https://knesset.gov.il/Odata/ParliamentInfo.svc) | Automatically, twice a day |
| Government decisions | [gov.il government decisions database](https://www.gov.il/he/collectors/policies?Type=30280ed5-306f-4f0b-a11d-cacf05d36648) | By hand: gov.il has no open feed and blocks automated requests |

## Updating

### Schedule

The GitHub Action [`.github/workflows/daily.yml`](.github/workflows/daily.yml) runs **twice a day, in Israel time**:

| Time | Why |
|---|---|
| 22:00 | After the Knesset's day: the day's sessions, votes and new bills |
| 06:00 | Catches late-night sessions and votes that ran past 22:00 (e.g. budget votes) |

Both runs are light (about 75 requests). The times are also listed in `RUN_TIMES` in `scripts/settings.py`. It uses GitHub's `timezone: "Asia/Jerusalem"` option on the cron schedule, so summer and winter time are handled automatically. Each run refreshes the data, commits any changes, and publishes the site to GitHub Pages; every push to `main` also publishes. The time of the last refresh is shown in the site's footer (`data/updated.json`).

The site works out "today" and the government's day count in the visitor's browser, in Israel time (`Asia/Jerusalem`), so they are correct every day regardless of when the data was last fetched.

### What is fetched when

Refresh rules live in one place, [`scripts/settings.py`](scripts/settings.py) (`REFRESH_DAYS`), based on how often each kind of data can change:

| Data | Refreshed | Why |
|---|---|---|
| Current Knesset and government: bills, stages, sponsors, parties, laws, ministers | Every run | Changes daily |
| Earlier Knessets' bill lists (24th, 25th), used to spot re-proposed bills | Weekly | Closed; only rare corrections |
| First agenda date of an earlier-Knesset bill | Once, then kept | Never changes |
| Names of Knesset members | Weekly | Almost never change |

Slow-changing data is cached in `data/cache/`. A normal run makes about 75 requests to the Knesset; a run that includes the weekly check makes about 200. Requests are paced and back off when the server is busy (`scripts/knesset.py`).

### Running it locally

```bash
python3 scripts/update.py
python3 -m http.server 8766
```

New government decisions are added to the `items` list in `data/government.json` (kind `decision`, with the gov.il page as `source`). Decision numbers missing from the database are listed as items of kind `gap`.

## Structure

- `*.html`: pages; `css/site.css`: styles; `js/`: rendering (`layout.js` header/footer, `government.js` most pages, `bills.js` bills page)
- `data/`: the data the pages read
- `scripts/`: the data refresh (Python standard library only): `update.py` runs it; `settings.py` holds the refresh rules; `bills.py` and `government.py` build the data files; `knesset.py` is the open-data client; `cache.py` and `records.py` are helpers
