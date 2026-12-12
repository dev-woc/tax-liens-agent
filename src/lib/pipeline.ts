// v0.5 pipeline: fetch -> parse -> dedup (dedup_fingerprint) -> upsert leads
// (+ append-only status history) -> update last_checked.
//
// Extraction is deterministic (regex / cheerio) for every v0.5 source; no LLM fallback.
// Out of scope for v0.5 (PRD): PDF OCR of legal notices, Land Court docket scraping.
// TODO(v1): add masscourts.org Land Court docket adapter (High tier) and listing-aggregator
// adapters (Low tier, which will exercise the promotion path in confidence.ts).

import type { PoolClient } from "pg";
import { getPool } from "./db";
import {
  effectiveStatus,
  higherTier,
  initialConfidence,
  promotedConfidence,
  tierFor,
} from "./confidence";
import { dedupFingerprint } from "./normalize";
import { fetchBayStateAuction } from "./sources/baystateauction";
import { fetchPesco } from "./sources/pesco";
import { fetchSullivan } from "./sources/sullivan";
import type { Confidence, ExtractedLead, LeadStatus, SourceResult } from "./types";

export interface SourceSummary {
  source: string;
  ok: boolean;
  /** Rows the source returned (all towns). */
  totalRows: number;
  /** Rows matching the v0.5 geography. */
  fetched: number;
  new: number;
  updated: number;
  /** Leads whose status or sale date changed this run (subset of `updated`). */
  changed: number;
  errors: string[];
}

export interface RunSummary {
  runId: number;
  startedAt: string;
  finishedAt: string;
  sources: SourceSummary[];
}

type Logger = (msg: string) => void;

export const SOURCES: Array<{ name: string; fetch: () => Promise<SourceResult> }> = [
  { name: "Bay State Auction", fetch: fetchBayStateAuction },
  { name: "Paul E. Saperstein Co.", fetch: fetchPesco },
  { name: "Sullivan & Sullivan Auctioneers", fetch: fetchSullivan },
];

interface ExistingLead {
  id: string;
  address: string;
  sale_date: string | null;
  sale_time: string | null;
  registry_ref: string | null;
  status: LeadStatus;
  source_name: string;
  confidence: Confidence;
}

type UpsertOutcome = "new" | "updated" | "changed";

export async function upsertLead(client: PoolClient, lead: ExtractedLead): Promise<UpsertOutcome> {
  const fp = dedupFingerprint(lead.street, lead.town);
  const existingRes = await client.query<ExistingLead>(
    `SELECT id, address, to_char(sale_date, 'YYYY-MM-DD') AS sale_date, sale_time,
            registry_ref, status, source_name, confidence
       FROM leads WHERE dedup_fingerprint = $1 FOR UPDATE`,
    [fp],
  );
  const existing = existingRes.rows[0];

  if (!existing) {
    const confidence = initialConfidence(lead.source_name);
    const status = effectiveStatus(lead.status, confidence);
    const ins = await client.query<{ id: string }>(
      `INSERT INTO leads (address, town, sale_date, sale_time, lead_type, property_type,
                          deposit_usd, registry_ref, status, source_name, source_url,
                          confidence, dedup_fingerprint, first_seen, last_checked)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, now(), now())
       RETURNING id`,
      [
        lead.address, lead.town, lead.sale_date, lead.sale_time, lead.lead_type,
        lead.property_type, lead.deposit_usd, lead.registry_ref, status, lead.source_name,
        lead.source_url, confidence, fp,
      ],
    );
    await client.query(
      `INSERT INTO lead_status_history (lead_id, old_status, new_status, note)
       VALUES ($1, NULL, $2, $3)`,
      [ins.rows[0].id, status, `First seen via ${lead.source_name}${lead.status_note ? ` (${lead.status_note})` : ""}`],
    );
    return "new";
  }

  // Merge with an existing lead (same fingerprint). Confidence can only go up; the
  // lead's displayed fields come from whichever source has the higher (or equal) tier.
  const confidence = promotedConfidence(
    existing.confidence,
    // Fingerprints matched, so the address part of the corroboration test already holds.
    { street: lead.street, sale_date: existing.sale_date, registry_ref: existing.registry_ref },
    lead.source_name,
    { street: lead.street, sale_date: lead.sale_date, registry_ref: lead.registry_ref },
  );
  const incomingTier = tierFor(lead.source_name);
  const incomingWins =
    lead.source_name === existing.source_name || !higherTier(tierFor(existing.source_name), incomingTier);

  if (!incomingWins) {
    // A lower-tier source must never overwrite a higher-tier record; it may only corroborate.
    await client.query(
      `UPDATE leads SET confidence = $2, last_checked = now() WHERE id = $1`,
      [existing.id, confidence],
    );
    return "updated";
  }

  const newStatus = effectiveStatus(lead.status, confidence);
  // Keep the existing registry ref if the incoming source doesn't carry one (pesco).
  const registryRef = lead.registry_ref ?? existing.registry_ref;
  await client.query(
    `UPDATE leads SET address = $2, town = $3, sale_date = $4, sale_time = $5, lead_type = $6,
            property_type = $7, deposit_usd = $8, registry_ref = $9, status = $10,
            source_name = $11, source_url = $12, confidence = $13, last_checked = now()
      WHERE id = $1`,
    [
      existing.id, lead.address, lead.town, lead.sale_date, lead.sale_time, lead.lead_type,
      lead.property_type, lead.deposit_usd, registryRef, newStatus, lead.source_name,
      lead.source_url, confidence,
    ],
  );

  let changed = false;
  if (newStatus !== existing.status) {
    await client.query(
      `INSERT INTO lead_status_history (lead_id, old_status, new_status, note)
       VALUES ($1, $2, $3, $4)`,
      [existing.id, existing.status, newStatus, `via ${lead.source_name}${lead.status_note ? ` (${lead.status_note})` : ""}`],
    );
    changed = true;
  }
  if ((lead.sale_date ?? null) !== (existing.sale_date ?? null)) {
    // Same status, new date (e.g. a second postponement): logged so the digest can show it.
    await client.query(
      `INSERT INTO lead_status_history (lead_id, old_status, new_status, note)
       VALUES ($1, $2, $3, $4)`,
      [
        existing.id, newStatus, newStatus,
        `Sale date changed: ${existing.sale_date ?? "none"} -> ${lead.sale_date ?? "none"} (via ${lead.source_name})`,
      ],
    );
    changed = true;
  }
  return changed ? "changed" : "updated";
}

