import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dedupFingerprint } from "../normalize";
import { parseSullivanPage } from "./sullivan";

const FIXTURE = readFileSync(
  new URL("./__fixtures__/sullivan-ma.html", import.meta.url),
  "utf8",
);

test("fixture parses and out-of-area rows are excluded", () => {
  const { totalRows, leads } = parseSullivanPage(FIXTURE);
  assert.ok(totalRows > 0);
  for (const town of ["Canton", "Stoughton", "Roxbury", "Westwood", "New Bedford"]) {
    assert.equal(leads.filter((l) => l.town === town).length, 0, town);
  }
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
