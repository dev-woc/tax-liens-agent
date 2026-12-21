// WAY-195 regression guard: production UI copy must not leak developer/internal language
// (npm commands, "pipeline", "v0.5") to end users, and the new not-found/error/digest files
// must exist with the expected shape.
//
// This is a static check of file contents (no DOM/browser available), in the same style as
// page.layout.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

function read(path: string): string {
  return fs.readFileSync(new URL(path, import.meta.url), "utf8");
}

// Strip line comments and block comments so comment-only text doesn't fail a "no X in
// rendered output" check.
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

const pageSrc = read("./page.tsx");
const layoutSrc = read("./layout.tsx");

test("page.tsx has no raw err.message rendering", () => {
  assert.ok(!pageSrc.includes("err as Error).message"), "page.tsx still renders (err as Error).message");
});

test("page.tsx has no 'npm run' text", () => {
  assert.ok(!/npm run/.test(stripComments(pageSrc)), "page.tsx still contains 'npm run' outside comments");
});

test("page.tsx has no 'v0.5' text", () => {
  assert.ok(!/v0\.5/.test(stripComments(pageSrc)), "page.tsx still contains 'v0.5' outside comments");
});

test("page.tsx has no rendered 'pipeline' text (comments may mention it)", () => {
  assert.ok(!/pipeline/i.test(stripComments(pageSrc)), "page.tsx still contains 'pipeline' outside comments");
});

test("page.tsx links to /digest", () => {
  assert.ok(pageSrc.includes('href="/digest"'), "page.tsx has no href=\"/digest\" link");
});

test("layout.tsx has no 'v0.5' text", () => {
  assert.ok(!/v0\.5/.test(layoutSrc), "layout.tsx still contains 'v0.5'");
});

test("not-found.tsx exists and links back home", () => {
  const src = read("./not-found.tsx");
  assert.ok(src.includes('href="/"'), "not-found.tsx has no href=\"/\" link");
});

test("error.tsx exists, is a client component, and calls reset", () => {
  const src = read("./error.tsx");
  assert.ok(/^['"]use client['"]/.test(src.trim()), "error.tsx does not start with 'use client'/\"use client\"");
  assert.ok(src.includes("reset"), "error.tsx has no reference to reset");
});

test("digest/page.tsx exists, builds the digest, links home, and imports no send/cron code", () => {
  const src = read("./digest/page.tsx");
  assert.ok(src.includes("buildDigest"), "digest/page.tsx does not import buildDigest");
  assert.ok(src.includes('href="/"'), "digest/page.tsx has no href=\"/\" link");
  const banned = ["sendDigest", "discord", "resend", "nodemailer", "/api/cron"];
  const lower = src.toLowerCase();
  const hit = banned.filter((b) => lower.includes(b.toLowerCase()));
  assert.deepEqual(hit, [], `digest/page.tsx references forbidden send/cron code: ${hit.join(", ")}`);
});
