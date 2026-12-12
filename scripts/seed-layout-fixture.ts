// WAY-192 layout fixture: seeds a LOCAL database with leads whose long addresses and
// property types reproduce the dashboard's horizontal-overflow bug (an empty table never
// overflows). Used by scripts/layout-check.mjs; see docs/way-192-layout-check.md.
//
// Usage (local DB only):
//   npm run db:local     # pglite-server on :54329, in another terminal
//   DATABASE_URL=postgres://postgres@localhost:54329/postgres npm run db:migrate
//   DATABASE_URL=postgres://postgres@localhost:54329/postgres \
//     npx tsx --env-file-if-exists=.env.local scripts/seed-layout-fixture.ts
//
// Safe to re-run. Leads are upserted on dedup_fingerprint. lead_status_history is append-only
// (a trigger blocks UPDATE/DELETE), so history rows are only written for leads that this run
// inserts. Every fixture row has source_url 'about:layout-fixture'.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { closePool, databaseUrl, getPool } from "../src/lib/db";
import { dedupFingerprint, displayAddress } from "../src/lib/normalize";
import type { Confidence, LeadStatus, LeadType } from "../src/lib/types";

const FIXTURE_URL = "about:layout-fixture";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

interface FixtureLead {
  street: string;
  town: string;
  sale_date: string | null;
  sale_time: string | null;
  lead_type: LeadType;
  property_type: string;
  deposit_usd: number | null;
  registry_ref: string | null;
  status: LeadStatus;
  confidence: Confidence;
  source_name: string;
}