async function storeSourceResult(result: SourceResult, log: Logger): Promise<SourceSummary> {
  if (!result.ok) {
    const line =
      result.reason === "unreachable"
        ? `[${result.source}] source unreachable, skipped — ${result.detail}`
        : `[${result.source}] ${result.reason}, skipped — ${result.detail}`;
    log(line);
    return {
      source: result.source, ok: false, totalRows: 0, fetched: 0, new: 0, updated: 0, changed: 0,
      errors: [`${result.reason}: ${result.detail}`],
    };
  }

  const summary: SourceSummary = {
    source: result.source, ok: true, totalRows: result.totalRows, fetched: result.leads.length,
    new: 0, updated: 0, changed: 0, errors: [],
  };
  const pool = getPool();
  for (const lead of result.leads) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const outcome = await upsertLead(client, lead);
      await client.query("COMMIT");
      if (outcome === "new") summary.new++;
      else {
        summary.updated++;
        if (outcome === "changed") summary.changed++;
      }
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      summary.errors.push(`${lead.address}: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }
  log(
    `[${result.source}] ${result.totalRows} rows on page, ${summary.fetched} in area: ` +
      `${summary.new} new, ${summary.updated} updated (${summary.changed} changed), ${summary.errors.length} errors`,
  );
  return summary;
}

export async function runPipeline(log: Logger = console.log): Promise<RunSummary> {
  const pool = getPool();
  const run = await pool.query<{ id: string; started_at: Date }>(
    `INSERT INTO pipeline_runs (started_at) VALUES (now()) RETURNING id, started_at`,
  );
  const runId = Number(run.rows[0].id);

  // Fetch all sources in parallel; one source failing never blocks the others.
  const results = await Promise.all(
    SOURCES.map(async (s) => {
      try {
        return await s.fetch();
      } catch (err) {
        return { ok: false, source: s.name, reason: "parse_error", detail: (err as Error).message } as SourceResult;
      }
    }),
  );

  // Store sequentially so cross-source merges on the same fingerprint are deterministic.
  const sources: SourceSummary[] = [];
  for (const r of results) sources.push(await storeSourceResult(r, log));

  const fin = await pool.query<{ finished_at: Date }>(
    `UPDATE pipeline_runs SET finished_at = now(), summary = $2 WHERE id = $1 RETURNING finished_at`,
    [runId, JSON.stringify(sources)],
  );
  return {
    runId,
    startedAt: run.rows[0].started_at.toISOString(),
    finishedAt: fin.rows[0].finished_at.toISOString(),
    sources,
  };
}
