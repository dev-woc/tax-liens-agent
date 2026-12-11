import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GEOGRAPHY_LABEL,
  canonicalTargetTown,
  isInTargetArea,
  isTargetTown,
} from "./geography";
import { digestFooter } from "./digest";
import { parseBayStatePage } from "./sources/baystateauction";
import { parsePescoPage } from "./sources/pesco";

test("geography is statewide", () => {
  assert.equal(GEOGRAPHY_LABEL, "Massachusetts");
});

test("town predicate", () => {
  for (const t of ["Worcester", "Springfield", "Barnstable", "Boston", "Melrose", "Tyngsboro", "NORTH CHELMSFORD (Chelmsford)"]) {
    assert.ok(isTargetTown(t), t);
  }
  assert.ok(!isTargetTown(""));
  assert.ok(!isTargetTown("   "));
  assert.equal(canonicalTargetTown("Tyngsboro"), "Tyngsborough");
  assert.equal(canonicalTargetTown("NORTH CHELMSFORD (Chelmsford)"), "Chelmsford");
});

test("isInTargetArea is statewide", () => {
  for (const town of ["Worcester", "Springfield", "Barnstable"]) {
    assert.ok(isInTargetArea({ town, registry_ref: null }), town);
  }
  assert.ok(!isInTargetArea({ town: "", registry_ref: "Middlesex South Bk 1, Pg 2" }));
});

const row = (id: string, city: string, text = "Single family") => ({
  id,
  date: "Friday, December 18, 2026 @ 11:00 am",
  state: "MA",
  address: `${id} Main Street`,
  city,
  text,
  deposit: "$5,000",
  link: "",
});

test("parseBayStatePage keeps all MA rows and drops non-MA", () => {
  const rows = [
    row("1", "LOWELL"),
    row("2", "Cambridge"),
    row("3", "Framingham"),
    row("4", "Worcester"),
    row("5", "NORTH CHELMSFORD (Chelmsford)"),
    row("6", "Worcester", "Condo MIDDLESEX SOUTH: Bk 123, Pg 45"),
    row("7", "Springfield"),
    { ...row("8", "Nashua"), state: "NH" },
  ];
  const html = `<html><script>var Auctions = ${JSON.stringify(rows)};</script></html>`;
  const { totalRows, leads } = parseBayStatePage(html);
  assert.equal(totalRows, 8);
  assert.deepEqual(
    leads.map((l) => l.street).sort(),
    ["1 Main Street", "2 Main Street", "3 Main Street", "4 Main Street", "5 Main Street", "6 Main Street", "7 Main Street"],
  );
  assert.ok(leads.some((l) => l.street === "4 Main Street"));
  assert.ok(!leads.some((l) => l.street === "8 Main Street"));
});

function pescoBlock(id: string, town: string, street: string, zip: string): string {
  return `<div class="et_pb_row"><h2><a href="/servlet/AuctionInfo.do?auctionId=${id}">${town}, MA - Single Family Home</a></h2></div>
<div class="et_pb_text_inner">
  <strong>Dec. 22, 2026, 11:00 AM</strong>
  <br/><strong>${street}, ${town}, MA ${zip}</strong>
  <div class="auction-description">Mortgagee's Sale of Real Estate at Public Auction. A deposit of $5,000 is required.</div>
  <a href="/servlet/AuctionInfo.do?auctionId=${id}">More Information</a>
</div>`;
}

test("parsePescoPage keeps MA towns statewide", () => {
  const html = `<html><body>${pescoBlock("1001", "Cambridge", "10 Oak Street", "02139")}${pescoBlock("1002", "Worcester", "20 Elm Street", "01601")}</body></html>`;
  const { totalRows, leads } = parsePescoPage(html);
  assert.equal(totalRows, 2);
  assert.deepEqual(leads.map((l) => l.town), ["Cambridge", "Worcester"]);
});

test("parsePescoPage drops non-MA addresses", () => {
  const nh = pescoBlock("1003", "Nashua", "5 Pine Street", "03060").replaceAll(", MA", ", NH");
  const html = `<html><body>${pescoBlock("1002", "Worcester", "20 Elm Street", "01601")}${nh}</body></html>`;
  const { leads } = parsePescoPage(html);
  assert.deepEqual(leads.map((l) => l.town), ["Worcester"]);
});

test("digest footer is statewide", () => {
  const f = digestFooter(new Date(0), new Date(0));
  assert.ok(f.includes("Massachusetts"));
  assert.ok(!f.includes("Middlesex"));
});
