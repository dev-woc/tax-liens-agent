// Harmon Law (harmonlaw.com) — KNOWN LIMITATION, NOT A WORKING FETCHER.
//
// As of 2026-12-10 the domain resolves in DNS (167.68.37.150) but every connection attempt
// (curl, and a real headless Chrome via CDP) times out from the build environment's network.
// It is unreachable, not merely slow. Rather than fake data, this module makes one short
// connection attempt and returns a typed `{ ok: false, reason: 'unreachable' }` result so the
// pipeline logs "source unreachable, skipped" on every run.
//
// Future work: if the site becomes reachable, implement a parser for its foreclosure sale
// calendar here (statewide: filter with `isInTargetArea` and require state MA, like the other sources).

import type { SourceResult } from "../types";
import { fetchText } from "./http";

export const SOURCE_NAME = "Harmon Law";
export const SOURCE_PAGE = "https://www.harmonlaw.com/";
const TIMEOUT_MS = 8_000;

export async function fetchHarmonLaw(): Promise<SourceResult> {
  const res = await fetchText(SOURCE_PAGE, TIMEOUT_MS);
  if (!res.ok) {
    return {
      ok: false,
      source: SOURCE_NAME,
      reason: "unreachable",
      detail: res.detail,
    };
  }
  // The site answered, but there is no parser yet. Do not invent leads.
  return {
    ok: false,
    source: SOURCE_NAME,
    reason: "unreachable",
    detail:
      `Site responded (HTTP ${res.status}) but no parser is implemented yet — ` +
      "Harmon Law was unreachable when v0.5 was built. Implement src/lib/sources/harmonlaw.ts.",
  };
}
