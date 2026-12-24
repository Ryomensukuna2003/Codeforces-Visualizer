/**
 * What changed for a handle, and how its practice is spread over time.
 *
 * No runtime imports: Node's type stripping cannot resolve extensionless repo
 * imports, so `progress.test.mjs` could not load this file otherwise. The
 * caller passes `pivot` (reachFloor of the rating), `nowSec` and every
 * formatter-dependent choice.
 *
 * Days, weeks and months are the visitor's local calendar. Day stepping goes
 * through whole-day numbers built from calendar fields, never `+ 86400`, so a
 * daylight-saving change cannot split or merge a day.
 */

export type ProgressSubmission = {
  creationTimeSeconds: number;
  verdict?: string;
  problem?: { name: string; rating?: number; contestId?: number; index?: string };
};

export type ProgressRating = {
  contestId?: number;
  contestName?: string;
  rank: number;
  oldRating: number;
  newRating: number;
  ratingUpdateTimeSeconds: number;
};

export type FirstSolve = {
  key: string;
  at: number;
  rating?: number;
  contestId?: number;
  index?: string;
};

const DAY_MS = 86_400_000;

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

const validRating = (r: unknown): number | undefined => (isNum(r) && r > 0 ? r : undefined);

/** Local calendar day as a whole number, stable across daylight-saving changes. */
function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

const dayNumberOf = (sec: number) => dayNumber(new Date(sec * 1000));

function dayNumberToLocalNoonSec(n: number): number {
  const d = new Date(n * DAY_MS);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12).getTime() / 1000;
}

const subsOf = (subs: unknown): ProgressSubmission[] =>
  Array.isArray(subs) ? subs.filter((s) => s && isNum(s.creationTimeSeconds)) : [];

/**
 * One entry per solved problem, oldest first. The key is `name|rating`, the key
 * of the overview "Solved" stat, so totals match. Gym and team submissions are
 * included because that stat includes them.
 */
export function firstSolves(subs: ProgressSubmission[]): FirstSolve[] {
  const byKey = new Map<string, FirstSolve>();
  for (const s of subsOf(subs)) {
    if (s.verdict !== "OK" || !s.problem) continue;
    const key = `${s.problem.name}|${s.problem.rating}`;
    const seen = byKey.get(key);
    if (seen && seen.at <= s.creationTimeSeconds) continue;
    byKey.set(key, {
      key,
      at: s.creationTimeSeconds,
      rating: validRating(s.problem.rating),
      contestId: s.problem.contestId,
      index: s.problem.index,
    });
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at);
}

type RatingDelta = {
  from: number;
  to: number;
  delta: number;
  /**
   * The only contest in the window is the handle's first rated one, whose
   * `oldRating` is 0, so there is no "before" to measure from.
   */
  firstOnly: boolean;
};

/**
 * The one rating-change rule, for the masthead and the strip. A window is
 * `fromSec <= t <= toSec`. Codeforces reports `oldRating: 0` for a first rated
 * contest, and "+364 from unrated" is not progress, so that contest counts from
 * its own `newRating`.
 */
export function deltaSince(
  ratings: ProgressRating[],
  fromSec: number,
  toSec = Infinity,
): RatingDelta | null {
  const all = (Array.isArray(ratings) ? ratings : [])
    .filter((r) => r && isNum(r.ratingUpdateTimeSeconds))
    .sort((a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds);
  const inWindow = all.filter(
    (r) => r.ratingUpdateTimeSeconds >= fromSec && r.ratingUpdateTimeSeconds <= toSec,
  );
  if (!inWindow.length) return null;

  const firstOfWindow = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const first = firstOfWindow === all[0] && firstOfWindow.oldRating === 0;
  const from = first ? firstOfWindow.newRating : firstOfWindow.oldRating;
  const firstOnly = first && inWindow.length === 1;
  return { from, to: last.newRating, delta: last.newRating - from, firstOnly };
}

export type WindowStats = {
  solved: number;
  solvedAbove: number;
  /** Solves that have a rating. `solved - rated` have none yet. */
  rated: number;
  hardest: FirstSolve | null;
  submissions: number;
  ac: number;
  acRate: number | null;
  contests: ProgressRating[];
  ratingFrom: number | null;
  ratingTo: number | null;
  ratingDelta: number | null;
  /** The only contest in the window is the first one: there is no "before". */
  ratingFirstOnly: boolean;
  bestRank: number | null;
  activeDays: number;
  windowDays: number;
};

const inWindow = (t: number, fromSec: number, nowSec: number) => t >= fromSec && t <= nowSec;

/** Local midnight that opens a window of `days` local calendar days ending today, today included. */
export function windowStart(nowSec: number, days: number): number {
  const now = new Date(nowSec * 1000);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Math.max(1, days) - 1)).getTime() / 1000;
}

