# Tax Lien & Foreclosure Deal-Sourcing Agent — PRD
Dec 6, 2026 · @WOC

## Overview
Finding and tracking a distressed-property lead today is manual: a single-town check (Melrose, MA) took checking 6+ source types by hand and still turned up stale, conflicting data from listing aggregators. This agent automates discovery, verification, and status tracking of tax-lien and foreclosure leads for a configured geography, and surfaces a clean leads list plus the status changes (cancelled, postponed, sold) that currently require re-checking every source by hand.

v1 serves Jordan directly as a personal deal-sourcing tool — the Melrose pilot is the first live use case. The broader goal is a platform offering the same pipeline across any U.S. county.

The real estate downturn is creating more distressed inventory, but most of it is invisible unless someone tracks auctioneer calendars and registry filings day to day.

## Goals and non-goals

### Goals (v1)
1. For a configured geography, discover upcoming foreclosure auctions, tax-title activity, and relevant public notices on a recurring schedule.
2. Normalize every lead into one structured record regardless of source format (HTML table, PDF, newspaper scan).
3. Track each lead's status over its lifecycle and surface changes — new, cancelled, postponed, sold/closed — instead of a static one-time snapshot.
4. Flag confidence/source-trust per lead so low-reliability aggregator data is never presented as fact.
5. Produce one output a person can scan in minutes: a leads table plus a short digest of what changed.

### Non-goals (v1)
- No bidding, no contacting auctioneers, owners, or county offices, no filling out forms.
- No title or legal verification — the agent surfaces leads; a human (or a title company) still runs title and decides whether to bid.
- No purchased county assessor/GIS datasets — v1 pulls only from already-public listing pages and notices.
- No multi-tenant product — v1 is single-user, single-operator.

## Pilot regions
| Region | What it tests |
|---|---|
| Wake County, NC | Structured, machine-readable online tax-sale and foreclosure data — baseline case |
| Cook County, IL | High volume, overlapping city/county jurisdictions — dedup at scale |
| Maricopa County, AZ | Annual lien-auction model distinct from judicial foreclosure — a different legal process type |
| A rural Colorado county | PDF-only, non-tabular public notices — OCR/PDF extraction on messy source data |
| Massachusetts, statewide (originally the Melrose pilot in Middlesex County) | Small-town, fragmented-source case already piloted by hand — a known-good answer to test the agent against |

The Melrose pilot already surfaced findings the agent needs to handle: the auctioneer calendars (Bay State Auction, Harmon Law, Paul E. Saperstein Co.) were reliable; Melrose itself publishes no tax-title list online; a public-notice keyword search came back empty for a town with no active filings; and listing aggregators were wrong on 2 of 2 spot-checked Melrose addresses, still showing resolved sales as active auctions.

## System architecture
A scheduled run fetches every configured source in parallel, extracts a structured record from each, merges duplicates across sources, scores confidence before anything reaches the leads store, and only verified or flagged-unverified leads surface in the dashboard and digest.

### Data sources and access patterns
| Source type | Examples | Access pattern | Reliability |
|---|---|---|---|
| Auctioneer calendars | Bay State Auction, Harmon Law / Commonwealth Auctions, Paul E. Saperstein Co. (**live site is pesco.com — saperstein.com now 301-redirects to an unrelated photography business**), Sullivan & Sullivan | Searchable HTML tables, filter by town/registry | High — primary source for sale date/status |
| County registry / recorder | Middlesex South, Wake County Register of Deeds, Cook County Recorder, Maricopa County Recorder | Book/page lookup by town or party name | High — ground truth for liens and mortgages |
| Public-notice databases | masspublicnotices.org and state equivalents | Keyword + date-range search | High — primary legal notice of record |
| Local newspapers | Melrose Weekly News / localheadlinenews.com and similar | Keyword search or page scrape | Medium — timing varies by publication schedule |
| Treasurer/collector offices | City of Melrose Treasurer, county tax collectors | No API in most small towns; phone/email ask | Medium — authoritative but often manual |
| Land Court / court dockets | masscourts.org and state equivalents | Search by town or party name | High — confirms a foreclosure has started |
| Listing aggregators | RealtyTrac, Foreclosure.com, Auction.com, Hubzu | Scrape/search | Low — frequently stale, treat as hints only |

## Lead lifecycle and status model
A lead is confirmed when it comes directly from a High-tier source, or when a Low/Medium-tier lead is corroborated by a High-tier source matching on address + date (or address + registry reference). Unconfirmed leads are held and flagged — shown separately, never silently merged into the main table — which is what the manual Melrose check found necessary after an aggregator mislabeled two already-resolved sales as active auctions.

