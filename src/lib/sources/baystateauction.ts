// Bay State Auction (https://www.baystateauction.com) — High-tier auctioneer calendar.
//
// The state page server-renders a `<script>var Auctions = [ {...}, ... ]</script>` array.
// It is near-JSON (double-quoted keys/values) but has trailing commas before `}`/`]`, so we
// strip those and then JSON.parse. Each object: id, dte, text, date, state, address, city,
// deposit, link, past, jumpto.
//
// Postponed sales appear twice: the original row with "(Postponed to MM-DD-YYYY @ h:mm AM)"
// and a continuation row at the new date with "(Continued From MM-DD-YYYY)". Both rows share
// an address, so they collapse to one lead (see pickPerProperty).

import type { ExtractedLead, LeadStatus, LeadType, SourceResult } from "../types";
import {
  cleanStreet,
  collapseWs,
  dedupFingerprint,
  displayAddress,
  normalizeTown,
  parseMoney,
  parseMonthNameDate,
  parseNumericDate,
  parseTime,
  stripTags,
} from "../normalize";
import { canonicalTargetTown, isInTargetArea, isTargetRegistry } from "../geography";
import { fetchText } from "./http";

export const SOURCE_NAME = "Bay State Auction";
export const SOURCE_PAGE = "https://www.baystateauction.com/auctions/state/ma";

export interface BayStateRaw {
  id: string;
  dte?: string;
  text?: string;
  date?: string;
  state?: string;
  address?: string;
  city?: string;
  deposit?: string;
  link?: string;
  past?: string;
  jumpto?: string;
}

/** Extract and parse the `var Auctions = [...]` array from the page HTML. */
export function extractAuctionsArray(html: string): BayStateRaw[] {
  const m = html.match(/var\s+Auctions\s*=\s*(\[[\s\S]*?\])\s*;?\s*<\/script>/);
  if (!m) throw new Error("`var Auctions = [...]` block not found in page");
  // Remove trailing commas before a closing brace/bracket (outside strings in practice: the
  // values never contain ",}" / ",]").
  const jsonish = m[1].replace(/,\s*([}\]])/g, "$1");
  const parsed: unknown = JSON.parse(jsonish);
  if (!Array.isArray(parsed)) throw new Error("Auctions block is not an array");
  return parsed as BayStateRaw[];
}

const REGISTRY_RE = /\b([A-Z]+(?:\s+[A-Z]+)?)\s*:\s*Bk\.?\s*(\d+)\s*,\s*Pg\.?\s*(\d+)/;

export function parseRegistryRef(text: string): string | null {
  const m = text.match(REGISTRY_RE);
  if (!m) return null;
  const district = m[1].toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
  return `${district} Bk ${m[2]}, Pg ${m[3]}`;
}

function inferLeadType(text: string): LeadType {
  if (/183A|condominium association|condo lien/i.test(text)) return "Condo lien foreclosure auction";
  if (/tax\s*title|tax taking/i.test(text)) return "Tax-title foreclosure";
  return "Mortgage foreclosure auction";
}

interface ParsedDate {
  sale_date: string | null;
  sale_time: string | null;
  status: LeadStatus;
  note: string | null;
}

/**
 * The `date` field is "Weekday, Month DD, YYYY @ h:mm pm" optionally followed by a
 * `<span class='attention'>...</span>` flag: CANCELLED, 3rd Party Sale,
 * (Postponed to 12-29-2026 @ 10:00 AM), (Continued From 12-10-2026).
 */
export function parseDateField(raw: string): ParsedDate {
  const flagMatch = raw.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
  const flag = flagMatch ? stripTags(flagMatch[1]) : "";
  const base = collapseWs(raw.replace(/<span[\s\S]*$/i, ""));
  let sale_date = parseMonthNameDate(base);
  let sale_time = parseTime(base.split("@")[1] ?? "");
  let status: LeadStatus = "Upcoming";

  if (/cancel/i.test(flag)) {
    status = "Cancelled";
  } else if (/3rd party sale|third party|sold/i.test(flag)) {
    status = "Closed";
  } else if (/postponed to/i.test(flag)) {
    // Report the rescheduled date, which is the one that matters going forward.
    status = "Postponed";
    sale_date = parseNumericDate(flag) ?? sale_date;
    sale_time = parseTime(flag.split("@")[1] ?? "") ?? sale_time;
  } else if (/continued from/i.test(flag)) {
    // This row already carries the new date; the source still flags it as rescheduled.
    status = "Postponed";
  }
  return { sale_date, sale_time, status, note: flag || null };
}

function detailUrl(link: string | undefined, id: string): string {
  const m = link?.match(/href=['"]([^'"]+)['"]/);
  return m ? m[1] : `https://www.baystateauction.com/auctions/${id}`;
}

export function toLead(raw: BayStateRaw): ExtractedLead {
  const text = collapseWs(raw.text ?? "");
  const registry_ref = parseRegistryRef(text);
  const property_type = collapseWs(text.replace(REGISTRY_RE, "")).replace(/[,\s]+$/, "") || text;
  const { sale_date, sale_time, status, note } = parseDateField(raw.date ?? "");
  const town = normalizeTown(raw.city ?? "");
  const street = cleanStreet(raw.address ?? "");
  return {
    address: displayAddress(street, town, (raw.state ?? "MA").trim() || "MA"),
    street,
    town,
    sale_date,
    sale_time,
    lead_type: inferLeadType(text),
    property_type,
    deposit_usd: parseMoney(raw.deposit),
    registry_ref,
    status,
    source_name: SOURCE_NAME,
    source_url: detailUrl(raw.link, raw.id),
    status_note: note,
  };
}

export function isInArea(lead: ExtractedLead): boolean {
  return isInTargetArea(lead);
}

/**
 * Collapse multiple rows for the same property (postponement pairs) into one lead: keep the
 * row with the latest sale date; on a tie prefer the continuation row over the
 * "Postponed to" row (they carry the same new date) since its URL is the live listing.
 */
export function pickPerProperty(leads: ExtractedLead[]): ExtractedLead[] {
  const byFp = new Map<string, ExtractedLead>();
  for (const l of leads) {
    const fp = dedupFingerprint(l.street, l.town);
    const prev = byFp.get(fp);
    if (!prev) {
      byFp.set(fp, l);
      continue;
    }
    const a = prev.sale_date ?? "";
    const b = l.sale_date ?? "";
    if (b > a || (b === a && /continued from/i.test(l.status_note ?? ""))) byFp.set(fp, l);
  }
  return [...byFp.values()];
}

export function parseBayStatePage(html: string): { totalRows: number; leads: ExtractedLead[] } {
  const rows = extractAuctionsArray(html);
  // Check the raw city: normalizeTown drops the parent town in "NORTH CHELMSFORD (Chelmsford)".
  const kept = rows.filter(
    (raw) =>
      canonicalTargetTown(raw.city ?? "") !== null ||
      isTargetRegistry(parseRegistryRef(collapseWs(raw.text ?? ""))),
  );
  return { totalRows: rows.length, leads: pickPerProperty(kept.map(toLead)) };
}

export async function fetchBayStateAuction(): Promise<SourceResult> {
  const res = await fetchText(SOURCE_PAGE);
  if (!res.ok) return { ok: false, source: SOURCE_NAME, reason: res.reason, detail: res.detail };
  try {
    const { totalRows, leads } = parseBayStatePage(res.text);
    return { ok: true, source: SOURCE_NAME, totalRows, leads };
  } catch (err) {
    return { ok: false, source: SOURCE_NAME, reason: "parse_error", detail: (err as Error).message };
  }
}
