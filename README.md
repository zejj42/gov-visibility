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
| Bills, laws, sponsors, parties, Knesset seats, government members | [Knesset open data (OData)](https://knesset.gov.il/Odata/ParliamentInfo.svc) | By script (see below) |
| Government decisions | [gov.il government decisions database](https://www.gov.il/he/collectors/policies?Type=30280ed5-306f-4f0b-a11d-cacf05d36648) | By hand: gov.il has no open feed and blocks automated requests |

## Updating

A GitHub Action (`.github/workflows/daily.yml`) publishes the site to GitHub Pages on every push to `main`. It can also refresh `data/bills.json` and the Knesset parts of `data/government.json` and commit the changes, but its daily schedule is **paused**: the Knesset server rate-limits requests from GitHub's servers, and we don't want to hammer it. Until there's a gentler setup, refresh the data locally and push.

To run the same locally:

```bash
python3 scripts/fetch_knesset_bills.py
python3 scripts/update_government.py
python3 -m http.server 8766
```

New government decisions are added to the `items` list in `data/government.json` (kind `decision`, with the gov.il page as `source`). Decision numbers missing from the database are listed as items of kind `gap`.

## Structure

- `*.html`: pages; `css/site.css`: styles; `js/`: rendering (`layout.js` header/footer, `government.js` most pages, `bills.js` bills page)
- `data/`: the data the pages read
- `scripts/`: data fetchers (Python standard library only)