Resolved covers four closing sub-statuses, carried through to the output:
- **Cancelled** — the sale never happened (the most common outcome observed in the Melrose pilot: 3 of 4 tracked Melrose auctions were cancelled)
- **Postponed** — rescheduled to a new date; re-enters Upcoming under the new date
- **Closed / sold** — the sale occurred or the property sold conventionally before auction
- **Listed** — resolved onto the open market rather than through a sale

## Extraction schema
| Field | Type | Example | Notes |
|---|---|---|---|
| address | string | 299 Riverside Ave, Medford, MA | Normalized street + town |
| sale_date | date or null | 2026-11-16 | Null for tax-title or listing-only leads |
| sale_time | string or null | 3:00 PM | |
| lead_type | enum | Mortgage foreclosure auction / Tax-title foreclosure / Bank-owned listing / Pre-foreclosure | |
| property_type | string | 2-family, 2,199 sf, 0.14 ac, 2bd/2ba | Free text from source |
| deposit_usd | number or null | 5000 | |
| registry_ref | string or null | Middlesex South Bk 49091, Pg 139 | Used to pull title at the registry |
| status | enum | Upcoming / Postponed / Cancelled / Closed / Listed / Unverified | See lifecycle above |
| source_name | string | Bay State Auction | |
| source_url | string | link | |
| confidence | enum | High / Medium / Low | Source-trust tier, see below |
| first_seen / last_checked | datetime | | Drives the change digest |

## Verification and confidence scoring
Each source is assigned a trust tier once, per source, not per lead:
- **High** — auctioneer calendars, county registries, public-notice databases, Land Court dockets, treasurer/collector offices
- **Medium** — local newspapers (publication-schedule lag)
- **Low** — listing aggregators

A lead inherits High or Medium confidence directly from a High- or Medium-tier source, or is promoted from Low to Medium when a second, higher-tier source corroborates it on address + date or address + registry reference. A Low-confidence lead that stays unconfirmed past 14 days is still shown, but in a clearly separate "unverified" section of the output rather than the main table.

## Output and delivery
- A published leads dashboard — sortable table, filterable by town and status, a confidence tag per row, and a short "what changed" panel. The existing hand-built Melrose Distressed Property Leads page is the v0 version of this.
- A recurring digest at the configured cadence (weekly for Melrose today), leading with what's new or changed in a short table, and saying plainly when nothing changed.
- An immediate alert (v1.1) for a High-confidence new lead inside the user's priority radius.

## Tech stack
- **Orchestration:** a LangGraph graph with one node per pipeline stage (fetch → extract → dedup/merge → verify → publish), matching the pattern already used on Usher and the ContentDNA agent.
- **Fetch layer:** per-source fetcher functions — HTTP + HTML table parse for auctioneer sites, PDF OCR for county notices that are scan-only, keyword search where a source offers one.
- **Extraction:** LLM-based structured extraction against the schema above, with a deterministic parser preferred wherever a source's HTML is already table-shaped, to cut cost and hallucination risk.
- **Storage:** a leads table keyed on a dedup fingerprint (normalized address + county/town), with status history as an append-only log so "what changed since last check" is a diff, not a guess.
- **Scheduling:** a recurring job per configured geography, the same mechanism as the existing weekly Melrose monitor.
- **Output:** the existing artifact/dashboard pattern for the table, plus a templated digest.

## Risks and open questions
- Terms of service: several auctioneer and aggregator sites may restrict automated access; v1 should default to sources with public search tools and treat scraping as a case-by-case legal check before scaling past the pilot counties. **Done 2026-12-10** for Bay State Auction and Paul E. Saperstein Co. (neither publishes a ToS; low risk at the current once-a-week footprint): see [SOURCE_TOS_REVIEW.md](SOURCE_TOS_REVIEW.md). Each future source still needs its own check, recorded in that doc and in `SOURCE_POLICIES`.
- Rate limits / blocking on repeated automated checks against small-town sites with no API.
- Per-county variability: each pilot county was chosen because its format differs (structured, PDF-only, high-volume, lien-auction vs. judicial foreclosure); the extraction layer needs source adapters, not one parser for all.
- Aggregator false positives are the single biggest quality risk observed so far — 2 of 2 spot-checked Melrose aggregator addresses were already-resolved sales mislabeled as active auctions.
- Who verifies before money moves: the agent's confidence score is not legal or title clearance — a human, or an attorney, still needs to confirm at the registry before bidding.

