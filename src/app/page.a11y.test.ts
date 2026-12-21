// WAY-194: filter form redirects to a cleaned-up URL instead of allowing empty/invalid
// query params, and the leads table gets the accessibility markup WCAG 2.2 and ARIA
// require (scope, aria-sort, caption, 24px tap targets). The normalizeParams cases are
// unit tests; the rest are static checks of the class/attribute strings in page.tsx (no
// DOM/browser available here).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeParams } from "../lib/dashboard-params";

const src = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

const TOWNS = ["Boston", "Malden", "Worcester"];
const STATUSES = ["Upcoming", "Postponed", "Cancelled", "Closed", "Listed"];
const SORT_KEYS = ["town", "status", "confidence", "sale_date"];
const OPTS = { towns: TOWNS, statuses: STATUSES, sortKeys: SORT_KEYS };

test("normalizeParams: empty params are dropped and need a redirect", () => {
  const result = normalizeParams({ town: "", status: "", sort: "", dir: "" }, OPTS);
  assert.equal(result.town, undefined);
  assert.equal(result.status, undefined);
  assert.equal(result.sort, undefined);
  assert.equal(result.dir, undefined);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/");
});

test("normalizeParams: a single valid param needs no redirect", () => {
  const result = normalizeParams({ status: "Cancelled" }, OPTS);
  assert.equal(result.status, "Cancelled");
  assert.equal(result.needsRedirect, false);
  assert.equal(result.cleanedQuery, "/?status=Cancelled");
});

test("normalizeParams: an unknown town is dropped", () => {
  const result = normalizeParams({ town: "Nowhere" }, OPTS);
  assert.equal(result.town, undefined);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/");
});

test("normalizeParams: an unknown status is dropped", () => {
  const result = normalizeParams({ status: "Bogus" }, OPTS);
  assert.equal(result.status, undefined);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/");
});

test("normalizeParams: a bad sort key is dropped", () => {
  const result = normalizeParams({ sort: "foo" }, OPTS);
  assert.equal(result.sort, undefined);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/");
});

test("normalizeParams: a bad dir value is dropped", () => {
  const result = normalizeParams({ dir: "x" }, OPTS);
  assert.equal(result.dir, undefined);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/");
});

test("normalizeParams: other params are preserved alongside valid ones", () => {
  const result = normalizeParams({ status: "Cancelled", page: "2" }, OPTS);
  assert.equal(result.needsRedirect, false);
  assert.equal(result.cleanedQuery, "/?status=Cancelled&page=2");
});

test("normalizeParams: other params are preserved even when the tracked ones are dropped", () => {
  const result = normalizeParams({ town: "Nowhere", page: "2" }, OPTS);
  assert.equal(result.needsRedirect, true);
  assert.equal(result.cleanedQuery, "/?page=2");
});

test("page.tsx: every <th has scope=\"col\"", () => {
  const thOpenTags = src.match(/<th\b[^>]*>/g) ?? [];
  assert.ok(thOpenTags.length > 0, "WAY-194: expected to find <th> tags in page.tsx");
  const missingScope = thOpenTags.filter((tag) => !/\bscope="col"/.test(tag));
  assert.deepEqual(missingScope, [], `WAY-194: <th> tag(s) missing scope="col": ${missingScope.join(", ")}`);
});

test("page.tsx: aria-sort is present on sortable headers", () => {
  assert.ok(/\baria-sort=/.test(src), "WAY-194: expected aria-sort to appear in page.tsx");
});

test("page.tsx: table has a <caption>", () => {
  assert.ok(/<caption\b/.test(src), "WAY-194: expected a <caption> element in page.tsx");
});

test("page.tsx: text-slate-300 has been replaced (inactive glyph is text-slate-400)", () => {
  assert.ok(!src.includes("text-slate-300"), "WAY-194: text-slate-300 should no longer appear in page.tsx");
});

test("page.tsx: hidden sort/dir inputs are not unconditionally rendered with a raw ?? \"\" fallback", () => {
  assert.ok(
    !/value=\{one\(sp\.sort\)\s*\?\?\s*""\}/.test(src),
    'WAY-194: found an unconditional value={one(sp.sort) ?? ""} hidden input; it must only render when the normalized value is set',
  );
  assert.ok(
    !/value=\{one\(sp\.dir\)\s*\?\?\s*""\}/.test(src),
    'WAY-194: found an unconditional value={one(sp.dir) ?? ""} hidden input; it must only render when the normalized value is set',
  );
});

test("page.tsx: the sortLink anchor has a min-h-6 tap target", () => {
  const match = /const sortLink[\s\S]{0,400}?<a\s+href=\{[^}]*\}\s+className="([^"]*)"/.exec(src);
  assert.ok(match, "WAY-194: could not find the sortLink anchor's className in page.tsx");
  assert.ok(
    match[1].split(/\s+/).includes("min-h-6"),
    `WAY-194: sortLink anchor className is missing min-h-6; className="${match[1]}"`,
  );
});