/**
 * The note under an "above {pivot}" count. Codeforces rates a fresh problem some
 * days after its round, so a solve without a rating is not a solve below the pivot.
 */
export function aboveNote(solved: number, rated: number, above: number, pivot: number): string {
  if (solved <= 0) return "nothing new";
  if (rated <= 0) return "ratings not published yet";
  if (rated < solved) return `${above} above ${pivot} · ${solved - rated} not rated yet`;
  return `${above} above ${pivot}`;
}

export function windowStats(
  subs: ProgressSubmission[],
  ratings: ProgressRating[],
  fromSec: number,
  nowSec: number,
  pivot: number,
): WindowStats {
  const all = subsOf(subs);
  const solves = firstSolves(all).filter((s) => inWindow(s.at, fromSec, nowSec));

  let hardest: FirstSolve | null = null;
  for (const s of solves) {
    if (s.rating === undefined) continue;
    if (!hardest || s.rating >= (hardest.rating as number)) hardest = s;
  }

  const days = new Set<number>();
  let submissions = 0;
  let ac = 0;
  for (const s of all) {
    if (!inWindow(s.creationTimeSeconds, fromSec, nowSec)) continue;
    submissions++;
    if (s.verdict === "OK") ac++;
    days.add(dayNumberOf(s.creationTimeSeconds));
  }

  const contests = (Array.isArray(ratings) ? ratings : [])
    .filter((r) => r && isNum(r.ratingUpdateTimeSeconds) && inWindow(r.ratingUpdateTimeSeconds, fromSec, nowSec))
    .sort((a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds);
  const d = deltaSince(ratings, fromSec, nowSec);
  const ranks = contests.map((c) => c.rank).filter((r) => isNum(r) && r > 0);

  return {
    solved: solves.length,
    solvedAbove: solves.filter((s) => s.rating !== undefined && s.rating > pivot).length,
    rated: solves.filter((s) => s.rating !== undefined).length,
    hardest,
    submissions,
    ac,
    acRate: submissions === 0 ? null : Math.round((100 * ac) / submissions),
    contests,
    ratingFrom: d ? d.from : null,
    ratingTo: d ? d.to : null,
    ratingDelta: d ? d.delta : null,
    ratingFirstOnly: !!d && d.firstOnly,
    bestRank: ranks.length ? Math.min(...ranks) : null,
    activeDays: days.size,
    windowDays: Math.max(1, dayNumberOf(nowSec) - dayNumberOf(fromSec) + 1),
  };
}

/** First solves since Monday 00:00 local, and in the Monday-to-Monday week before. */
export function weekCounts(solves: FirstSolve[], nowSec: number): { thisWeek: number; lastWeek: number } {
  const now = new Date(nowSec * 1000);
  const sinceMonday = (now.getDay() + 6) % 7;
  const y = now.getFullYear();
  const m = now.getMonth();
  const thisMonday = new Date(y, m, now.getDate() - sinceMonday).getTime() / 1000;
  const lastMonday = new Date(y, m, now.getDate() - sinceMonday - 7).getTime() / 1000;
  let thisWeek = 0;
  let lastWeek = 0;
  for (const s of solves) {
    if (s.at >= thisMonday && s.at <= nowSec) thisWeek++;
    else if (s.at >= lastMonday && s.at < thisMonday) lastWeek++;
  }
  return { thisWeek, lastWeek };
}

export type Period = {
  /** `YYYY-MM` for a month, `YYYY` for a year. */
  key: string;
  year: number;
  /** 0 to 11 for a month, null for a year. */
  month: number | null;
  solved: number;
  /** Solves that have a rating. `above` is only meaningful when this is above 0. */
  rated: number;
  above: number;
  atOrBelow: number;
  unrated: number;
  hardest: number | null;
  submissions: number;
  ac: number;
  acRate: number | null;
};

function emptyPeriod(key: string, year: number, month: number | null): Period {
  return {
    key,
    year,
    month,
    solved: 0,
    rated: 0,
    above: 0,
    atOrBelow: 0,
    unrated: 0,
    hardest: null,
    submissions: 0,
    ac: 0,
    acRate: null,
  };
}

function fillPeriods(
  periods: Map<string, Period>,
  keyOf: (d: Date) => string,
  solves: FirstSolve[],
  subs: ProgressSubmission[],
  pivot: number,
) {
  for (const s of solves) {
    const p = periods.get(keyOf(new Date(s.at * 1000)));
    if (!p) continue;
    p.solved++;
    if (s.rating === undefined) p.unrated++;
    else {
      p.rated++;
      if (s.rating > pivot) p.above++;
      else p.atOrBelow++;
    }
    if (s.rating !== undefined && (p.hardest === null || s.rating > p.hardest)) p.hardest = s.rating;
  }
  for (const s of subsOf(subs)) {
    const p = periods.get(keyOf(new Date(s.creationTimeSeconds * 1000)));
    if (!p) continue;
    p.submissions++;
    if (s.verdict === "OK") p.ac++;
  }
  for (const p of periods.values()) {
    p.acRate = p.submissions === 0 ? null : Math.round((100 * p.ac) / p.submissions);
  }
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const monthKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
const yearKey = (d: Date) => String(d.getFullYear());

/** The last `count` calendar months ending with the current one. Oldest first, zeros kept. */
export function monthly(
  solves: FirstSolve[],
  subs: ProgressSubmission[],
  pivot: number,
  nowSec: number,
  count = 12,
): Period[] {
  const now = new Date(nowSec * 1000);
  const periods = new Map<string, Period>();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    periods.set(monthKey(d), emptyPeriod(monthKey(d), d.getFullYear(), d.getMonth()));
  }
  fillPeriods(periods, monthKey, solves, subs, pivot);
  return [...periods.values()];
}

/**
 * One period per calendar year from the first submission's year to the current
 * year, so the `solved` column sums to the total. Oldest first.
 */
export function yearly(
  solves: FirstSolve[],
  subs: ProgressSubmission[],
  pivot: number,
  nowSec: number,
): Period[] {
  const all = subsOf(subs);
  const nowYear = new Date(nowSec * 1000).getFullYear();
  let firstYear = nowYear;
  let lastYear = nowYear;
  for (const s of all) {
    const y = new Date(s.creationTimeSeconds * 1000).getFullYear();
    if (y < firstYear) firstYear = y;
    if (y > lastYear) lastYear = y;
  }
  const periods = new Map<string, Period>();
  for (let y = firstYear; y <= lastYear; y++) periods.set(String(y), emptyPeriod(String(y), y, null));
  fillPeriods(periods, yearKey, solves, all, pivot);
  return [...periods.values()];
}

type RatingRow = { rating: number | null; count: number };

type ByRating = {
  /** One row per 100, ascending, then a final row with `rating: null`. */
  rows: RatingRow[];
  rated: number;
  unrated: number;
  max: number;
};

const RATING_MIN = 800;
const RATING_MAX = 3500;

export function byRating(solves: FirstSolve[], pivot: number): ByRating {
  const bucket = (r: number) => Math.min(RATING_MAX, Math.max(RATING_MIN, Math.floor(r / 100) * 100));
  const counts = new Map<number, number>();
  let unrated = 0;
  let highest = 0;
  for (const s of solves) {
    if (s.rating === undefined) {
      unrated++;
      continue;
    }
    const b = bucket(s.rating);
    counts.set(b, (counts.get(b) ?? 0) + 1);
    if (b > highest) highest = b;
  }
  const top = Math.min(RATING_MAX, Math.max(highest, pivot + 400));
  const rows: RatingRow[] = [];
  for (let r = RATING_MIN; r <= top; r += 100) rows.push({ rating: r, count: counts.get(r) ?? 0 });
  rows.push({ rating: null, count: unrated });
  return {
    rows,
    rated: solves.length - unrated,
    unrated,
    max: Math.max(0, ...rows.map((r) => r.count)),
  };
}

export type Streaks = {
  current: number;
  /** The current run ends today. False when it ends yesterday or `current` is 0. */
  currentEndsToday: boolean;
  longest: number;
  /** Local noon of the longest run's last day in epoch seconds, or null with no accepted day. */
  longestEndSec: number | null;
  longestRunning: boolean;
  /** Local noon of the newest accepted day, or null when there is none. */
  lastSolveDay: number | null;
  /** Local noon of the current run's first day, or null when `current` is 0. */
  currentStartDay: number | null;
  /** Accepted days among the 30 local days ending today. */
  days30: number;
};

/**
 * Accepted days are local days with at least one accepted submission, repeats
 * of old problems included. The current run may end yesterday: today is not
 * over yet.
 */
export function streaks(subs: ProgressSubmission[], nowSec: number): Streaks {
  const days = new Set<number>();
  for (const s of subsOf(subs)) {
    if (s.verdict === "OK") days.add(dayNumberOf(s.creationTimeSeconds));
  }
  const today = dayNumberOf(nowSec);
  let lastDay: number | null = null;
  for (const d of days) if (d <= today && (lastDay === null || d > lastDay)) lastDay = d;

  const endsToday = days.has(today);
  let cursor = endsToday ? today : today - 1;
  let current = 0;
  while (days.has(cursor)) {
    current++;
    cursor--;
  }

  let longest = 0;
  let longestEnd: number | null = null;
  for (const d of [...days].sort((a, b) => a - b)) {
    if (days.has(d - 1)) continue;
    let end = d;
    while (days.has(end + 1)) end++;
    const len = end - d + 1;
    if (len >= longest) {
      longest = len;
      longestEnd = end;
    }
  }

  let days30 = 0;
  for (let d = today - 29; d <= today; d++) if (days.has(d)) days30++;

  return {
    current,
    currentEndsToday: endsToday,
    longest,
    longestEndSec: longestEnd === null ? null : dayNumberToLocalNoonSec(longestEnd),
    longestRunning: longestEnd !== null && longestEnd >= today - 1,
    lastSolveDay: lastDay === null ? null : dayNumberToLocalNoonSec(lastDay),
    currentStartDay: current > 0 ? dayNumberToLocalNoonSec(cursor + 1) : null,
    days30,
  };
}

export type HistoryRow = { capturedOn: string } & Record<string, unknown>;

type ThenNow<T extends HistoryRow> = {
  /** Rows returned (at most 400, the newest). */
  n: number;
  /** Distinct `capturedOn` dates. */
  dates: number;
  first: T | null;
  last: T | null;
};

const dateOf = (row: HistoryRow) => String(row.capturedOn).slice(0, 10);

/** First and last of a snapshot history that is oldest first. */
export function thenAndNow<T extends HistoryRow>(history: T[]): ThenNow<T> {
  const rows = (Array.isArray(history) ? history : []).filter((r) => r && r.capturedOn);
  return {
    n: rows.length,
    dates: new Set(rows.map(dateOf)).size,
    first: rows[0] ?? null,
    last: rows[rows.length - 1] ?? null,
  };
}

/** `last - first`, or null when either side is missing. */
export function changeOf(first: unknown, last: unknown): number | null {
  return isNum(first) && isNum(last) ? last - first : null;
}