const LEADS: FixtureLead[] = [
  {
    street: "1234-1240 Massachusetts Avenue (Harborview Commons Condominium), Unit 15F-Rear",
    town: "North Attleborough", sale_date: "2027-01-05", sale_time: "10:00 AM",
    lead_type: "Condo lien foreclosure auction",
    property_type: "Residential condominium unit with deeded garage parking space, storage locker and exclusive-use roof deck",
    deposit_usd: 10000, registry_ref: "Bristol North Bk 28771, Pg 112", status: "Upcoming", confidence: "High",
    source_name: "Bay State Auction",
  },
  {
    street: "56-58 Selkirk Road a/k/a 56 Selkirk Rd. Rear Building",
    town: "Brighton", sale_date: "2027-01-12", sale_time: "11:00 AM",
    lead_type: "Mortgage foreclosure auction",
    property_type: "Thirty-unit brick apartment building with ground-floor commercial space and off-street parking",
    deposit_usd: 500000, registry_ref: "Suffolk Bk 70012, Pg 245", status: "Upcoming", confidence: "High",
    source_name: "Paul E. Saperstein Co.",
  },
  {
    street: "299 Riverside Avenue, Building C, Apartment 4B",
    town: "Medford", sale_date: "2027-01-20", sale_time: "12:00 PM",
    lead_type: "Mortgage foreclosure auction",
    property_type: "Two-family Victorian-style dwelling, approx. 3,412 sq ft on 0.27 acres with detached two-car garage",
    deposit_usd: 15000, registry_ref: "Middlesex South Bk 49845, Pg 580", status: "Upcoming", confidence: "High",
    source_name: "Bay State Auction",
  },
  {
    street: "7 Dickson Avenue Extension (Old Wamesit Mill Lofts)",
    town: "Tewksbury", sale_date: "2027-02-03", sale_time: "2:00 PM",
    lead_type: "Condo lien foreclosure auction",
    property_type: "Loft-style condominium in converted mill building, one bedroom plus den",
    deposit_usd: 5000, registry_ref: "Middlesex North Bk 37221, Pg 19", status: "Postponed", confidence: "High",
    source_name: "Sullivan & Sullivan Auctioneers",
  },
  {
    street: "4 Heritage Way and Adjacent Vacant Parcel Map 12 Lot 44-B",
    town: "North Reading", sale_date: "2027-02-10", sale_time: "10:00 AM",
    lead_type: "Mortgage foreclosure auction",
    property_type: "Single-family colonial with in-law apartment above garage, plus separately-deeded buildable lot",
    deposit_usd: 25000, registry_ref: "Middlesex South Bk 51002, Pg 7", status: "Upcoming", confidence: "Medium",
    source_name: "Paul E. Saperstein Co.",
  },
  {
    street: "1500 Veterans of Foreign Wars Memorial Highway, Suite 200",
    town: "South Weymouth", sale_date: "2027-02-17", sale_time: "1:00 PM",
    lead_type: "Mortgage foreclosure auction",
    property_type: "Mixed-use commercial/residential building: two retail storefronts with four apartments above",
    deposit_usd: 75000, registry_ref: "Norfolk Bk 41120, Pg 330", status: "Upcoming", confidence: "Medium",
    source_name: "Bay State Auction",
  },
  {
    street: "88 Commonwealth Avenue, Penthouse Level Unit PH-2",
    town: "Boston", sale_date: null, sale_time: null,
    lead_type: "Mortgage foreclosure auction",
    property_type: "Luxury penthouse condominium with private elevator access and two deeded parking spaces",
    deposit_usd: 100000, registry_ref: "Suffolk Bk 69900, Pg 1", status: "Cancelled", confidence: "High",
    source_name: "Paul E. Saperstein Co.",
  },
  {
    street: "212 Fisher Street, #A7 (Fisher Street Townhomes Condominium Trust)",
    town: "Malden", sale_date: "2026-12-01", sale_time: "3:00 PM",
    lead_type: "Condo lien foreclosure auction",
    property_type: "Townhouse-style condominium, three levels, two bedrooms and one and one-half baths",
    deposit_usd: 5000, registry_ref: "Middlesex South Bk 49001, Pg 99", status: "Closed", confidence: "High",
    source_name: "Sullivan & Sullivan Auctioneers",
  },
  {
    street: "45 Old Colony Railroad Right-of-Way Parcel 3",
    town: "Framingham", sale_date: "2027-03-02", sale_time: "11:00 AM",
    lead_type: "Bank-owned listing",
    property_type: "Former industrial warehouse with loading docks, zoned for residential redevelopment",
    deposit_usd: null, registry_ref: null, status: "Listed", confidence: "Medium",
    source_name: "Bay State Auction",
  },
  // Unverified / Low: forces the second ("Unverified leads") table to render.
  {
    street: "17 Lower Mystic Lake Shoreline Access Road, Lot 9",
    town: "Arlington", sale_date: "2027-01-28", sale_time: "10:00 AM",
    lead_type: "Tax-title foreclosure",
    property_type: "Undeveloped waterfront lot with right-of-way easement, conservation restrictions may apply",
    deposit_usd: null, registry_ref: null, status: "Unverified", confidence: "Low",
    source_name: "Some Aggregator",
  },
  {
    street: "9 Pleasant Street Rear Carriage House",
    town: "Gloucester", sale_date: "2027-02-14", sale_time: null,
    lead_type: "Pre-foreclosure",
    property_type: "Detached carriage house converted to single-family dwelling",
    deposit_usd: null, registry_ref: null, status: "Upcoming", confidence: "Low",
    source_name: "Some Aggregator",
  },
];

// [lead index, old_status, new_status, note, hours ago]
type HistoryFixture = [number, LeadStatus | null, LeadStatus, string | null, number];
const HISTORY: HistoryFixture[] = [
  [0, null, "Upcoming", null, 30],
  [1, null, "Upcoming", null, 28],
  [6, "Upcoming", "Cancelled", null, 20],
  [3, "Upcoming", "Postponed", "Postponed to 02-03-2027 @ 2:00 PM", 12],
  [2, "Upcoming", "Upcoming", "Sale date changed: 2027-01-13 -> 2027-01-20", 8],
  // Very long description with an unbroken token, to stress word-breaking in <aside>.
  [5, "Upcoming", "Upcoming",
    "Auctioneer notice: THE MORTGAGEE RESERVES THE RIGHT TO POSTPONE THE SALE TO A LATER DATE BY PUBLIC " +
    "PROCLAMATION AT THE TIME AND DATE APPOINTED FOR THE SALE; see " +
    "https://example.invalid/notices/very-long-unbroken-reference-0123456789-abcdefghijklmnopqrstuvwxyz-ABCDEFGHIJKLMNOPQRSTUVWXYZ " +
    "and the terms of sale, which require a deposit by certified or bank check and the balance within thirty days",
    4],
  [7, "Upcoming", "Closed", null, 2],
];

