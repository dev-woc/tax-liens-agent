// Confidence scoring, per PRD "Verification and confidence scoring".
//
// Each SOURCE is assigned a trust tier once (not per lead):
//   High   — auctioneer calendars, county registries, public-notice databases,
//            Land Court dockets, treasurer/collector offices
//   Medium — local newspapers (publication-schedule lag)
//   Low    — listing aggregators
//
// A lead inherits High/Medium directly from a High/Medium-tier source. A Low-tier lead is
// promoted to Medium when a second, higher-tier source corroborates it on
// address + date, or address + registry reference. Uncorroborated Low leads are shown in a
// separate "Unverified" section, never merged into the main table.
//
// v0.5 has only High-tier sources (three auctioneer calendars), so the Low-promotion path
// is not exercised by live data yet; it is implemented so Land Court / aggregator
// adapters can be added later without changing the scoring rules.

import type { Confidence, ExtractedLead, LeadStatus } from "./types";
import { normalizeStreet } from "./normalize";

export const SOURCE_TIERS: Record<string, Confidence> = {
  "Bay State Auction": "High",
  "Paul E. Saperstein Co.": "High",
  "Sullivan & Sullivan Auctioneers": "High",
  // Future (not in v0.5): local newspapers -> "Medium"; RealtyTrac / Foreclosure.com /
  // Auction.com / Hubzu -> "Low".
};

const RANK: Record<Confidence, number> = { Low: 0, Medium: 1, High: 2 };

export function tierFor(sourceName: string): Confidence {
  const t = SOURCE_TIERS[sourceName];
  // Unknown sources are treated as Low until someone assigns them a tier deliberately.
  return t ?? "Low";
}

export function higherTier(a: Confidence, b: Confidence): boolean {
  return RANK[a] > RANK[b];
}

export function maxTier(a: Confidence, b: Confidence): Confidence {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Minimal shape needed to test corroboration between two records of the same property. */
export interface CorroborationFields {
  street: string;
  sale_date: string | null;
  registry_ref: string | null;
}

function normRegistry(r: string): string {
  return r.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * PRD corroboration rule: same address AND (same sale date OR same registry reference).
 * Callers already match on dedup fingerprint (address + town); street is re-checked here so
 * the function is safe to use on its own.
 */
export function corroborates(a: CorroborationFields, b: CorroborationFields): boolean {
  if (normalizeStreet(a.street) !== normalizeStreet(b.street)) return false;
  const dateMatch = !!a.sale_date && !!b.sale_date && a.sale_date === b.sale_date;
  const registryMatch =
    !!a.registry_ref && !!b.registry_ref && normRegistry(a.registry_ref) === normRegistry(b.registry_ref);
  return dateMatch || registryMatch;
}

/** Confidence for a lead seen from a single source with no corroboration. */
export function initialConfidence(sourceName: string): Confidence {
  return tierFor(sourceName);
}

/**
 * Confidence after considering a second source's sighting of the same property.
 * - High/Medium leads keep their tier (or rise to the corroborating source's tier if higher).
 * - Low leads are promoted to Medium only if a higher-tier source corroborates them.
 */
export function promotedConfidence(
  current: Confidence,
  existing: CorroborationFields,
  incomingSource: string,
  incoming: CorroborationFields,
): Confidence {
  const incomingTier = tierFor(incomingSource);
  if (current === "Low") {
    if (higherTier(incomingTier, "Low") && corroborates(existing, incoming)) return "Medium";
    return "Low";
  }
  return maxTier(current, incomingTier);
}

/** Low-confidence, uncorroborated leads are held as "Unverified" rather than shown as fact. */
export function effectiveStatus(sourceStatus: LeadStatus, confidence: Confidence): LeadStatus {
  return confidence === "Low" ? "Unverified" : sourceStatus;
}

export function confidenceForExtracted(lead: ExtractedLead): Confidence {
  return initialConfidence(lead.source_name);
}
