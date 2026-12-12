// WAY-192 regression guard: the dashboard grid must not let the wide leads table
// (~1104px min-content) stretch its column. Grid items default to `min-width:auto`,
// so without `minmax(0,1fr)` + `min-w-0` the table pushed the "What changed" <aside>
// off-screen on desktop and made the whole page scroll sideways on mobile.
//
// This is a static check of the className strings in page.tsx (no DOM/browser available).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");

/** Return the `className="..."` value of the first opening tag matching `tagOpenRegex`, searching from `from`. */
function classNameOf(source: string, tagOpenRegex: RegExp, from = 0): { value: string; index: number } | null {
  const re = new RegExp(tagOpenRegex.source, tagOpenRegex.flags.includes("g") ? tagOpenRegex.flags : tagOpenRegex.flags + "g");
  re.lastIndex = from;
  const m = re.exec(source);
  if (!m) return null;
  // Read to the end of the opening tag, then pull the plain string-literal className out of it.
  const tagEnd = source.indexOf(">", m.index);
  const tag = source.slice(m.index, tagEnd === -1 ? undefined : tagEnd + 1);
  // A tag with no className at all (e.g. a bare `<section>`) yields "" so the caller reports missing tokens.
  const cls = /\bclassName="([^"]*)"/.exec(tag);
  return { value: cls ? cls[1] : "", index: m.index };
}

/** Split a className value into an exact-token Set (so `max-w-7xl` never satisfies `w-full`). */
function tokens(value: string): Set<string> {
  return new Set(value.split(/\s+/).filter(Boolean));
}

function assertTokens(label: string, found: { value: string } | null, required: string[]) {
  assert.ok(found, `WAY-192: could not find ${label} in page.tsx`);
  const set = tokens(found.value);
  const missing = required.filter((t) => !set.has(t));
  assert.deepEqual(
    missing,
    [],
    `WAY-192: ${label} is missing class token(s) [${missing.join(", ")}]; className="${found.value}"`,
  );
}

const GRID_RE = /<div className="[^"]*lg:grid-cols-[^"]*"/;

// Expected class tokens after the WAY-192 fix. Keep in sync with the page.tsx contract.
const CONTRACT = {
  grid: ["grid", "lg:grid-cols-[minmax(0,1fr)_22rem]"],
  leadsSection: ["min-w-0"],
  aside: ["min-w-0"],
  unverifiedSection: ["min-w-0"],
  main: ["w-full"],
  tableWrapper: ["overflow-x-auto"],
};

test("1. dashboard grid uses minmax(0,1fr) for the leads column", () => {
  assertTokens("the dashboard grid <div> (lg:grid-cols-*)", classNameOf(src, GRID_RE), CONTRACT.grid);
});

test("2. leads <section> (first grid item) has min-w-0", () => {
  const grid = classNameOf(src, GRID_RE);
  assert.ok(grid, "WAY-192: could not find the dashboard grid <div> (lg:grid-cols-*) in page.tsx");
  assertTokens("the first <section> inside the dashboard grid", classNameOf(src, /<section\b/, grid.index), CONTRACT.leadsSection);
});

test("3. 'What changed' <aside> has min-w-0", () => {
  assertTokens("the 'What changed' <aside>", classNameOf(src, /<aside className="/), CONTRACT.aside);
});

test("4. unverified leads <section> (border-dashed) has min-w-0", () => {
  assertTokens(
    "the unverified-leads <section> (border-dashed)",
    classNameOf(src, /<section className="[^"]*\bborder-dashed\b[^"]*"/),
    CONTRACT.unverifiedSection,
  );
});

test("5. dashboard <main> (space-y-6) is w-full", () => {
  assertTokens("the dashboard <main> (space-y-6)", classNameOf(src, /<main className="[^"]*\bspace-y-6\b[^"]*"/), CONTRACT.main);
});

test("6. leads table wrapper keeps overflow-x-auto so the table scrolls in place", () => {
  assertTokens(
    "the leads table wrapper <div> (overflow-x-auto)",
    classNameOf(src, /<div className="[^"]*\boverflow-x-auto\b[^"]*"/),
    CONTRACT.tableWrapper,
  );
});

test("7. the old auto-sized grid track lg:grid-cols-[1fr_22rem] is gone", () => {
  assert.ok(
    !src.includes("lg:grid-cols-[1fr_22rem]"),
    "WAY-192: page.tsx still uses lg:grid-cols-[1fr_22rem]; use lg:grid-cols-[minmax(0,1fr)_22rem] so the wide table can't stretch the column",
  );
});