function assertLocal(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("DATABASE_URL is not a parseable URL; refusing to seed.");
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to seed: DATABASE_URL host "${host}" is not localhost/127.0.0.1. Fixture data is for local DBs only.`);
  }
}

async function main() {
  // Optional flags (handy where inline `VAR=... cmd` env prefixes aren't available):
  //   --database-url=<url>   overrides DATABASE_URL for this process (still must be localhost)
  //   --migrate              applies db/schema.sql first (idempotent, same as npm run db:migrate)
  const urlArg = process.argv.find((a) => a.startsWith("--database-url="));
  if (urlArg) process.env.DATABASE_URL = urlArg.slice("--database-url=".length);
  const url = databaseUrl();
  if (!url) throw new Error("No DATABASE_URL / POSTGRES_URL set. Point it at the local DB (see header comment).");
  assertLocal(url);

  if (process.argv.includes("--migrate")) {
    await getPool().query(readFileSync(join(__dirname, "..", "db", "schema.sql"), "utf8"));
    console.log("Migration applied (db/schema.sql).");
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const ids: string[] = [];
    let inserted = 0;
    const fresh = new Set<number>();
    for (const [i, l] of LEADS.entries()) {
      const fp = dedupFingerprint(l.street, l.town);
      const existing = await client.query<{ id: string }>(`SELECT id FROM leads WHERE dedup_fingerprint = $1`, [fp]);
      const r = await client.query<{ id: string }>(
        `INSERT INTO leads (address, town, sale_date, sale_time, lead_type, property_type, deposit_usd,
                            registry_ref, status, source_name, source_url, confidence, dedup_fingerprint)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (dedup_fingerprint) DO UPDATE SET
           address = EXCLUDED.address, town = EXCLUDED.town, sale_date = EXCLUDED.sale_date,
           sale_time = EXCLUDED.sale_time, lead_type = EXCLUDED.lead_type,
           property_type = EXCLUDED.property_type, deposit_usd = EXCLUDED.deposit_usd,
           registry_ref = EXCLUDED.registry_ref, status = EXCLUDED.status,
           source_name = EXCLUDED.source_name, source_url = EXCLUDED.source_url,
           confidence = EXCLUDED.confidence, last_checked = now()
         RETURNING id`,
        [displayAddress(l.street, l.town), l.town, l.sale_date, l.sale_time, l.lead_type, l.property_type,
          l.deposit_usd, l.registry_ref, l.status, l.source_name, FIXTURE_URL, l.confidence, fp],
      );
      ids.push(r.rows[0].id);
      if (existing.rowCount === 0) {
        inserted++;
        fresh.add(i);
      }
    }

    let historyRows = 0;
    for (const [i, oldS, newS, note, hoursAgo] of HISTORY) {
      if (!fresh.has(i)) continue; // append-only: never duplicate history on re-runs
      await client.query(
        `INSERT INTO lead_status_history (lead_id, old_status, new_status, note, changed_at)
         VALUES ($1, $2, $3, $4, now() - make_interval(hours => $5))`,
        [ids[i], oldS, newS, note, hoursAgo],
      );
      historyRows++;
    }

    await client.query(
      `INSERT INTO pipeline_runs (started_at, finished_at, summary)
       VALUES (now() - interval '5 minutes', now(), $1)`,
      [JSON.stringify({ fixture: "WAY-192 layout", leads: LEADS.length })],
    );
    await client.query("COMMIT");
    console.log(
      `Layout fixture seeded: ${LEADS.length} leads (${inserted} new), ${historyRows} history rows, 1 pipeline run.`,
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closePool);
