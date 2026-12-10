// Normalization helpers: towns, addresses, dedup fingerprints, dates, money.

/** v0.5 geography: Melrose, MA and nearby Middlesex-area towns. */
export const TARGET_TOWNS = [
  "Melrose",
  "Malden",
  "Medford",
  "Stoneham",
  "Wakefield",
  "Reading",
  "North Reading",
  "Saugus",
  "Everett",
] as const;

/** Registry districts whose filings count as "in area" even if the town is not listed above. */
export const TARGET_REGISTRIES = ["MIDDLESEX SOUTH", "MIDDLESEX NORTH"] as const;

const TARGET_TOWN_SET = new Set(TARGET_TOWNS.map((t) => t.toLowerCase()));

export function collapseWs(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** "SOUTH WEYMOUTH (Weymouth)" -> "South Weymouth"; "DORCHESTER " -> "Dorchester". */
export function normalizeTown(raw: string): string {
  const noParen = raw.replace(/\([^)]*\)/g, " ");
  return collapseWs(noParen)
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function isTargetTown(town: string): boolean {
  return TARGET_TOWN_SET.has(normalizeTown(town).toLowerCase());
}

export function isTargetRegistry(registryRef: string | null | undefined): boolean {
  if (!registryRef) return false;
  const up = registryRef.toUpperCase();
  return TARGET_REGISTRIES.some((r) => up.includes(r));
}

/** Display form of a street: whitespace-collapsed, trailing punctuation stripped. */
export function cleanStreet(raw: string): string {
  return collapseWs(raw).replace(/[\s,]+$/, "");
}

export function displayAddress(street: string, town: string, state = "MA"): string {
  return `${cleanStreet(street)}, ${normalizeTown(town)}, ${state}`;
}

const STREET_ABBREV: Record<string, string> = {
  street: "st",
  avenue: "ave",
  av: "ave",
  road: "rd",
  drive: "dr",
  lane: "ln",
  court: "ct",
  place: "pl",
  terrace: "ter",
  boulevard: "blvd",
  parkway: "pkwy",
  highway: "hwy",
  circle: "cir",
  square: "sq",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  unit: "#",
  apt: "#",
};

/** Normalized street for fingerprinting: lowercased, no parentheticals/punctuation, abbreviated. */
export function normalizeStreet(raw: string): string {
  let s = raw.toLowerCase();
  s = s.replace(/\([^)]*\)/g, " "); // "(Brookfield Commons Condominium)"
  s = s.replace(/\ba\/k\/a\b.*$/, " "); // "60 Lockland Avenue a/k/a 60 Lockland Street"
  s = s.replace(/[.,]/g, " ");
  s = s.replace(/#\s*/g, " # ");
  s = s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => STREET_ABBREV[w] ?? w)
    .join(" ");
  // Collapse "unit 15f # 15f"-style duplicates is out of scope; keep unit tokens as-is.
  return s.replace(/\s+/g, " ").trim();
}

/** dedup_fingerprint = normalized street + "|" + normalized town (PRD: address + town). */
export function dedupFingerprint(street: string, town: string): string {
  return `${normalizeStreet(street)}|${normalizeTown(town).toLowerCase()}`;
}

/** "$5,000.00" or "5,000" -> 5000; returns null if no number. */
export function parseMoney(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = raw.replace(/,/g, "").match(/\$?\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function isoDate(y: number, m: number, d: number): string | null {
  if (!y || !m || !d || m > 12 || d > 31) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "December 18, 2026" / "Dec. 10, 2026" -> "2026-12-18". */
export function parseMonthNameDate(raw: string): string | null {
  const m = raw.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase().slice(0, 3)];
  return month ? isoDate(Number(m[3]), month, Number(m[2])) : null;
}

/** "12-29-2026", "12/23/26" -> "2026-12-29" / "2026-12-23". */
export function parseNumericDate(raw: string): string | null {
  const m = raw.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  return isoDate(y, Number(m[1]), Number(m[2]));
}

/** "12:00 pm", "3PM", "11:00 AM" -> "12:00 PM", "3:00 PM", "11:00 AM". */
export function parseTime(raw: string): string | null {
  const m = raw.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?/i);
  if (!m) return null;
  return `${Number(m[1])}:${m[2] ?? "00"} ${m[3].toUpperCase()}M`;
}

/** Strip HTML tags and decode the few entities these sources actually use. */
export function stripTags(html: string): string {
  return collapseWs(
    html
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&mdash;/g, "—"),
  );
}
