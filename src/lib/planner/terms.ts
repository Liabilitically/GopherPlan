export interface ParsedTerm {
  year: number;
  season: "Fall" | "Spring" | "Summer";
  order: number;
}

/**
 * Parses a normalized UMN term string (e.g. "Spring 2027", "Fall 2026")
 * into sortable year/season/ordinal fields.
 */
export function parseTermOrdinal(term: string): ParsedTerm | null {
  const m = term.trim().match(/^(Fall|Spring|Summer)\s+(\d{4})$/i);
  if (!m) return null;
  const rawSeason = m[1].toLowerCase();
  const year = Number(m[2]);
  const season =
    rawSeason === "fall" ? "Fall" : rawSeason === "spring" ? "Spring" : "Summer";
  const seasonIdx = season === "Spring" ? 1 : season === "Summer" ? 2 : 3;
  return { year, season, order: year * 10 + seasonIdx };
}

/**
 * Returns the current UMN Twin Cities academic term for a given date.
 * Months 1-5 -> Spring YYYY; 6-8 -> Summer YYYY; 9-12 -> Fall YYYY.
 */
export function getCurrentAcademicTerm(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month <= 5) return `Spring ${year}`;
  if (month <= 8) return `Summer ${year}`;
  return `Fall ${year}`;
}

/**
 * Returns the earliest upcoming regular semester (Spring or Fall) still open
 * or ahead in the current/next academic year relative to `now`.
 * - Sep-Dec (Fall semester, e.g. Dec 2026) -> Spring (year + 1) ("Spring 2027")
 * - Early Jan (add/drop before Jan 25) -> Spring (year)
 * - Late Jan-Aug -> Fall (year)
 */
export function getNextPlanningTerm(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (month >= 9) return `Spring ${year + 1}`;
  if (month === 1 && day <= 25) return `Spring ${year}`;
  return `Fall ${year}`;
}

/**
 * Returns the immediate next Fall/Spring semester strictly after a given term.
 */
export function getNextRegularTermAfter(term: string): string | null {
  const parsed = parseTermOrdinal(term);
  if (!parsed) return null;
  if (parsed.season === "Spring" || parsed.season === "Summer") {
    return `Fall ${parsed.year}`;
  }
  return `Spring ${parsed.year + 1}`;
}

/**
 * Builds an ordered list of regular (Fall/Spring) planning & graduation terms
 * starting from the earliest upcoming term relative to `now`, while preserving
 * any saved term passed in `ensureIncludedTerm`.
 */
export function getUpcomingGraduationTerms(
  now: Date = new Date(),
  count = 10,
  ensureIncludedTerm?: string | null,
): string[] {
  const first = parseTermOrdinal(getNextPlanningTerm(now))!;
  let year = first.year;
  let season: "Fall" | "Spring" = first.season === "Spring" ? "Spring" : "Fall";
  const terms: string[] = [];

  for (let i = 0; i < count; i++) {
    terms.push(`${season} ${year}`);
    if (season === "Fall") {
      season = "Spring";
      year += 1;
    } else {
      season = "Fall";
    }
  }

  if (ensureIncludedTerm) {
    const trimmed = ensureIncludedTerm.trim();
    const parsedExtra = parseTermOrdinal(trimmed);
    if (parsedExtra && !terms.includes(trimmed)) {
      terms.push(trimmed);
      terms.sort(
        (a, b) => (parseTermOrdinal(a)?.order ?? 0) - (parseTermOrdinal(b)?.order ?? 0),
      );
    }
  }

  return terms;
}
