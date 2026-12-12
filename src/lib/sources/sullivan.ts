// Sullivan & Sullivan Auctioneers (https://sullivan-auctioneers.com) — High-tier auctioneer calendar.
//
// The Massachusetts page lists each auction twice: a photo card and a list-view table row.
// We parse only the table, found by its header text (`Date | Status | Street | City, ST |
// Description`, verbatim from the page as fetched 2026-12-11 via a markdown converter; raw
// tags/classes were not observable, so <th> and <td> header cells are both handled; the fixture
// __fixtures__/sullivan-ma.html is a real capture of the table, taken 2026-12-11). Only the Date
// cell links to the detail page: /auction/{ID}/{slug}/. IDs are not unique per row, so we dedupe
// by street+town, and also by ID when one auction is listed both as a "Held at" venue row and at
// its real street (Westwood-style; the street, city text and description all differ). The fixture
// has 37 rows and three duplicated IDs (21742, 22150, 22071); because the target area is
// statewide since WAY-104, every Massachusetts row is kept and the duplicates collapse 37 -> 34.
//
// Municipal rows ("Town of X, MA", street "Held at <venue>") are multi-property tax-title sales:
// the venue is not the property, so street/address are built from town + description and the
// venue goes into status_note.
//
// Postponed sales show the old date (no year) then the new date (with year) in one cell, and
// appear again as an `on` row at the new date with the same ID; both collapse to one lead.
// Deposit and registry refs exist only in PDF legal notices, so they are null here.

import * as cheerio from "cheerio";
import type { ExtractedLead, LeadStatus, LeadType, SourceResult } from "../types";
import {
  cleanStreet,
  collapseWs,
  dedupFingerprint,
  displayAddress,
  normalizeTown,
  parseMonthNameDate,
  parseTime,
} from "../normalize";
import { canonicalTargetTown, isInTargetArea } from "../geography";
import { fetchText } from "./http";

export const SOURCE_NAME = "Sullivan & Sullivan Auctioneers";
export const SOURCE_ORIGIN = "https://sullivan-auctioneers.com";
export const SOURCE_PAGE = "https://sullivan-auctioneers.com/massachusetts/";

export interface ParsedDateCell {
  sale_date: string | null;
  sale_time: string | null;
  /** Set when the cell carries an old and a new date. */
  status_note: string | null;
}

/** "Fri. Dec. 11 at 2 pm Tue. Jan. 19, 2027 at 12 pm" -> new date 2027-01-19, "12:00 PM". */
export function parseDateCell(raw: string): ParsedDateCell {
  const text = collapseWs(raw);
  const segments = text
    .split(/(?=\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\.?\s+[A-Za-z]{3,9}\.?\s+\d)/)
    .map((s) => collapseWs(s))
    .filter(Boolean);
  const last = segments.length ? segments[segments.length - 1] : text;
  const sale_date = parseMonthNameDate(last);
  const atIdx = last.lastIndexOf(" at ");
  const sale_time = parseTime(atIdx >= 0 ? last.slice(atIdx + 4) : "");
  const status_note = segments.length > 1 ? `Postponed from ${segments[0]}` : null;
  return { sale_date, sale_time, status_note };
}

export interface ParsedCity {
  town: string;
  state: string | null;
  municipal: boolean;
  /** Raw remainder (prefix and state stripped); pass to canonicalTargetTown. */
  raw: string;
}

/** "Town of TOWNSEND, MA" -> { town: "Townsend", state: "MA", municipal: true }. */
export function parseCityCell(cell: string): ParsedCity {
  let text = collapseWs(cell);
  let state: string | null = null;
  const st = text.match(/,\s*([A-Za-z]{2})\s*$/);
  if (st) {
    state = st[1].toUpperCase();
    text = text.slice(0, st.index).trim();
  }
  const prefix = /^(town|city)\s+of\s+/i;
  const municipal = prefix.test(text);
  const raw = text.replace(prefix, "").trim();
  // Canonical name via geography.ts (statewide since WAY-104: any municipality resolves).
  const town = canonicalTargetTown(raw) ?? normalizeTown(raw);
  return { town, state, municipal, raw };
}

