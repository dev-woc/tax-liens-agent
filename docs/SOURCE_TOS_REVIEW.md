# Source Terms-of-Service Review (WAY-29)

Reviewed: **2026-12-10**. Code counterpart: `src/lib/sources/policy.ts` (`SOURCE_POLICIES`), enforced by `src/lib/sources/policy.test.ts`.

> Not legal advice. This records what the sites publish. It does not establish whether either company would object by email or by contract outside their websites (not verified).

## Bay State Auction (baystateauction.com)

- **Date reviewed:** 2026-12-10
- **URLs checked:**
  - https://www.baystateauction.com/auctions/state/ma
  - https://www.baystateauction.com/terms
  - https://www.baystateauction.com/privacy-policy
  - https://www.baystateauction.com/things-to-know/
  - https://baystateauction.com/robots.txt (301 to http://www.baystateauction.com/robots.txt)
- **ToS found:** none published. The footer links only a Privacy Policy and "Things To Know". `/terms` returns the homepage, not a terms page.
- **Privacy Policy:** "Effective September 14, 2015. (Updated September 20, 2024)". Does not mention scraping, bots, automated access, reuse or commercial use.
- **robots.txt:** could not be confirmed to exist. The www URL returned homepage HTML instead of a robots file. No directive blocking crawling found.
- **Copyright:** "Copyright 2026 Bay State Auction Co., Inc. All Rights Reserved".
- **Accuracy notes:** "Sometimes other websites will list our auctions on their calendars, but their information may not be up to date"; "Always check the status of the auction you are interested in attending at the Bay State Auction website."; "Postponements and cancellations can happen up to the last minute."
- **Footprint:** one GET per run via `src/lib/sources/http.ts`, weekly cron (`0 13 * * 1`), plus the manual `/api/run` trigger. One statewide page, filtered to MA (statewide); adding towns adds no requests.
- **Verdict:** low risk at the current footprint.

## Paul E. Saperstein Co. (pesco.com)

- **Date reviewed:** 2026-12-10
- **URLs checked:**
  - https://www.pesco.com/page-sitemap.xml
  - https://www.pesco.com/real-estate-auction-calendar/
  - https://www.pesco.com/register/
  - https://www.pesco.com/robots.txt
- **ToS found:** none published. The page sitemap lists 31 URLs, none a terms, privacy, legal or disclaimer page. A web search found no ToS for pesco.com (the "Pesco" terms pages found belong to unrelated companies: pesco.co.za, pesco-holding.com, pesco.ru).
- **robots.txt:** `User-agent: *`, empty `Disallow:` (whole site may be crawled), `Sitemap: https://www.pesco.com/sitemap_index.xml`.
- **Copyright:** "© Paul E. Saperstein Auctioneers & Appraisers, all rights reserved."
- **Disclaimer on listings:** "Neither Auctioneer nor Attorney nor Mortgagee makes any representations as to the accuracy of the information contained herein."
- **Register page:** tells bidders to "follow the Terms and Conditions for that specific Auction". This governs bidding, not use of the website, and links no site-wide terms.
- **Footprint:** same as above; one statewide page per run, once a week.
- **Verdict:** low risk at the current footprint.

## Sullivan & Sullivan Auctioneers (sullivan-auctioneers.com)

- **Date reviewed:** 2026-12-11 (WAY-103)
- **URLs checked:**
  - https://sullivan-auctioneers.com/
  - https://sullivan-auctioneers.com/calendar/
  - https://sullivan-auctioneers.com/massachusetts/
  - https://sullivan-auctioneers.com/auction-results/
  - https://sullivan-auctioneers.com/robots.txt
- **ToS found:** none published. No terms or privacy link appears in the header or footer.
- **robots.txt:** exactly `User-agent: *` and `Crawl-delay: 30`. Nothing is disallowed. A 30-second crawl delay is irrelevant at 1 request per day.
- **Copyright:** "© 2026 Sullivan & Sullivan Auctioneers, LLC. All rights reserved."
- **Footprint:** one GET per weekly run, of the MA page only (`/massachusetts/`). No detail pages or legal-notice PDFs (`/public_docs/…`) are fetched.
- **Markup:** the MA page has 37 list rows; 3 auction IDs repeat (Stoughton 21742, New Bedford 22150, Westwood 22071), so the page parses to 34 leads. The target area is statewide since WAY-104, so all 34 are in area. The fixture `src/lib/sources/__fixtures__/sullivan-ma.html` is a real capture of the `<table>` taken 2026-12-11 (node `fetch` with the project User-Agent; curl is not available to the coding agent). Header cells are bare `<th>` inside `<thead>`. The parser locates the table by its header text. Westwood's venue row and street row are merged by auction ID.
- **Verdict:** low risk at the current footprint.

## Harmon Law

Dropped per WAY-30 (unreachable everywhere); removed in WAY-103. `git revert` of the WAY-103 change restores the stub.

## Re-review triggers

Do a new review (and update `SOURCE_POLICIES`) if any of these happen:

1. More than 1 request per source per day.
2. Fetching detail pages or the pesco Legal Notice PDFs (each auction adds a request).
3. Republishing listing text to third parties, or going multi-user (PRD v2).
4. A ToS appearing on any reviewed site.
5. Adding any new source.
