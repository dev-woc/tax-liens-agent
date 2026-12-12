import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSullivanPage } from "./sullivan";

const FIXTURE = readFileSync(
  new URL("./__fixtures__/sullivan-ma.html", import.meta.url),
  "utf8",
);

interface Row {
  id: string;
  date: string;
  status: string;
  street: string;
  city: string;
  desc: string;
}

function table(rows: Row[]): string {
  const body = rows
    .map(
      (r) =>
        `<tr><td><a href="https://sullivan-auctioneers.com/auction/${r.id}/x/">${r.date}</a></td><td>${r.status}</td><td>${r.street}</td><td>${r.city}</td><td>${r.desc}</td></tr>`,
    )
    .join("");
  return `<table><thead><th>Date</th><th>Status</th><th>Street</th><th>City, ST</th><th>Description</th></thead><tbody>${body}</tbody></table>`;
}

test("venue row and real-street row sharing an auction ID merge into one tax-title lead", () => {
  const { leads } = parseSullivanPage(
    table([
      { id: "22071", date: "Mon. Dec. 21, 2026 at 12 pm", status: "on", street: "Held at 588 HIGH STREET (Police Station)", city: "Town of LEXINGTON, MA", desc: "Rebuild Opportunity on Buckmaster Pond!" },
      { id: "22071", date: "Mon. Dec. 21, 2026 at 12 pm", status: "on", street: "1194 High Street", city: "LEXINGTON, MA", desc: "Prime Opportunity on Buckmaster Pond!" },
    ]),
  );
  assert.equal(leads.length, 1);
  assert.equal(leads[0].street, "1194 High Street");
  assert.equal(leads[0].lead_type, "Tax-title foreclosure");
  assert.match(leads[0].status_note ?? "", /Venue: Held at/);
});

test("three rows for one street (postponed, postponed, on) collapse to the latest Upcoming lead", () => {
  const { leads } = parseSullivanPage(
    table([
      { id: "5", date: "Fri. Dec. 11 at 2 pm Fri. Jan. 8, 2027 at 12 pm", status: "postponed", street: "147 Woodpecker Road", city: "Lowell, MA", desc: "Home" },
      { id: "5", date: "Fri. Jan. 8 at 12 pm Tue. Jan. 19, 2027 at 12 pm", status: "postponed", street: "147 Woodpecker Road", city: "Lowell, MA", desc: "Home" },
      { id: "5", date: "Tue. Jan. 19, 2027 at 12 pm", status: "on", street: "147 Woodpecker Road", city: "Lowell, MA", desc: "Home" },
    ]),
  );
  assert.equal(leads.length, 1);
  assert.equal(leads[0].sale_date, "2027-01-19");
  assert.equal(leads[0].status, "Upcoming");
  assert.match(leads[0].status_note ?? "", /Postponed from/);
});

test("real fixture: 37 rows, statewide so every MA town is in area", () => {
  const { totalRows, leads } = parseSullivanPage(FIXTURE);
  assert.equal(totalRows, 37);
  // WAY-104 broadened the target area to all of Massachusetts: no MA town is filtered out,
  // and the three duplicated auction IDs (21742, 22150, 22071) collapse to one lead each.
  assert.equal(leads.length, 34);
  const towns = leads.map((l) => l.town);
  for (const town of ["Natick", "Townsend", "Canton", "Stoughton", "Roxbury", "Westwood", "New Bedford"]) {
    assert.ok(towns.includes(town), town);
  }
});
