// Weekly digest (markdown). Leads with what's new/changed since the last pipeline run, and
// says so plainly when nothing changed (PRD "Output and delivery").
//
// "Since last run" = since the start of the most recent pipeline run, i.e. everything the
// latest run discovered or changed. The cron route runs the pipeline first, then renders
// this, so the digest describes that week's run. Pass `since` to override the window.
//
// Delivery (email/Slack) is not part of v0.5: the digest is returned by /api/digest and
// /api/cron, and printed by `npm run digest`.

import { getPool } from "./db";
import { describeChange, saleDateLabel, streetTown } from "./format";
import { GEOGRAPHY_LABEL } from "./geography";
import type { LeadRow, StatusHistoryRow } from "./types";
import type { SourceSummary } from "./pipeline";


/** Footer line of the digest (exported for tests). */
export function digestFooter(generatedAt: Date, since: Date): string {
  return `_Generated ${generatedAt.toISOString()} · changes since ${since.toISOString()} · area: all Massachusetts cities and towns_`;
}

export interface Digest {
  since: string;
  generatedAt: string;
  newLeads: LeadRow[];
  changes: StatusHistoryRow[];
  unverifiedCount: number;
  sourceProblems: string[];
  markdown: string;
}

function mdEscape(s: string | null | undefined): string {
  return (s ?? "").replace(/\|/g, "\\|");
}

function money(v: string | null): string {
  return v === null ? "—" : `$${Number(v).toLocaleString("en-US")}`;
}

export async function buildDigest(opts: { since?: Date } = {}): Promise<Digest> {
  const pool = getPool();
  const runRes = await pool.query<{ started_at: Date; summary: SourceSummary[] | null }>(
    `SELECT started_at, summary FROM pipeline_runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1`,
  );
  const lastRun = runRes.rows[0];
  const since = opts.since ?? lastRun?.started_at ?? new Date(0);

  const newLeads = (
    await pool.query<LeadRow>(
      `SELECT id, address, town, to_char(sale_date, 'YYYY-MM-DD') AS sale_date, sale_time,
              lead_type, property_type, deposit_usd, registry_ref, status, source_name,
              source_url, confidence, dedup_fingerprint, first_seen, last_checked
         FROM leads WHERE first_seen >= $1 AND status <> 'Unverified'
        ORDER BY sale_date NULLS LAST, town`,
      [since],
    )
  ).rows;

  const changes = (
    await pool.query<StatusHistoryRow>(
      `SELECT h.id, h.lead_id, h.old_status, h.new_status, h.changed_at, h.note, l.address, l.town
         FROM lead_status_history h JOIN leads l ON l.id = h.lead_id
        WHERE h.changed_at >= $1 AND h.old_status IS NOT NULL
        ORDER BY h.changed_at, h.id`,
      [since],
    )
  ).rows;

  const unverifiedCount = Number(
    (await pool.query<{ n: string }>(`SELECT count(*) AS n FROM leads WHERE status = 'Unverified'`)).rows[0].n,
  );

  const sourceProblems = (lastRun?.summary ?? [])
    .filter((s) => !s.ok || s.errors.length > 0)
    .map((s) => `${s.source}: ${s.ok ? `${s.errors.length} row error(s)` : "skipped"} — ${s.errors[0] ?? ""}`);

  const generatedAt = new Date();
  const lines: string[] = [];
  lines.push(`# Distressed-property digest — ${GEOGRAPHY_LABEL}`);
  lines.push("");
  lines.push(digestFooter(generatedAt, since));
  lines.push("");

  if (newLeads.length === 0 && changes.length === 0) {
    lines.push(`**No changes this week for ${GEOGRAPHY_LABEL}.**`);
    lines.push("");
  } else {
    if (newLeads.length > 0) {
      lines.push(`## New leads (${newLeads.length})`);
      lines.push("");
      lines.push("| Address | Sale date | Status | Type | Deposit | Registry | Confidence | Source |");
      lines.push("|---|---|---|---|---|---|---|---|");
      for (const l of newLeads) {
        lines.push(
          `| ${mdEscape(streetTown(l.address))} | ${saleDateLabel(l.sale_date)}${l.sale_time ? ` ${l.sale_time}` : ""} | ${l.status} | ${mdEscape(l.lead_type)} | ${money(l.deposit_usd)} | ${mdEscape(l.registry_ref) || "—"} | ${l.confidence} | [${mdEscape(l.source_name)}](${l.source_url}) |`,
        );
      }
      lines.push("");
    }
    if (changes.length > 0) {
      lines.push(`## Status changes (${changes.length})`);
      lines.push("");
      for (const c of changes) lines.push(`- ${describeChange(c)}`);
      lines.push("");
    }
  }

  if (unverifiedCount > 0) {
    lines.push(`_${unverifiedCount} unverified (Low-confidence) lead(s) held separately on the dashboard — not confirmed by a High-tier source._`);
    lines.push("");
  }
  if (sourceProblems.length > 0) {
    lines.push("## Source problems on the last run");
    lines.push("");
    for (const p of sourceProblems) lines.push(`- ${mdEscape(p)}`);
    lines.push("");
  }
  lines.push(
    "_Leads only — not title or legal clearance. Confirm at the registry before bidding._",
  );

  return {
    since: since.toISOString(),
    generatedAt: generatedAt.toISOString(),
    newLeads,
    changes,
    unverifiedCount,
    sourceProblems,
    markdown: lines.join("\n"),
  };
}