export function mapStatus(raw: string): { status: LeadStatus; note: string | null } {
  const s = collapseWs(raw).toLowerCase();
  if (s === "on") return { status: "Upcoming", note: null };
  if (s.startsWith("postpone")) return { status: "Postponed", note: null };
  if (s.startsWith("cancel")) return { status: "Cancelled", note: null };
  if (/sold|buy.?back|closed/.test(s)) return { status: "Closed", note: null };
  return { status: "Upcoming", note: s ? collapseWs(raw) : null };
}

export interface SullivanRow {
  date: string;
  href: string | null;
  status: string;
  street: string;
  city: string;
  description: string;
}

function absoluteUrl(href: string | null): string | null {
  if (!href) return null;
  try {
    return new URL(href, SOURCE_ORIGIN).toString();
  } catch {
    return null;
  }
}

/** Convert a table row to a lead; null if the row is out of area / not Massachusetts. */
export function rowToLead(row: SullivanRow): ExtractedLead | null {
  const city = parseCityCell(row.city);
  if (city.state !== "MA") return null;
  // Statewide (WAY-104): geography.ts owns the in-area rule; we only supply the town.
  if (!isInTargetArea({ town: city.town, registry_ref: null })) return null;
  const canonical = city.town;

  const { sale_date, sale_time, status_note: dateNote } = parseDateCell(row.date);
  const { status, note: statusNote } = mapStatus(row.status);
  const description = collapseWs(row.description);
  const rawStreet = collapseWs(row.street);
  const municipal = city.municipal || /^held at\b/i.test(rawStreet);
  // Municipal sales cover many properties; "Held at ..." is the venue, not the property.
  const street = municipal
    ? `Town of ${canonical} tax-title auction: ${description}`
    : cleanStreet(row.street);
  const address = municipal
    ? `Town of ${canonical} tax-title auction (${description}), ${canonical}, MA`
    : displayAddress(street, canonical, "MA");
  const venueNote = municipal && rawStreet ? `Venue: ${rawStreet}` : null;
  const text = `${street} ${description}`;

  let lead_type: LeadType = "Mortgage foreclosure auction";
  if (municipal || /tax\s*title|tax taking/i.test(text)) lead_type = "Tax-title foreclosure";
  else if (/183A|condominium association/i.test(text)) lead_type = "Condo lien foreclosure auction";

  return {
    address,
    street,
    town: canonical,
    sale_date,
    sale_time,
    lead_type,
    property_type: description,
    deposit_usd: null,
    registry_ref: null,
    status,
    source_name: SOURCE_NAME,
    source_url: absoluteUrl(row.href) ?? SOURCE_PAGE,
    status_note: [venueNote, dateNote, statusNote].filter(Boolean).join("; ") || null,
  };
}

