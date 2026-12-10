// Paul E. Saperstein Co. — https://www.pesco.com (High-tier auctioneer calendar).
//
// NOTE: the PRD originally listed saperstein.com, which now 301-redirects to an unrelated
// photography business. pesco.com is the company's real current site.
//
// The real-estate calendar is server-rendered (Divi theme). Each auction is:
//   <h2><a href="/servlet/AuctionInfo.do?auctionId=NNNN">Town, MA - Description</a></h2>
//   ...next row...
//   <div class="et_pb_text_inner">
//     <strong>Dec. 22, 2026, 11:00 AM</strong>             (or)
//     <strong><span>Auction is Postponed</span></strong> — <strong>Dec. 10, 2026, 11:00 AM</strong>
//     <strong><span>Auction is Sold|Cancelled</span></strong>   (no date)
//     <br/><strong>4 Heritage Way, North Reading, MA 01864</strong>
//     <div class="auction-description">sale type / description / Terms of Sale (deposit)</div>
//     <a href="/servlet/AuctionInfo.do?auctionId=NNNN">More Information</a>
//     — <a href="/servlet/PrepareDownloadContent.do?...">... - Legal Notice</a>   (PDF)
//
// TODO (out of scope for v0.5 per PRD): registry book/page lives only in the Legal Notice
// PDF; extracting it needs PDF parsing/OCR, so registry_ref is null for this source.

import * as cheerio from "cheerio";
import type { ExtractedLead, LeadStatus, LeadType, SourceResult } from "../types";
import {
  cleanStreet,
  collapseWs,
  displayAddress,
  normalizeTown,
  parseMoney,
  parseMonthNameDate,
  parseNumericDate,
  parseTime,
} from "../normalize";
import { isInTargetArea } from "../geography";
import { fetchText } from "./http";

export const SOURCE_NAME = "Paul E. Saperstein Co.";
export const SOURCE_ORIGIN = "https://www.pesco.com";
export const SOURCE_PAGE = `${SOURCE_ORIGIN}/real-estate-auction-calendar/`;

const ADDRESS_RE = /,?\s*(MA|NH|RI|ME|VT|CT)\s+(\d{5})(?:-\d{4})?\s*$/;

function auctionIdFrom(href: string | undefined): string | null {
  const m = href?.match(/auctionId=(\d+)/);
  return m ? m[1] : null;
}

/** "North Reading, MA- Single Family Home" -> { town: "North Reading", desc: "Single Family Home" } */
export function parseHeading(h: string): { town: string | null; desc: string } {
  const text = collapseWs(h);
  const dash = text.search(/\s*-\s*/);
  const left = dash >= 0 ? text.slice(0, dash) : text;
  const desc = dash >= 0 ? collapseWs(text.slice(dash).replace(/^\s*-\s*/, "")) : "";
  const town = collapseWs(left.replace(/,?\s*(MA|NH|RI|ME|VT|CT)\s*$/i, "")) || null;
  return { town, desc };
}

/**
 * Split "4 Heritage Way, North Reading, MA 01864" into street + town + state. Uses the town
 * from the heading when it appears in the address (handles "212 Fisher Street, #A7 North
 * Attleboro, MA 02760" where the comma placement is irregular); otherwise falls back to the
 * last comma-separated segment before the state.
 */
export function splitAddress(
  raw: string,
  headingTown: string | null,
): { street: string; town: string; state: string } | null {
  const text = collapseWs(raw);
  const m = text.match(ADDRESS_RE);
  if (!m) return null;
  const state = m[1];
  const beforeState = text.slice(0, m.index).replace(/[,\s]+$/, "");
  if (headingTown) {
    const idx = beforeState.toLowerCase().lastIndexOf(headingTown.toLowerCase());
    if (idx > 0) {
      return {
        street: cleanStreet(beforeState.slice(0, idx)),
        town: normalizeTown(headingTown),
        state,
      };
    }
  }
  const lastComma = beforeState.lastIndexOf(",");
  if (lastComma < 0) return null;
  return {
    street: cleanStreet(beforeState.slice(0, lastComma)),
    town: normalizeTown(beforeState.slice(lastComma + 1)),
    state,
  };
}

function inferLeadType(saleHeading: string): LeadType {
  if (/183A/i.test(saleHeading)) return "Condo lien foreclosure auction";
  if (/tax\s*title/i.test(saleHeading)) return "Tax-title foreclosure";
  return "Mortgage foreclosure auction";
}

export interface PescoBlock {
  auctionId: string | null;
  heading: string;
  strongs: string[];
  description: string;
}

