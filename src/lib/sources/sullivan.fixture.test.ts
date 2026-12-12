import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dedupFingerprint } from "../normalize";
import { parseSullivanPage, rowToLead } from "./sullivan";

const FIXTURE = readFileSync(
  new URL("./__fixtures__/sullivan-ma.html", import.meta.url),
  "utf8",
);

test("fixture parses: statewide, so every Massachusetts row is in area", () => {
  const { totalRows, leads } = parseSullivanPage(FIXTURE);
  assert.ok(totalRows > 0);
  // WAY-104 made the target area statewide, so these towns (Middlesex-excluded before it) are
  // now in area and must be present.
  for (const town of ["Canton", "Stoughton", "Roxbury", "Westwood", "New Bedford"]) {
    assert.ok(leads.some((l) => l.town === town), town);
  }
  // The state check still filters out non-Massachusetts rows at parse time.
  assert.ok(leads.every((l) => l.address.endsWith(", MA")));
});

test("fixture duplicate-ID pair 22071 collapses to one Westwood lead (in area)", () => {
  const { leads } = parseSullivanPage(FIXTURE);
  const w = leads.filter((l) => l.town === "Westwood");
  assert.equal(w.length, 1);
  assert.equal(w[0].street, "1194 High Street");
  assert.equal(w[0].lead_type, "Tax-title foreclosure");
  assert.match(w[0].status_note ?? "", /Venue: Held at/);
});

test("a row in a town that is out of area yields no lead", () => {
  // With a statewide geography there is no MA town outside the area, so exclusion is shown via
  // the two rules that still apply: a blank town, or a non-MA state.
  const blank = rowToLead({
    date: "Mon. Dec. 21, 2026 at 12 pm",
    href: null,
    status: "on",
    street: "1194 High Street",
    city: ", MA",
    description: "Prime Opportunity",
  });
  assert.equal(blank, null);
  const newHampshire = rowToLead({
    date: "Mon. Dec. 21, 2026 at 12 pm",
    href: null,
    status: "on",
    street: "88 Briggs Hill Road",
    city: "Westwood, NH",
    description: "Single Family Home",
  });
  assert.equal(newHampshire, null);
});

test("Townsend municipal row yields one lead without the venue as street", () => {
  const { leads } = parseSullivanPage(FIXTURE);
  const t = leads.filter((l) => l.town === "Townsend");
  assert.equal(t.length, 1);
  assert.doesNotMatch(t[0].street, /^Held at/i);
  assert.match(t[0].street, /20 Properties/);
  assert.equal(t[0].lead_type, "Tax-title foreclosure");
  assert.match(t[0].status_note ?? "", /Venue: Held at 272 Main Street/);
});

function html(rows: string[][]): string {
  const body = rows
    .map(
      ([date, status, street, city, desc]) =>
        `<tr><td><a href="/auction/1/x/">${date}</a></td><td>${status}</td><td>${street}</td><td>${city}</td><td>${desc}</td></tr>`,
    )
    .join("");
  return `<table><thead><tr><td>Date</td><td>Status</td><td>Street</td><td>City, ST</td><td>Description</td></tr></thead><tbody>${body}</tbody></table>`;
}

test("two Town-of rows in one town with different descriptions stay separate", () => {
  const { leads } = parseSullivanPage(
    html([
      ["Tue. Jan. 26, 2027 at 12 pm", "on", "Held at 272 Main Street", "Town of TOWNSEND, MA", "20 Properties on the Auction Block!"],
      ["Tue. Feb. 9, 2027 at 12 pm", "on", "Held at 272 Main Street", "Town of TOWNSEND, MA", "5 Properties on the Auction Block!"],
    ]),
  );
  assert.equal(leads.length, 2);
  assert.notEqual(
    dedupFingerprint(leads[0].street, leads[0].town),
    dedupFingerprint(leads[1].street, leads[1].town),
  );
});

test("postponed/on pairs collapse to one lead", () => {
  const { leads } = parseSullivanPage(
    html([
      ["Fri. Dec. 11 at 2 pm Tue. Jan. 19, 2027 at 12 pm", "postponed", "147 Woodpecker Road", "Lowell, MA", "4 Bedroom/2.5 Bath Home"],
      ["Tue. Jan. 19, 2027 at 12 pm", "on", "147 Woodpecker Road", "Lowell, MA", "4 Bedroom/2.5 Bath Home"],
    ]),
  );
  assert.equal(leads.length, 1);
  assert.equal(leads[0].sale_date, "2027-01-19");
});
