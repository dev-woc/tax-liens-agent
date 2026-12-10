// Shared types for the v0.5 pipeline. Field names mirror the PRD "Extraction schema".

export type LeadStatus =
  | "Upcoming"
  | "Postponed"
  | "Cancelled"
  | "Closed"
  | "Listed"
  | "Unverified";

export type Confidence = "High" | "Medium" | "Low";

// PRD enum, plus "Condo lien foreclosure auction" (M.G.L. c.183A §6 sales), which both
// live auctioneer sources list and which does not fit the PRD's four values cleanly.
export type LeadType =
  | "Mortgage foreclosure auction"
  | "Condo lien foreclosure auction"
  | "Tax-title foreclosure"
  | "Bank-owned listing"
  | "Pre-foreclosure";

/** A lead as extracted from one source, before it is merged into the leads store. */
export interface ExtractedLead {
  address: string; // normalized "street, Town, MA"
  street: string;
  town: string;
  sale_date: string | null; // YYYY-MM-DD
  sale_time: string | null; // e.g. "3:00 PM"
  lead_type: LeadType;
  property_type: string;
  deposit_usd: number | null;
  registry_ref: string | null;
  status: LeadStatus;
  source_name: string;
  source_url: string;
  /** Free-text note from the source about the status (e.g. "Postponed to 12-29-2026"). */
  status_note?: string | null;
}

export type SourceResult =
  | {
      ok: true;
      source: string;
      /** All rows the source returned (any town), for logging. */
      totalRows: number;
      /** Rows matching the v0.5 geography. */
      leads: ExtractedLead[];
    }
  | {
      ok: false;
      source: string;
      reason: "unreachable" | "http_error" | "parse_error";
      detail: string;
    };

export interface LeadRow {
  id: string;
  address: string;
  town: string;
  sale_date: string | null;
  sale_time: string | null;
  lead_type: string;
  property_type: string | null;
  deposit_usd: string | null; // pg returns numeric as string
  registry_ref: string | null;
  status: LeadStatus;
  source_name: string;
  source_url: string;
  confidence: Confidence;
  dedup_fingerprint: string;
  first_seen: Date;
  last_checked: Date;
}

export interface StatusHistoryRow {
  id: string;
  lead_id: string;
  old_status: LeadStatus | null;
  new_status: LeadStatus;
  changed_at: Date;
  note: string | null;
  address?: string;
  town?: string;
}