export function parseBlock(b: PescoBlock): ExtractedLead | null {
  const { town: headingTown, desc: headingDesc } = parseHeading(b.heading);
  const addrText = b.strongs.find((s) => ADDRESS_RE.test(s));
  if (!addrText) return null;
  const addr = splitAddress(addrText, headingTown);
  if (!addr) return null;

  const flags = b.strongs.filter((s) => s !== addrText);
  const flagText = flags.join(" | ");
  let status: LeadStatus = "Upcoming";
  if (/auction is cancel/i.test(flagText)) status = "Cancelled";
  else if (/auction is sold/i.test(flagText)) status = "Closed";
  else if (/postpon/i.test(flagText) || /THIS SALE HAS BEEN POSTPONED/i.test(b.description)) {
    status = "Postponed";
  }

  const dateStrong = flags.find((s) => parseMonthNameDate(s));
  let sale_date = dateStrong ? parseMonthNameDate(dateStrong) : null;
  let sale_time = dateStrong ? parseTime(dateStrong.split(/\d{4},?/)[1] ?? "") : null;

  // "THIS SALE HAS BEEN POSTPONED UNTIL 12/23/26 @3PM" -> use the new date.
  const pp = b.description.match(/POSTPONED\s+(?:UNTIL|TO)\s+([0-9/-]+)\s*(?:@\s*([0-9:]+\s*[AP]\.?M\.?))?/i);
  if (pp) {
    status = status === "Upcoming" ? "Postponed" : status;
    sale_date = parseNumericDate(pp[1]) ?? sale_date;
    if (pp[2]) sale_time = parseTime(pp[2]) ?? sale_time;
  }
  // Sold/Cancelled rows carry no date on the calendar, so sale_date is usually null for them.

  // Sale-type line is the first bold text in the description.
  const saleHeading = b.description.split(/A deposit|Terms of Sale/i)[0];
  const depositMatch = b.description.match(/deposit of\s*(\$[\d,]+(?:\.\d{2})?)|(\$[\d,]+(?:\.\d{2})?)\s*deposit/i);
  const bodyDesc = collapseWs(
    b.description
      .replace(/Terms of Sale:[\s\S]*$/i, "")
      .replace(/THIS SALE HAS BEEN POSTPONED\s+(?:UNTIL|TO)\s+[0-9/-]+\s*(?:@\s*[0-9:]+\s*[AP]\.?M\.?)?/i, "")
      .replace(/^\s*(Mortgagee'?s'? Sale[^.]*?(Public Auction|Real Estate)|Sale of Real Estate Under M\.G\.L\.\s*c\.\s*183A:6|MORTGAGEE'S SALE OF LEASEHOLD ESTATE AT PUBLIC AUCTION)/i, ""),
  );
  const property_type = collapseWs(
    [headingDesc, bodyDesc.length > 240 ? `${bodyDesc.slice(0, 237)}...` : bodyDesc]
      .filter(Boolean)
      .join(" — "),
  );

  return {
    address: displayAddress(addr.street, addr.town, addr.state),
    street: addr.street,
    town: addr.town,
    sale_date,
    sale_time,
    lead_type: inferLeadType(saleHeading),
    property_type,
    deposit_usd: depositMatch ? parseMoney(depositMatch[1] ?? depositMatch[2]) : null,
    registry_ref: null,
    status,
    source_name: SOURCE_NAME,
    source_url: b.auctionId
      ? `${SOURCE_ORIGIN}/servlet/AuctionInfo.do?auctionId=${b.auctionId}`
      : SOURCE_PAGE,
    status_note: flags.filter((f) => !parseMonthNameDate(f) || /auction is/i.test(f)).join(" ") || null,
  };
}

/** Find every auction block on the calendar page. */
export function extractBlocks(html: string): PescoBlock[] {
  const $ = cheerio.load(html);
  const headings = new Map<string, string>();
  $("h2 a[href*='AuctionInfo.do']").each((_, el) => {
    const id = auctionIdFrom($(el).attr("href"));
    if (id && !headings.has(id)) headings.set(id, collapseWs($(el).text()));
  });

  const blocks: PescoBlock[] = [];
  $(".auction-description").each((_, el) => {
    const container = $(el).closest(".et_pb_text_inner");
    const moreInfo = container.find("a[href*='AuctionInfo.do']").first().attr("href");
    const auctionId = auctionIdFrom(moreInfo);
    const strongs = container
      .children("strong")
      .map((__, s) => collapseWs($(s).text()))
      .get()
      .filter(Boolean);
    blocks.push({
      auctionId,
      heading: (auctionId && headings.get(auctionId)) || "",
      strongs,
      description: collapseWs($(el).text()),
    });
  });
  return blocks;
}

export function parsePescoPage(html: string): { totalRows: number; leads: ExtractedLead[] } {
  const blocks = extractBlocks(html);
  const leads = blocks
    .map(parseBlock)
    .filter((l): l is ExtractedLead => l !== null)
    .filter((l) => l.address.endsWith(", MA") && isInTargetArea(l));
  return { totalRows: blocks.length, leads };
}

export async function fetchPesco(): Promise<SourceResult> {
  const res = await fetchText(SOURCE_PAGE);
  if (!res.ok) return { ok: false, source: SOURCE_NAME, reason: res.reason, detail: res.detail };
  try {
    const { totalRows, leads } = parsePescoPage(res.text);
    if (totalRows === 0) {
      return {
        ok: false,
        source: SOURCE_NAME,
        reason: "parse_error",
        detail: "No .auction-description blocks found — page layout may have changed",
      };
    }
    return { ok: true, source: SOURCE_NAME, totalRows, leads };
  } catch (err) {
    return { ok: false, source: SOURCE_NAME, reason: "parse_error", detail: (err as Error).message };
  }
}
