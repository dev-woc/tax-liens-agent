import type { StatusHistoryRow } from "./types";

const TZ = "America/New_York";

/** "Dec 9" in Eastern time. */
export function shortDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ });
}

/** "2026-12-18" -> "Dec 18, 2026" without timezone drift. */
export function saleDateLabel(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

/** Street + town without the trailing state, e.g. "299 Riverside Ave, Medford". */
export function streetTown(address: string | undefined): string {
  return (address ?? "").replace(/,\s*[A-Z]{2}$/, "");
}

/**
 * Plain-English line for one status-history row, e.g.
 *   "299 Riverside Ave, Medford — Upcoming → Cancelled, Dec 9"
 *   "4 Heritage Way, North Reading — new lead (Upcoming), Dec 10"
 *   "7 Dickson Avenue, Tewksbury — sale date moved 2027-01-20 → 2027-02-03, Dec 17"
 */
export function describeChange(h: StatusHistoryRow): string {
  const where = streetTown(h.address);
  const when = shortDate(h.changed_at);
  if (h.old_status === null) return `${where} — new lead (${h.new_status}), ${when}`;
  if (h.old_status === h.new_status) {
    const m = h.note?.match(/Sale date changed: (\S+) -> (\S+)/);
    if (m) return `${where} — sale date moved ${m[1]} → ${m[2]} (${h.new_status}), ${when}`;
    return `${where} — ${h.new_status} (${h.note ?? "updated"}), ${when}`;
  }
  return `${where} — ${h.old_status} → ${h.new_status}, ${when}`;
}
