# WAY-192: headless runtime layout check

`src/app/page.layout.test.ts` checks the class tokens statically. This page covers the
**runtime** proof: a real (headless) Chromium renders the dashboard at four widths and
measures the DOM against the WAY-192 acceptance criteria.

- `scripts/seed-layout-fixture.ts` seeds a **local** DB with leads that overflow (an empty table never reproduces the bug).
- `scripts/layout-check.mjs` runs the headless Playwright check. It prints one line per check and exits `0` if everything passes, `1` on any FAIL, and `2` if Playwright/Chromium is missing or the page won't load.

## What is checked

For each URL in `/`, `/?sort=town&dir=asc`, `/?status=Upcoming`, `/?sort=sale_date&dir=desc`,
at each viewport width 375, 768, 1280 and 1440 (height 900):

| id | widths | assertion |
|---|---|---|
| `a:doc-scrollWidth` | all | `document.documentElement.scrollWidth <= innerWidth` |
| `b:aside-in-main` | 1280, 1440 | `aside.right <= main.right + 1` and `aside.right <= innerWidth + 1` |
| `c:cards` | 375 | (WAY-193) the table wrapper is `hidden md:block`; the `main ul.md:hidden` card list is visible, has ≥ 1 `li`, every `li.right <= innerWidth + 1`, and each `li` has a status pill, confidence badge and `a[href]` |
| `c:{header,form,aside}-width` | 375 | rect width of `header` / `form` / `aside` `<= innerWidth` |
| `d:addr-td-width` | 1440 | (WAY-193) first `main table tbody td` width `>= 200px` |
| `d:row-height` | 1440 | (WAY-193) every `main table tbody tr` height `<= 130px` |

WAY-193 replaced the 375px `c:table-scrolls` and `c:wrap-width` checks: below `md` the
table is now `display:none` in favour of a card list, so the wrapper measures 0×0. The URL list
also gained `/?sort=confidence&dir=desc`. The results below are the original WAY-192 run.

Result line format: `<PASS|FAIL> <width>px <url> <check-id> <measurements>`, then
`SUMMARY <PASS|FAIL> n/total ...`. On a failure it also prints `OFFENDERS` blocks: up to 10
elements per page whose rect.right goes past innerWidth, as `tag.classes right=N`. Elements
clipped by an in-viewport horizontal scroller don't count.

## How to run

```bash
npm ci
# Playwright is NOT a project dependency; install it temporarily (package.json/lockfile untouched):
npm i --no-save playwright
npx playwright install chromium-headless-shell

# 1. local Postgres (pglite) on :54329. Leave running in its own terminal:
npm run db:local

# 2. schema + fixture (the seed refuses any DATABASE_URL host other than localhost/127.0.0.1/::1)
npx tsx scripts/seed-layout-fixture.ts --database-url=postgres://postgres@localhost:54329/postgres --migrate
#    equivalent long form:
#    DATABASE_URL=postgres://postgres@localhost:54329/postgres npm run db:migrate
#    DATABASE_URL=postgres://postgres@localhost:54329/postgres npx tsx --env-file-if-exists=.env.local scripts/seed-layout-fixture.ts

# 3. build, then let the check start/stop `next start` itself (port 3100) against the local DB
npm run build
node scripts/layout-check.mjs --serve --database-url=postgres://postgres@localhost:54329/postgres

#    ...or point it at a server you started yourself (e.g. DATABASE_URL=... npm run start):
node scripts/layout-check.mjs http://localhost:3000

# Optional negative control: inject the pre-fix grid CSS; the check must FAIL (exit 1)
node scripts/layout-check.mjs --serve --database-url=postgres://postgres@localhost:54329/postgres \
  --simulate-regression --shots=/tmp/way-192-regression
```

Flags: `--shots=<dir>` (default `/tmp/way-192`), `--port=<n>` (with `--serve`, default 3100).
For `playwright-core` with a system Chromium, set `CHROMIUM_PATH`. The browser always runs
`headless: true`, and screenshots go to disk instead of being displayed.

The seed is idempotent. Leads are upserted on `dedup_fingerprint`. `lead_status_history` is
append-only (a trigger blocks UPDATE/DELETE), so history rows are only written for leads that
the run newly inserts. Every fixture row has `source_url = 'about:layout-fixture'`. The fixture
has 11 leads: 9 High/Medium (5 Upcoming, plus Postponed, Cancelled, Closed and Listed) and 2 Low
(which render the "Unverified leads" table). It also adds 7 history rows (one with a very long
note containing an unbroken URL) and 1 pipeline run.

## Results (2026-12-12, commit `5d7e5eb` + this check; `next start`, Playwright 1.66.0, Chrome Headless Shell 160)

