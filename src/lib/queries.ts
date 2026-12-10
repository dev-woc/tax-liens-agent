// Read-side queries used by the dashboard and digest.
import { getPool } from "./db";
import type { LeadRow, StatusHistoryRow } from "./types";

const LEAD_COLS = `id, address, town, to_char(sale_date, 'YYYY-MM-DD') AS sale_date, sale_time,
  lead_type, property_type, deposit_usd, registry_ref, status, source_name, source_url,
  confidence, dedup_fingerprint, first_seen, last_checked`;

export async function listLeads(): Promise<LeadRow[]> {
  const r = await getPool().query<LeadRow>(
    `SELECT ${LEAD_COLS} FROM leads ORDER BY sale_date NULLS LAST, town, address`,
  );
  return r.rows;
}

export async function recentHistory(limit = 15): Promise<StatusHistoryRow[]> {
  const r = await getPool().query<StatusHistoryRow>(
    `SELECT h.id, h.lead_id, h.old_status, h.new_status, h.changed_at, h.note, l.address, l.town
       FROM lead_status_history h JOIN leads l ON l.id = h.lead_id
      ORDER BY h.changed_at DESC, h.id DESC
      LIMIT $1`,
    [limit],
  );
  return r.rows;
}

export async function lastRun(): Promise<{ id: number; started_at: Date; finished_at: Date | null } | null> {
  const r = await getPool().query(
    `SELECT id, started_at, finished_at FROM pipeline_runs ORDER BY id DESC LIMIT 1`,
  );
  return r.rows[0] ? { ...r.rows[0], id: Number(r.rows[0].id) } : null;
}