## Milestones
1. **v0 (done)** — manual one-town pilot (Melrose, MA); proved the source list and the dashboard/digest format work.
2. **v0.5 (shipped 2026-12-10, real status below)** — automated 2 of the 3 planned auctioneer
   sources end to end; the third is a known limitation, not silently faked:
   - **Bay State Auction** (baystateauction.com) — working. Deterministic parser reads the
     server-rendered `var Auctions = [...]` JS array on the MA auctions page; keeps every
     Massachusetts row (state MA, non-empty town).
     **Geography update (WAY-31/WAY-59):** the target geography was all of Middlesex County,
     MA, defined solely in `src/lib/geography.ts`.
     **WAY-104 geography update:** the target geography is now all of Massachusetts (statewide).
     No municipality list is kept; `isInTargetArea` accepts any lead with a town, and sources
     enforce state = MA at parse time. No extra requests (sources already fetch one statewide page).
   - **Paul E. Saperstein Co.** — working, but at **pesco.com**, not saperstein.com (that domain
     now 301-redirects to an unrelated photography business and is dead). Deterministic HTML
     parser (cheerio) reads the real-estate auction calendar page. Registry book/page is not
     extracted from this source — it only appears inside a linked PDF legal notice, and PDF
     parsing is out of scope for v0.5 (see below), so `registry_ref` is null for pesco.com leads.
   - **Harmon Law** (harmonlaw.com) — **dropped** (WAY-30: unreachable from every network
     tried); the stub fetcher was removed in WAY-103.
   - **Sullivan & Sullivan Auctioneers** (sullivan-auctioneers.com) — **implemented** (WAY-103).
     Deterministic cheerio parser over the list-view table on the Massachusetts page
     (`/massachusetts/`), found by header text. Deposit and registry ref are null (they only
     appear in PDF legal notices). Municipal "Town of …" sales are tagged Tax-title foreclosure.
     The page has 37 rows with three duplicated auction IDs (Stoughton 21742, New Bedford 22150,
     Westwood 22071); the parser dedupes by street+town and by auction ID, yielding 34 leads.
     Under the statewide target area (WAY-104) all 34 are in area.
   - Confirmed via an actual live pipeline run against the production Neon database on
     2026-12-10: 8 real leads stored (5 from Bay State Auction, 3 from pesco.com) across
     Middlesex-area towns (pre-WAY-104 scope) — none of Melrose itself, consistent with the v0 pilot's finding that
     Melrose publishes no active tax-title list and often has no live auctions.
   - Shipped: Next.js/TypeScript app, Postgres schema (leads + append-only
     `lead_status_history` + `pipeline_runs`), confidence scoring exactly per the "Verification
     and confidence scoring" section (promotion logic is implemented and unit-testable but not
     yet exercised by live data, since v0.5 has no Low-tier source), sortable/filterable leads
     dashboard with a confidence badge and "what changed" panel, a separate always-shown
     Unverified section, a weekly digest generator that states plainly when nothing changed, and
     a Vercel Cron-triggered `/api/cron` route (Monday 8am ET) guarded by `CRON_SECRET`.
   - Not done in v0.5 (intentionally out of scope per this PRD, not a shortfall): PDF OCR of
     legal notices, Land Court/masscourts.org docket scraping, listing-aggregator adapters. An
     LLM structured-extraction fallback was also not built — both working sources were
     structured enough for deterministic parsing alone, so the fallback path is unused for now.
   - Success criterion ("matches the hand-built leads list with zero missed High-confidence leads
     over 4 weeks") has not yet been measured — that requires running the weekly cron for a full
     month and comparing against a hand check, which hasn't happened yet as of this writing.
3. **v1** — add Wake County, NC and the rural Colorado county, to prove the source-adapter model across a structured source and a PDF-only source.
4. **v1.5** — add Cook County, IL and Maricopa County, AZ, to prove dedup at volume and a lien-auction legal model.
5. **v2** — evaluate productizing beyond personal use (multi-county configuration, multi-user).

## MA legal reference (for deal screening, added 2026-12-10)
- Tax title interest: 8% simple/yr for titles entered on/after Nov 1 2024; 16% for titles entered before that date (M.G.L. c.60 §62).
- Interest accrues only on the principal stated in the Instrument of Assignment — any premium bid above that at a treasurer's auction earns nothing and is not refunded on redemption.
- Cannot file to foreclose until 6 or 12 months after the taking/assignment (12mo standard post-2024 reform, some exceptions).
- No statute of limitations on filing — titles can sit for years before foreclosure is filed.
- Post-foreclosure, excess equity above the total debt must be returned to the former owner (post *Tyler v. Hennepin County*, M.G.L. c.60 §64A) — no windfall equity grab; upside is capped near principal + interest + costs unless market value is at/below what's owed.