```
PASS  375px /                          a:doc-scrollWidth  scrollWidth=375 innerWidth=375
PASS  375px /                          c:table-scrolls    wrapper scrollWidth=1178 clientWidth=325
PASS  375px /                          c:wrap-width       width=327 innerWidth=375
PASS  375px /                          c:header-width     width=327 innerWidth=375
PASS  375px /                          c:form-width       width=327 innerWidth=375
PASS  375px /                          c:aside-width      width=327 innerWidth=375
PASS  375px /?sort=town&dir=asc        a:doc-scrollWidth  scrollWidth=375 innerWidth=375
PASS  375px /?sort=town&dir=asc        c:table-scrolls    wrapper scrollWidth=1178 clientWidth=325
PASS  375px /?sort=town&dir=asc        c:wrap-width       width=327 innerWidth=375
PASS  375px /?sort=town&dir=asc        c:header-width     width=327 innerWidth=375
PASS  375px /?sort=town&dir=asc        c:form-width       width=327 innerWidth=375
PASS  375px /?sort=town&dir=asc        c:aside-width      width=327 innerWidth=375
PASS  375px /?status=Upcoming          a:doc-scrollWidth  scrollWidth=375 innerWidth=375
PASS  375px /?status=Upcoming          c:table-scrolls    wrapper scrollWidth=1168 clientWidth=325
PASS  375px /?status=Upcoming          c:wrap-width       width=327 innerWidth=375
PASS  375px /?status=Upcoming          c:header-width     width=327 innerWidth=375
PASS  375px /?status=Upcoming          c:form-width       width=327 innerWidth=375
PASS  375px /?status=Upcoming          c:aside-width      width=327 innerWidth=375
PASS  375px /?sort=sale_date&dir=desc  a:doc-scrollWidth  scrollWidth=375 innerWidth=375
PASS  375px /?sort=sale_date&dir=desc  c:table-scrolls    wrapper scrollWidth=1178 clientWidth=325
PASS  375px /?sort=sale_date&dir=desc  c:wrap-width       width=327 innerWidth=375
PASS  375px /?sort=sale_date&dir=desc  c:header-width     width=327 innerWidth=375
PASS  375px /?sort=sale_date&dir=desc  c:form-width       width=327 innerWidth=375
PASS  375px /?sort=sale_date&dir=desc  c:aside-width      width=327 innerWidth=375
PASS  768px /                          a:doc-scrollWidth  scrollWidth=768 innerWidth=768
PASS  768px /?sort=town&dir=asc        a:doc-scrollWidth  scrollWidth=768 innerWidth=768
PASS  768px /?status=Upcoming          a:doc-scrollWidth  scrollWidth=768 innerWidth=768
PASS  768px /?sort=sale_date&dir=desc  a:doc-scrollWidth  scrollWidth=768 innerWidth=768
PASS 1280px /                          a:doc-scrollWidth  scrollWidth=1280 innerWidth=1280
PASS 1280px /                          b:aside-in-main    aside=904->1256 main=0->1280 innerWidth=1280
PASS 1280px /?sort=town&dir=asc        a:doc-scrollWidth  scrollWidth=1280 innerWidth=1280
PASS 1280px /?sort=town&dir=asc        b:aside-in-main    aside=904->1256 main=0->1280 innerWidth=1280
PASS 1280px /?status=Upcoming          a:doc-scrollWidth  scrollWidth=1280 innerWidth=1280
PASS 1280px /?status=Upcoming          b:aside-in-main    aside=904->1256 main=0->1280 innerWidth=1280
PASS 1280px /?sort=sale_date&dir=desc  a:doc-scrollWidth  scrollWidth=1280 innerWidth=1280
PASS 1280px /?sort=sale_date&dir=desc  b:aside-in-main    aside=904->1256 main=0->1280 innerWidth=1280
PASS 1440px /                          a:doc-scrollWidth  scrollWidth=1440 innerWidth=1440
PASS 1440px /                          b:aside-in-main    aside=984->1336 main=80->1360 innerWidth=1440
PASS 1440px /?sort=town&dir=asc        a:doc-scrollWidth  scrollWidth=1440 innerWidth=1440
PASS 1440px /?sort=town&dir=asc        b:aside-in-main    aside=984->1336 main=80->1360 innerWidth=1440
PASS 1440px /?status=Upcoming          a:doc-scrollWidth  scrollWidth=1440 innerWidth=1440
PASS 1440px /?status=Upcoming          b:aside-in-main    aside=984->1336 main=80->1360 innerWidth=1440
PASS 1440px /?sort=sale_date&dir=desc  a:doc-scrollWidth  scrollWidth=1440 innerWidth=1440
PASS 1440px /?sort=sale_date&dir=desc  b:aside-in-main    aside=984->1336 main=80->1360 innerWidth=1440
SUMMARY PASS 44/44 checks passed; screenshots in /tmp/way-192
```

**All 44 checks pass, so no offenders were found against the committed fix.**

### Negative control (`--simulate-regression`)

This injects CSS that restores the pre-fix tracks: `grid lg:grid-cols-[1fr_22rem]` with no
explicit columns below `lg`, `min-width: auto` on the grid items, and `min-width: auto` on
`<main>`. The result was **8/44 pass, exit 1**, which reproduces the production symptoms:

| width | measurement | production (from WAY-192) |
|---|---|---|
| 1440 | scrollWidth 1660; aside 1308→1660 vs main 80→1360 | scrollWidth 1584; aside 1232→1584 vs main 80→1360 |
| 1280 | scrollWidth 1580; aside 1228→1580 vs main 0→1280 | — |
| 768 | scrollWidth 1204 | — |
| 375 | scrollWidth 1204; wrapper scrollWidth = clientWidth = 1178 (never scrolls) | scrollWidth 1128; wrapper 1104px wide |

The numbers differ slightly from production because the fixture table is wider. The offenders
it reported were `section.min-w-0` and
`div.max-w-full.overflow-x-auto…` (right=1204) below `lg`, and
`aside.min-w-0.rounded-lg…` (right=1580/1660) at `lg+`. The fix for each is the committed one:
`grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem]` plus `min-w-0` on the grid items.

## Screenshots

Full-page PNGs, named `<width>-<slug>.png`, where the slug is `root`, `sort-town-dir-asc`,
`status-Upcoming` or `sort-sale_date-dir-desc`:

- passing run: `/tmp/way-192/{375,768,1280,1440}-<slug>.png` (16 files)
- negative control: `/tmp/way-192-regression/{375,768,1280,1440}-<slug>.png` (16 files)

These live in `/tmp` and are not committed. Re-run the commands above to regenerate them.
