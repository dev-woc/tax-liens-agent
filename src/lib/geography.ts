// Single source of truth for the target geography: all of Middlesex County, MA.

import { collapseWs, normalizeTown } from "./normalize";

/** Official list of Massachusetts counties and their municipalities. */
export const MIDDLESEX_SOURCE_URL = "https://www.sec.state.ma.us/divisions/cis/county-list.htm";

export const GEOGRAPHY_LABEL = "Middlesex County, MA";

/** The 54 Middlesex County municipalities (13 cities, 41 towns), per MIDDLESEX_SOURCE_URL. */
export const MIDDLESEX_MUNICIPALITIES = [
  "Acton",
  "Arlington",
  "Ashby",
  "Ashland",
  "Ayer",
  "Bedford",
  "Belmont",
  "Billerica",
  "Boxborough",
  "Burlington",
  "Cambridge",
  "Carlisle",
  "Chelmsford",
  "Concord",
  "Dracut",
  "Dunstable",
  "Everett",
  "Framingham",
  "Groton",
  "Holliston",
  "Hopkinton",
  "Hudson",
  "Lexington",
  "Lincoln",
  "Littleton",
  "Lowell",
  "Malden",
  "Marlborough",
  "Maynard",
  "Medford",
  "Melrose",
  "Natick",
  "Newton",
  "North Reading",
  "Pepperell",
  "Reading",
  "Sherborn",
  "Shirley",
  "Somerville",
  "Stoneham",
  "Stow",
  "Sudbury",
  "Tewksbury",
  "Townsend",
  "Tyngsborough",
  "Wakefield",
  "Waltham",
  "Watertown",
  "Wayland",
  "Westford",
  "Weston",
  "Wilmington",
  "Winchester",
  "Woburn",
] as const;

/**
 * Towns served by the Middlesex North Registry of Deeds (Lowell); the other 44 file at
 * Middlesex South. Documentation/tests only. Source: https://massrods.com/middlesexnorth/
 */
export const MIDDLESEX_NORTH_REGISTRY_TOWNS = [
  "Billerica",
  "Carlisle",
  "Chelmsford",
  "Dracut",
  "Dunstable",
  "Lowell",
  "Tewksbury",
  "Tyngsborough",
  "Westford",
  "Wilmington",
] as const;

/** Registry districts whose filings count as "in area" even if the town is not listed. */
export const TARGET_REGISTRIES = ["MIDDLESEX SOUTH", "MIDDLESEX NORTH"] as const;

/** Lowercase variant -> canonical municipality name. */
export const TOWN_ALIASES: Record<string, string> = {
  tyngsboro: "Tyngsborough",
  boxboro: "Boxborough",
};

const CANONICAL_BY_LOWER = new Map<string, string>(
  MIDDLESEX_MUNICIPALITIES.map((t) => [t.toLowerCase(), t]),
);

function lookup(name: string): string | null {
  const key = collapseWs(name).toLowerCase();
  const aliased = TOWN_ALIASES[key];
  return CANONICAL_BY_LOWER.get(key) ?? (aliased ? aliased : null);
}

/**
 * Canonical Middlesex municipality for a raw town string, or null. Checks any "(...)" text
 * first ("NORTH CHELMSFORD (Chelmsford)" -> Chelmsford), then the whole normalized string.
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

export function isTargetRegistry(registryRef: string | null | undefined): boolean {
  if (!registryRef) return false;
  const up = registryRef.toUpperCase();
  return TARGET_REGISTRIES.some((r) => up.includes(r));
}

export function isInTargetArea(lead: { town: string; registry_ref: string | null }): boolean {
  return isTargetTown(lead.town) || isTargetRegistry(lead.registry_ref);
}
