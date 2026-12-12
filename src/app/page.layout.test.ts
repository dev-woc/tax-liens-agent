// WAY-192 regression guard: the dashboard grid must not let the wide leads table
// (~1104px min-content) stretch its column. Grid items default to `min-width:auto`,
// so without `minmax(0,1fr)` + `min-w-0` the table pushed the "What changed" <aside>
// off-screen on desktop and made the whole page scroll sideways on mobile.
//
// This is a static check of the className strings in page.tsx / layout.tsx and the
// html/body rules in globals.css (no DOM/browser available).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const layoutSrc = fs.readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
const cssSrc = fs.readFileSync(new URL("./globals.css", import.meta.url), "utf8");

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

function assertTokens(label: string, found: { value: string } | null, required: string[], file = "page.tsx") {
  assert.ok(found, `WAY-192: could not find ${label} in ${file}`);
  const set = tokens(found.value);
  const missing = required.filter((t) => !set.has(t));
  assert.deepEqual(
    missing,
    [],
    `WAY-192: ${label} in ${file} is missing class token(s) [${missing.join(", ")}]; className="${found.value}"`,
  );
}

const GRID_RE = /<div className="[^"]*lg:grid-cols-[^"]*"/;
const MAIN_RE = /<main className="[^"]*\bspace-y-6\b[^"]*"/;
const TABLE_WRAPPER_RE = /<div className="[^"]*\boverflow-x-auto\b[^"]*"/;

// Expected class tokens after the WAY-192 fix. Keep in sync with the page.tsx contract.
const CONTRACT = {
  grid: ["grid", "grid-cols-1", "min-w-0", "lg:grid-cols-[minmax(0,1fr)_22rem]"],
  leadsSection: ["min-w-0"],
  aside: ["min-w-0"],
  unverifiedSection: ["min-w-0"],
  main: ["mx-auto", "w-full", "min-w-0", "max-w-7xl"],
  tableWrapper: ["max-w-full", "overflow-x-auto"],
  body: ["flex", "flex-col", "min-h-full"],
};

// Overflow must be fixed at the source, never masked by clipping the page.
const FORBIDDEN_OVERFLOW = ["overflow-x-hidden", "overflow-hidden", "overflow-x-clip"];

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

test("5. dashboard <main> (space-y-6) is a centred, shrinkable, capped-width column", () => {
  assertTokens("the dashboard <main> (space-y-6)", classNameOf(src, MAIN_RE), CONTRACT.main);
});

test("6. leads table wrapper keeps max-w-full + overflow-x-auto so the table scrolls in place", () => {
  assertTokens("the leads table wrapper <div> (overflow-x-auto)", classNameOf(src, TABLE_WRAPPER_RE), CONTRACT.tableWrapper);
});

test("7. the old auto-sized grid track lg:grid-cols-[1fr_22rem] is gone", () => {
  assert.ok(
    !src.includes("lg:grid-cols-[1fr_22rem]"),
    "WAY-192: page.tsx still uses lg:grid-cols-[1fr_22rem]; use lg:grid-cols-[minmax(0,1fr)_22rem] so the wide table can't stretch the column",
  );
});

test("8. layout <body> is a full-height flex column", () => {
  assertTokens("the <body>", classNameOf(layoutSrc, /<body\b/), CONTRACT.body, "layout.tsx");
});

test("9. overflow must be fixed, not hidden (no clipping on html/body/main)", () => {
  const targets: { label: string; file: string; found: { value: string } | null }[] = [
    { label: "the <html>", file: "layout.tsx", found: classNameOf(layoutSrc, /<html\b/) },
    { label: "the <body>", file: "layout.tsx", found: classNameOf(layoutSrc, /<body\b/) },
    { label: "the dashboard <main> (space-y-6)", file: "page.tsx", found: classNameOf(src, MAIN_RE) },
  ];
  for (const { label, file, found } of targets) {
    assert.ok(found, `WAY-192: could not find ${label} in ${file}`);
    const set = tokens(found.value);
    const banned = FORBIDDEN_OVERFLOW.filter((t) => set.has(t));
    assert.deepEqual(
      banned,
      [],
      `WAY-192: ${label} in ${file} uses forbidden class token(s) [${banned.join(", ")}]; fix the overflow instead of hiding it. className="${found.value}"`,
    );
  }

  // globals.css: any rule block whose selector list names html or body must not clip overflow.
  const css = cssSrc.replace(/\/\*[\s\S]*?\*\//g, "");
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  const forbiddenDecl = /\boverflow-x\s*:\s*(?:hidden|clip)\b|\boverflow\s*:\s*hidden\b/;
  let checked = 0;
  for (const [, selectorList, body] of css.matchAll(blockRe)) {
    const selectors = selectorList.split(",").map((x) => x.trim());
    const hit = selectors.find((sel) => /(?:^|[^\w-])(?:html|body)(?![\w-])/.test(sel));
    if (!hit) continue;
    checked++;
    const bad = forbiddenDecl.exec(body);
    assert.equal(
      bad,
      null,
      `WAY-192: globals.css rule "${selectorList.trim()}" sets "${bad?.[0]}" on ${hit}; fix the overflow instead of hiding it`,
    );
  }
  assert.ok(checked > 0, "WAY-192: expected at least one html/body rule in globals.css (selector regex may be broken)");
});

test("10. sanity: the token matcher rejects the pre-fix markup (not vacuous)", () => {
  const bad = `<div className="grid gap-6 lg:grid-cols-[1fr_22rem]">`;
  const found = classNameOf(bad, GRID_RE);
  assert.ok(found, "WAY-192: sanity sample grid <div> was not matched by GRID_RE");
  const set = tokens(found.value);
  const missing = CONTRACT.grid.filter((t) => !set.has(t));
  assert.deepEqual(
    missing,
    ["grid-cols-1", "min-w-0", "lg:grid-cols-[minmax(0,1fr)_22rem]"],
    "WAY-192: sanity sample grid <div> should be reported missing grid-cols-1, min-w-0 and lg:grid-cols-[minmax(0,1fr)_22rem]",
  );
  assert.throws(
    () => assertTokens("the sanity sample grid <div>", found, CONTRACT.grid),
    /WAY-192: the sanity sample grid <div> in page\.tsx is missing class token\(s\) \[grid-cols-1, min-w-0, lg:grid-cols-\[minmax\(0,1fr\)_22rem\]\]/,
  );
  // A tag with no className must not pass either.
  assert.throws(() => assertTokens("a bare <main>", classNameOf("<main>", /<main\b/), CONTRACT.main), /WAY-192: a bare <main>/);
  // Exact-token matching: max-w-7xl must not satisfy w-full, and the banned overflow check must see overflow-x-hidden.
  assert.ok(!tokens("max-w-7xl").has("w-full"), "WAY-192: tokens() matched w-full as a substring of max-w-7xl");
  assert.ok(tokens("min-h-full overflow-x-hidden").has("overflow-x-hidden"), "WAY-192: tokens() missed overflow-x-hidden");
});
