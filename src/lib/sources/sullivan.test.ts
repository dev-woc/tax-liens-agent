import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SOURCE_NAME,
  SOURCE_PAGE,
  parseCityCell,
  parseDateCell,
  parseSullivanPage,
  rowToLead,
} from "./sullivan";

function tr(id: string, slug: string, date: string, status: string, street: string, city: string, desc: string) {
  return `<tr><td><a href="/auction/${id}/${slug}/">${date}</a></td><td>${status}</td><td>${street}</td><td>${city}</td><td>${desc}</td></tr>`;
}

const HTML = `<html><body>
<div class="card"><h3>Photo card — not parsed</h3><p>Cambridge, MA</p></div>
<table><tr><th>Date</th><th>Status</th><th>Street</th><th>City, ST</th><th>Description</th></tr>
${tr("21782", "84-walpole-street-unit-1d-canton-ma", "Fri. Dec. 11, 2026 at 12 pm", "on", "84 Walpole Street, Unit 1D", "Canton, MA", "3 Bedroom Townhouse/Condo")}
${tr("30001", "10-main-street-cambridge-ma", "Tue. Jan. 12, 2027 at 11 am", "on", "10 Main Street", "Cambridge, MA", "Single Family Home")}
${tr("30002", "town-of-townsend-ma", "Tue. Jan. 26, 2027 at 12 pm", "on", "Held at 272 Main Street (Town Hall)", "Town of TOWNSEND, MA", "20 Properties on the Auction Block!")}
${tr("30003", "5-oak-lane-lowell-ma", "Fri. Dec. 11 at 2 pm Tue. Jan. 19, 2027 at 11 am", "postponed", "5 Oak Lane", "Lowell, MA", "4 Bedroom Home")}
${tr("30003", "5-oak-lane-lowell-ma", "Tue. Jan. 19, 2027 at 11 am", "on", "5 Oak Lane", "Lowell, MA", "4 Bedroom Home")}
${tr("30004", "88-briggs-hill-road-charlestown-nh", "Mon. Dec. 14, 2026 at 12 pm", "cancelled", "88 Briggs Hill Road", "Charlestown, NH", "Single Family Home")}
${tr("30005", "7-elm-street-somerville-ma", "Mon. Dec. 14, 2026 at 12 pm", "cancelled", "7 Elm Street", "Somerville, MA", "Two Family")}
${tr("30006", "1-pine-st-roxbury-ma", "Mon. Dec. 21, 2026 at 12 pm", "on", "1 Pine St", "Roxbury, MA", "Condo")}
</table></body></html>`;

test("parseDateCell uses the last (new) date and time", () => {
  const d = parseDateCell("Fri. Dec. 11 at 2 pm Tue. Jan. 19, 2027 at 12 pm");
  assert.equal(d.sale_date, "2027-01-19");
  assert.equal(d.sale_time, "12:00 PM");
  assert.match(d.status_note ?? "", /^Postponed from Fri\. Dec\. 11 at 2 pm/);
  const s = parseDateCell("Fri. Dec. 11, 2026 at 12 pm");
  assert.equal(s.sale_date, "2026-12-11");
  assert.equal(s.sale_time, "12:00 PM");
  assert.equal(s.status_note, null);
});

test("parseCityCell strips prefix and state", () => {
  assert.deepEqual(
    { ...parseCityCell("Town of TOWNSEND, MA"), raw: undefined },
    { town: "Townsend", state: "MA", municipal: true, raw: undefined },
  );
  const c = parseCityCell("Boston (Dorchester), MA");
  assert.equal(c.municipal, false);
  assert.equal(c.state, "MA");
});

test("Massachusetts rows are kept (statewide), postponed pair collapses", () => {
  const { totalRows, leads } = parseSullivanPage(HTML);
  assert.equal(totalRows, 8);
  const towns = leads.map((l) => l.town).sort();
  // WAY-104: statewide, so Canton and Roxbury are in area; the NH row is still dropped.
  assert.deepEqual(towns, ["Cambridge", "Canton", "Lowell", "Roxbury", "Somerville", "Townsend"]);
  const lowell = leads.filter((l) => l.town === "Lowell");
  assert.equal(lowell.length, 1);
  assert.equal(lowell[0].sale_date, "2027-01-19");
  assert.equal(lowell[0].sale_time, "11:00 AM");
  assert.equal(leads.filter((l) => l.town === "Charlestown").length, 0);
});

test("municipal Townsend row is a tax-title lead", () => {
  const { leads } = parseSullivanPage(HTML);
  const t = leads.find((l) => l.town === "Townsend");
  assert.ok(t);
  assert.equal(t.lead_type, "Tax-title foreclosure");
  assert.doesNotMatch(t.street, /^Held at/i);
  assert.match(t.street, /20 Properties/);
  assert.equal(t.source_name, SOURCE_NAME);
});

test("status mapping and source_url", () => {
  const { leads } = parseSullivanPage(HTML);
  const somerville = leads.find((l) => l.town === "Somerville");
  assert.equal(somerville?.status, "Cancelled");
  const cambridge = leads.find((l) => l.town === "Cambridge");
  assert.equal(cambridge?.status, "Upcoming");
  assert.equal(cambridge?.source_url, "https://sullivan-auctioneers.com/auction/30001/10-main-street-cambridge-ma/");
});

test("rowToLead maps sold/buy-back to Closed and falls back to SOURCE_PAGE", () => {
  const lead = rowToLead({
    date: "Mon. Dec. 7, 2026 at 12 pm",
    href: null,
    status: "bank buy back",
    street: "3 Elm St",
    city: "Cambridge, MA",
    description: "Condominium association lien sale",
  });
  assert.equal(lead?.status, "Closed");
  assert.equal(lead?.source_url, SOURCE_PAGE);
  assert.equal(lead?.lead_type, "Condo lien foreclosure auction");
});

test("HTML without the auction table gives totalRows 0", () => {
  const r = parseSullivanPage("<html><body><table><tr><th>Foo</th></tr></table></body></html>");
  assert.equal(r.totalRows, 0);
  assert.equal(r.leads.length, 0);
});
