// Pure helpers for normalizing the dashboard's URL query string
// (?sort=town&dir=asc&town=Malden&status=Upcoming). No React here so this is unit-testable
// without rendering anything.

export type SP = { [key: string]: string | string[] | undefined };

export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function qs(base: SP, patch: Record<string, string | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) {
    const val = one(v as string | string[] | undefined);
    if (val) p.set(k, val);
  }
  const s = p.toString();
  return s ? `/?${s}` : "/";
}

export interface NormalizeOptions {
  towns: readonly string[];
  statuses: readonly string[];
  sortKeys: readonly string[];
}

export interface NormalizedParams {
  town?: string;
  status?: string;
  sort?: string;
  dir?: "asc" | "desc";
  needsRedirect: boolean;
  cleanedQuery: string;
}

/**
 * Validates town/status/sort/dir against the allowed sets, dropping anything empty or
 * unrecognized. `needsRedirect` tells the caller whether any of those four keys had to be
 * dropped, so the page can redirect to the cleaned-up URL and keep the filter UI in sync
 * with the results it renders.
 */
export function normalizeParams(sp: SP, { towns, statuses, sortKeys }: NormalizeOptions): NormalizedParams {
  const rawTown = one(sp.town);
  const rawStatus = one(sp.status);
  const rawSort = one(sp.sort);
  const rawDir = one(sp.dir);

  const town = rawTown && towns.includes(rawTown) ? rawTown : undefined;
  const status = rawStatus && statuses.includes(rawStatus) ? rawStatus : undefined;
  const sort = rawSort && sortKeys.includes(rawSort) ? rawSort : undefined;
  const dir = rawDir === "asc" || rawDir === "desc" ? rawDir : undefined;

  const needsRedirect =
    (rawTown !== undefined && town === undefined) ||
    (rawStatus !== undefined && status === undefined) ||
    (rawSort !== undefined && sort === undefined) ||
    (rawDir !== undefined && dir === undefined);

  const cleanedQuery = qs(sp, { town, status, sort, dir });

  return { town, status, sort, dir, needsRedirect, cleanedQuery };
}
