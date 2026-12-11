// Single source of truth for the target geography: all of Massachusetts (statewide).
// No municipality list is kept: any lead with a non-empty town counts. The "state is MA" check
// is enforced by each source parser, where the state data exists.

import { collapseWs, normalizeTown } from "./normalize";

export const GEOGRAPHY_LABEL = "Massachusetts";

/** Lowercase variant -> canonical municipality name. */
export const TOWN_ALIASES: Record<string, string> = {
  tyngsboro: "Tyngsborough",
  boxboro: "Boxborough",
};

function lookup(name: string): string | null {
  const key = collapseWs(name).toLowerCase();
  if (!key) return null;
  return TOWN_ALIASES[key] ?? normalizeTown(key);
}

/**
 * Canonical (alias-resolved, title-cased) municipality for a raw town string, or null when
 * blank. Checks any "(...)" text first ("NORTH CHELMSFORD (Chelmsford)" -> Chelmsford), then
 * the whole normalized string.
 */
export function canonicalTargetTown(raw: string): string | null {
  for (const m of raw.matchAll(/\(([^)]*)\)/g)) {
    const hit = lookup(m[1]);
    if (hit) return hit;
  }
  return lookup(normalizeTown(raw));
}

export function isTargetTown(town: string): boolean {
  return canonicalTargetTown(town) !== null;
}

/** Statewide: any lead with a town is in area (sources enforce state === MA at parse time). */
export function isInTargetArea(lead: { town: string; registry_ref: string | null }): boolean {
  return isTargetTown(lead.town);
}
