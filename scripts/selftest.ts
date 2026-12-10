// Self-test for pure logic + DB lifecycle behaviour. Usage: npm run selftest
//
// DB checks run inside a single transaction that is ALWAYS rolled back, so no synthetic
// rows are ever left in `leads` / `lead_status_history`. Requires the schema to exist.
import assert from "node:assert/strict";
import { closePool, databaseUrl, getPool } from "../src/lib/db";
import { corroborates, effectiveStatus, promotedConfidence } from "../src/lib/confidence";
import { dedupFingerprint, normalizeTown, parseNumericDate, parseTime } from "../src/lib/normalize";
import { parseDateField, parseRegistryRef } from "../src/lib/sources/baystateauction";
import { parseBlock, splitAddress } from "../src/lib/sources/pesco";
import { upsertLead } from "../src/lib/pipeline";
import type { ExtractedLead } from "../src/lib/types";

function pure() {
  // Normalization
  assert.equal(normalizeTown("SOUTH WEYMOUTH (Weymouth)"), "South Weymouth");
  assert.equal(dedupFingerprint("299 Riverside Avenue", "MEDFORD"), dedupFingerprint("299 Riverside Ave.", "Medford"));
  assert.equal(parseNumericDate("12/23/26"), "2026-12-23");
  assert.equal(parseTime("@3PM"), "3:00 PM");

  // Bay State date/status flags
  assert.deepEqual(parseDateField("Thursday, December 10, 2026 @ 10:00 am <span class='attention'>(Postponed to 12-29-2026 @ 10:00 AM)</span>"), {
    sale_date: "2026-12-29", sale_time: "10:00 AM", status: "Postponed", note: "(Postponed to 12-29-2026 @ 10:00 AM)",
  });
  assert.equal(parseDateField("Monday, December 14, 2026 @ 12:00 pm <span class='attention'>CANCELLED</span>").status, "Cancelled");
  assert.equal(parseDateField("Thursday, December 10, 2026 @ 12:00 pm <span class='attention'>3rd Party Sale</span>").status, "Closed");
  assert.equal(parseDateField("Friday, December 18, 2026 @ 2:00 pm ").status, "Upcoming");
  assert.equal(parseRegistryRef("sgl fam, MIDDLESEX SOUTH: Bk 49845, Pg 580"), "Middlesex South Bk 49845, Pg 580");

  // pesco address splitting with irregular commas
  assert.deepEqual(splitAddress("212 Fisher Street, #A7 North Attleboro, MA 02760", "North Attleboro"), {
    street: "212 Fisher Street, #A7", town: "North Attleboro", state: "MA",
  });
  const p = parseBlock({
    auctionId: "1",
    heading: "Brighton MA - 30- Unit Apartment Building",
    strongs: ["Auction is Postponed — Dec. 10, 2026, 11:00 AM", "56-58 Selkirk Rd., Brighton, MA 02135"],
    description: "Mortgagees Sale of Real Estate @ Public Auction THIS SALE HAS BEEN POSTPONED UNTIL 12/23/26 @3PM A lot. Terms of Sale: A deposit of $500,000.00 by cash",
  });
  assert.ok(p);
  assert.equal(p.status, "Postponed");
  assert.equal(p.sale_date, "2026-12-23");
  assert.equal(p.sale_time, "3:00 PM");
  assert.equal(p.deposit_usd, 500000);

  // Confidence promotion (PRD): Low -> Medium only on higher-tier corroboration.
  const base = { street: "1 Main St", sale_date: "2027-01-05", registry_ref: null };
  assert.ok(corroborates(base, { ...base }));
  assert.ok(!corroborates(base, { ...base, sale_date: "2027-02-01" }));
  assert.ok(corroborates({ ...base, registry_ref: "Middlesex South Bk 1, Pg 2" }, { ...base, sale_date: null, registry_ref: "MIDDLESEX SOUTH: Bk 1, Pg 2" }));
  assert.equal(promotedConfidence("Low", base, "Bay State Auction", base), "Medium");
  assert.equal(promotedConfidence("Low", base, "Bay State Auction", { ...base, sale_date: "2027-03-01" }), "Low");
  assert.equal(promotedConfidence("Low", base, "Some Aggregator", base), "Low"); // unknown = Low tier
  assert.equal(promotedConfidence("High", base, "Some Aggregator", base), "High");
  assert.equal(effectiveStatus("Upcoming", "Low"), "Unverified");
  console.log("pure checks: OK");
}

async function db() {
  if (!databaseUrl()) {
    console.log("DB checks: skipped (no DATABASE_URL)");
    return;
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const lead: ExtractedLead = {
      address: "999 Selftest Rd, Melrose, MA", street: "999 Selftest Rd", town: "Melrose",
      sale_date: "2027-01-05", sale_time: "10:00 AM", lead_type: "Mortgage foreclosure auction",
      property_type: "selftest", deposit_usd: 5000, registry_ref: null, status: "Upcoming",
      source_name: "Bay State Auction", source_url: "about:selftest",
    };
    assert.equal(await upsertLead(client, lead), "new");
    assert.equal(await upsertLead(client, lead), "updated");
    assert.equal(await upsertLead(client, { ...lead, status: "Cancelled" }), "changed");
    assert.equal(await upsertLead(client, { ...lead, status: "Cancelled", sale_date: "2027-02-01" }), "changed");

    const h = await client.query(
      `SELECT h.old_status, h.new_status, h.note FROM lead_status_history h
         JOIN leads l ON l.id = h.lead_id WHERE l.source_url = 'about:selftest' ORDER BY h.id`,
    );
    assert.deepEqual(h.rows.map((r) => [r.old_status, r.new_status]), [
      [null, "Upcoming"], ["Upcoming", "Cancelled"], ["Cancelled", "Cancelled"],
    ]);

    // Append-only: UPDATE must be rejected by the trigger.
    await client.query("SAVEPOINT s");
    await assert.rejects(client.query(`UPDATE lead_status_history SET note = 'x'`), /append-only/);
    await client.query("ROLLBACK TO SAVEPOINT s");
    console.log("DB checks: OK (rolled back)");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

(async () => {
  pure();
  await db();
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(closePool);
