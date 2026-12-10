import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MIDDLESEX_MUNICIPALITIES,
  MIDDLESEX_NORTH_REGISTRY_TOWNS,
  MIDDLESEX_SOURCE_URL,
  canonicalTargetTown,
  isInTargetArea,
  isTargetTown,
} from "./geography";
import { parseBayStatePage } from "./sources/baystateauction";
import { parsePescoPage } from "./sources/pesco";

test("municipality list is the 54 Middlesex County municipalities", () => {
  assert.equal(MIDDLESEX_MUNICIPALITIES.length, 54);
  assert.equal(new Set(MIDDLESEX_MUNICIPALITIES).size, 54);
  const names: readonly string[] = MIDDLESEX_MUNICIPALITIES;
  for (const t of ["Melrose", "Lowell", "Cambridge", "Framingham", "Everett", ...MIDDLESEX_NORTH_REGISTRY_TOWNS]) {
    assert.ok(names.includes(t), `${t} missing`);
  }
  for (const t of ["Saugus", "Worcester", "Boston"]) assert.ok(!names.includes(t), `${t} should not be listed`);
  assert.equal(MIDDLESEX_NORTH_REGISTRY_TOWNS.length, 10);
  assert.ok(MIDDLESEX_SOURCE_URL.endsWith("/divisions/cis/county-list.htm"));
});

test("town predicate", () => {
  for (const t of ["LOWELL", "Cambridge", "framingham", "Tyngsboro", "Boxboro", "NORTH CHELMSFORD (Chelmsford)"]) {
    assert.ok(isTargetTown(t), t);
  }
  for (const t of ["Worcester", "Saugus", "SOUTH WEYMOUTH (Weymouth)"]) assert.ok(!isTargetTown(t), t);
  assert.equal(canonicalTargetTown("Tyngsboro"), "Tyngsborough");
  assert.equal(canonicalTargetTown("NORTH CHELMSFORD (Chelmsford)"), "Chelmsford");
});

test("registry rule keeps out-of-county towns", () => {
  assert.ok(isInTargetArea({ town: "Worcester", registry_ref: "Middlesex South Bk 1, Pg 2" }));
  assert.ok(!isInTargetArea({ town: "Worcester", registry_ref: null }));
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

test("parseBayStatePage filters to Middlesex County", () => {
  const rows = [
    row("1", "LOWELL"),
    row("2", "Cambridge"),
    row("3", "Framingham"),
    row("4", "Worcester"),
    row("5", "NORTH CHELMSFORD (Chelmsford)"),
    row("6", "Worcester", "Condo MIDDLESEX SOUTH: Bk 123, Pg 45"),
  ];
  const html = `<html><script>var Auctions = ${JSON.stringify(rows)};</script></html>`;
  const { totalRows, leads } = parseBayStatePage(html);
  assert.equal(totalRows, 6);
  assert.deepEqual(
    leads.map((l) => l.street).sort(),
    ["1 Main Street", "2 Main Street", "3 Main Street", "5 Main Street", "6 Main Street"],
  );
  assert.ok(!leads.some((l) => l.street === "4 Main Street"));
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

test("parsePescoPage filters to Middlesex County", () => {
  const html = `<html><body>${pescoBlock("1001", "Cambridge", "10 Oak Street", "02139")}${pescoBlock("1002", "Worcester", "20 Elm Street", "01601")}</body></html>`;
  const { totalRows, leads } = parsePescoPage(html);
  assert.equal(totalRows, 2);
  assert.deepEqual(leads.map((l) => l.town), ["Cambridge"]);
});
