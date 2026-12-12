// Per-source scraping policy. Review record: docs/SOURCE_TOS_REVIEW.md.
// Adding a source to SOURCES (src/lib/pipeline.ts) requires an entry here, and a live
// source needs a recorded ToS review (`tosReviewedOn`). Raising the run cadence above
// `maxRequestsPerDay` requires a new review. Enforced by policy.test.ts.

export interface SourcePolicy {
  /** Site-wide Terms of Service URL, or null if none is published. */
  tosUrl: string | null;
  /** ISO date (YYYY-MM-DD) the ToS was reviewed; null = never reviewed. */
  tosReviewedOn: string | null;
  /** Whether robots.txt permits crawling; null = unknown / could not be confirmed. */
  robotsAllows: boolean | null;
  /** Maximum requests per source per day that the review covers. */
  maxRequestsPerDay: number;
  /**
   * No current source sets this (Harmon Law, the last one, was removed in WAY-103/WAY-30). It is
   * kept so a future dead source can be parked without failing the policy tests, which read it.
   */
  unreachable?: boolean;
  notes: string;
}

/** Keys must match `name` in SOURCES (src/lib/pipeline.ts) exactly. */
export const SOURCE_POLICIES: Record<string, SourcePolicy> = {
  "Bay State Auction": {
    tosUrl: null,
    tosReviewedOn: "2026-12-10",
    robotsAllows: null,
    maxRequestsPerDay: 1,
    notes:
      "No ToS published (/terms returns the homepage). robots.txt could not be confirmed to exist; no directive blocking crawling found. All rights reserved.",
  },
  "Paul E. Saperstein Co.": {
    tosUrl: null,
    tosReviewedOn: "2026-12-10",
    robotsAllows: true,
    maxRequestsPerDay: 1,
    notes:
      "No ToS or privacy page published. robots.txt: User-agent * with empty Disallow. All rights reserved.",
  },
  "Sullivan & Sullivan Auctioneers": {
    tosUrl: null,
    tosReviewedOn: "2026-12-11",
    robotsAllows: true,
    maxRequestsPerDay: 1,
    notes:
      "robots.txt: User-agent * with Crawl-delay 30 and no Disallow. No ToS or privacy link in the header or footer. Footer: \"© 2026 Sullivan & Sullivan Auctioneers, LLC. All rights reserved.\" One GET of the MA page per run.",
  },
};

/** Throws unless the source has a policy and a recorded ToS review (unreachable sources are exempt). */
export function assertSourceReviewed(name: string): void {
  const policy = SOURCE_POLICIES[name];
  if (!policy) {
    throw new Error(`No scraping policy for source "${name}"; add one to SOURCE_POLICIES and review its ToS.`);
  }
  if (policy.unreachable) return;
  if (!policy.tosReviewedOn) {
    throw new Error(`Source "${name}" has no recorded ToS review (see docs/SOURCE_TOS_REVIEW.md).`);
  }
}
