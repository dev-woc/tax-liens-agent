import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "../pipeline";
import { SOURCE_POLICIES, assertSourceReviewed } from "./policy";

const REVIEWED = ["Bay State Auction", "Paul E. Saperstein Co."];

test("every SOURCES entry has a policy, and no extra policies", () => {
  assert.deepEqual(Object.keys(SOURCE_POLICIES).sort(), SOURCES.map((s) => s.name).sort());
});

test("every live-scraped source has a recorded ToS review", () => {
  for (const s of SOURCES) {
    const p = SOURCE_POLICIES[s.name];
    assert.ok(p, `${s.name} missing policy`);
    if (p.unreachable) continue;
    assert.match(p.tosReviewedOn ?? "", /^\d{4}-\d{2}-\d{2}$/, `${s.name} has no tosReviewedOn`);
    assert.doesNotThrow(() => assertSourceReviewed(s.name));
  }
});

test("assertSourceReviewed rejects unknown and unreviewed live sources", () => {
  assert.throws(() => assertSourceReviewed("Nope Auctions"));
  SOURCE_POLICIES["__tmp"] = { tosUrl: null, tosReviewedOn: null, robotsAllows: null, maxRequestsPerDay: 1, notes: "" };
  try {
    assert.throws(() => assertSourceReviewed("__tmp"));
  } finally {
    delete SOURCE_POLICIES["__tmp"];
  }
});

test("reviewed sources are capped at 1 request per day", () => {
  for (const name of REVIEWED) {
    assert.ok(SOURCE_POLICIES[name].maxRequestsPerDay <= 1, `${name} cap > 1/day`);
  }
});

/** Runs per day for a 5-field cron; supports * , lists, ranges and steps for minute/hour. */
function runsPerDay(schedule: string): number {
  const [min, hour, dom, mon, dow] = schedule.trim().split(/\s+/);
  const count = (field: string, max: number): number => {
    let n = 0;
    for (let v = 0; v < max; v++) {
      const ok = field.split(",").some((part) => {
        const [range, stepStr] = part.split("/");
        const step = stepStr ? Number(stepStr) : 1;
        let lo = 0;
        let hi = max - 1;
        if (range !== "*") {
          const [a, b] = range.split("-");
          lo = Number(a);
          hi = b !== undefined ? Number(b) : stepStr ? max - 1 : lo;
        }
        return v >= lo && v <= hi && (v - lo) % step === 0;
      });
      if (ok) n++;
    }
    return n;
  };
  const perDay = count(min, 60) * count(hour, 24);
  // Day-of-week restricts which days fire; the worst (busiest) day still runs `perDay` times,
  // so the per-day figure is unchanged. dom/mon likewise only restrict days.
  void dom; void mon; void dow;
  return perDay;
}

test("cron cadence does not exceed any source's daily cap", () => {
  const cfg = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "vercel.json"), "utf8")) as {
    crons: Array<{ schedule: string }>;
  };
  const perDay = cfg.crons.reduce((sum, c) => sum + runsPerDay(c.schedule), 0);
  assert.ok(perDay >= 1);
  for (const s of SOURCES) {
    const p = SOURCE_POLICIES[s.name];
    if (p.unreachable) continue;
    assert.ok(p.maxRequestsPerDay >= perDay, `${s.name}: cron fires ${perDay}/day > cap ${p.maxRequestsPerDay}`);
  }
});