/** Auction ID from a detail link: /auction/{ID}/{slug}/. */
export function auctionId(href: string | null): string | null {
  return href?.match(/\/auction\/(\d+)\//)?.[1] ?? null;
}

/** A lead plus the row facts the dedup needs; the ID and venue flag stay out of ExtractedLead. */
export interface TaggedLead {
  lead: ExtractedLead;
  id: string | null;
  /** Municipal venue row: street "Held at ..." or a "Town/City of" city cell. */
  venue: boolean;
}

function isVenueRow(row: SullivanRow): boolean {
  return parseCityCell(row.city).municipal || /^held at\b/i.test(collapseWs(row.street));
}

const POSTPONED_NOTE = /Postponed from [^;]*/;

/**
 * Pass A: the same auction ID listed once as a venue row ("Held at ...", "Town of X") and once at
 * its real street in the same town is one property; keep the street row, mark it tax-title and
 * keep the venue as a note. Venue-only groups are left alone (multi-property sales).
 * Pass B: collapse rows with the same street+town, keeping the latest sale date (on a tie, the
 * row that is not Postponed) and carrying over any "Postponed from ..." note.
 */
export function pickPerProperty(items: TaggedLead[]): ExtractedLead[] {
  const dropped = new Set<TaggedLead>();
  const upgraded = new Map<TaggedLead, ExtractedLead>();
  const groups = new Map<string, TaggedLead[]>();
  for (const it of items) {
    if (!it.id) continue;
    const key = `${it.id}|${it.lead.town}`;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  for (const group of groups.values()) {
    const venues = group.filter((g) => g.venue);
    const real = group.filter((g) => !g.venue);
    if (!venues.length || !real.length) continue;
    const venueNote = venues
      .map((v) => v.lead.status_note?.match(/Venue: [^;]*/)?.[0])
      .find(Boolean);
    for (const v of venues) dropped.add(v);
    for (const r of real) {
      upgraded.set(r, {
        ...r.lead,
        lead_type: "Tax-title foreclosure",
        status_note: [venueNote, r.lead.status_note].filter(Boolean).join("; ") || null,
      });
    }
  }

  const byFp = new Map<string, ExtractedLead>();
  for (const it of items) {
    if (dropped.has(it)) continue;
    const l = upgraded.get(it) ?? it.lead;
    const fp = dedupFingerprint(l.street, l.town);
    const prev = byFp.get(fp);
    if (!prev) {
      byFp.set(fp, l);
      continue;
    }
    const a = l.sale_date ?? "";
    const b = prev.sale_date ?? "";
    const takeNew = a > b || (a === b && prev.status === "Postponed" && l.status !== "Postponed");
    const [win, lose] = takeNew ? [l, prev] : [prev, l];
    const carried = lose.status_note?.match(POSTPONED_NOTE)?.[0];
    const note =
      carried && !win.status_note?.includes(carried)
        ? [win.status_note, carried].filter(Boolean).join("; ")
        : win.status_note;
    byFp.set(fp, { ...win, status_note: note });
  }
  return [...byFp.values()];
}

const REQUIRED_HEADERS = ["date", "status", "street", "description"];

/** Extract rows from the table whose header cells include date/status/street/description. */
export function extractRows(html: string): SullivanRow[] {
  const $ = cheerio.load(html);
  const rows: SullivanRow[] = [];
  $("table").each((_, table) => {
    if (rows.length) return;
    const trs = $(table).find("tr").toArray();
    const headerTr = trs.find((tr) => $(tr).find("th").length > 0) ?? trs[0];
    if (!headerTr) return;
    const headers = $(headerTr)
      .children("th,td")
      .map((__, c) => collapseWs($(c).text()).toLowerCase())
      .get();
    if (!REQUIRED_HEADERS.every((h) => headers.includes(h))) return;
    const dateIdx = headers.indexOf("date");
    const statusIdx = headers.indexOf("status");
    const streetIdx = headers.indexOf("street");
    const descIdx = headers.indexOf("description");
    const cityIdx = headers.findIndex((h) => h.startsWith("city"));
    for (const tr of trs) {
      if (tr === headerTr) continue;
      const tds = $(tr).children("td");
      if (tds.length === 0) continue;
      const cell = (i: number) => (i >= 0 && i < tds.length ? collapseWs($(tds[i]).text()) : "");
      const href =
        $(tds[dateIdx]).find("a[href*='/auction/']").first().attr("href") ?? null;
      rows.push({
        date: cell(dateIdx),
        href,
        status: cell(statusIdx),
        street: cell(streetIdx),
        city: cell(cityIdx),
        description: cell(descIdx),
      });
    }
  });
  return rows;
}

export function parseSullivanPage(html: string): { totalRows: number; leads: ExtractedLead[] } {
  const rows = extractRows(html);
  const tagged: TaggedLead[] = [];
  for (const row of rows) {
    const lead = rowToLead(row);
    if (lead) tagged.push({ lead, id: auctionId(row.href), venue: isVenueRow(row) });
  }
  return { totalRows: rows.length, leads: pickPerProperty(tagged) };
}

export async function fetchSullivan(): Promise<SourceResult> {
  const res = await fetchText(SOURCE_PAGE);
  if (!res.ok) return { ok: false, source: SOURCE_NAME, reason: res.reason, detail: res.detail };
  try {
    const { totalRows, leads } = parseSullivanPage(res.text);
    if (totalRows === 0) {
      return {
        ok: false,
        source: SOURCE_NAME,
        reason: "parse_error",
        detail: "No auction table (Date/Status/Street/Description) found — page layout may have changed",
      };
    }
    return { ok: true, source: SOURCE_NAME, totalRows, leads };
  } catch (err) {
    return { ok: false, source: SOURCE_NAME, reason: "parse_error", detail: (err as Error).message };
  }
}
