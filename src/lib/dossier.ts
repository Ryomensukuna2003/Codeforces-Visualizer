/**
 * Dossier design language — the shared encodings every screen reads from.
 *
 * Palette is black / white / red only. Rank, difficulty and mastery are encoded
 * as luminance steps (`--band-*` fills, `--tier-*` labels), never as hue; red
 * (`text-alert` for text, `#ef4444` for fills and rules) is reserved for failure
 * and urgency. Radius is 0 everywhere.
 */

/** Rank tiers, low to high. Index into BAND_FILL / TIER_TEXT / TIER_STROKE. */
const TIERS = [
  { name: "newbie", lo: 0, hi: 1200 },
  { name: "pupil", lo: 1200, hi: 1400 },
  { name: "specialist", lo: 1400, hi: 1600 },
  { name: "expert", lo: 1600, hi: Infinity },
] as const;

/**
 * Chart rank bands, using Codeforces' real tier boundaries so the bands stay
 * meaningful for high-rated users. Fills are the same luminance ramp expressed
 * as foreground opacity — on black these land on #0d0d0d / #161616 / #1f1f1f /
 * #292929 and keep climbing, and the ramp still reads correctly in light mode.
 */
export const RANK_BANDS = [
  { name: "newbie", lo: 0, hi: 1200, tier: 0, opacity: 0.052 },
  { name: "pupil", lo: 1200, hi: 1400, tier: 1, opacity: 0.088 },
  { name: "specialist", lo: 1400, hi: 1600, tier: 2, opacity: 0.124 },
  { name: "expert", lo: 1600, hi: 1900, tier: 3, opacity: 0.164 },
  { name: "cand. master", lo: 1900, hi: 2100, tier: 3, opacity: 0.204 },
  { name: "master", lo: 2100, hi: 2300, tier: 3, opacity: 0.244 },
  { name: "int. master", lo: 2300, hi: 2400, tier: 3, opacity: 0.284 },
  { name: "grandmaster", lo: 2400, hi: 2600, tier: 3, opacity: 0.324 },
  { name: "int. gm", lo: 2600, hi: 3000, tier: 3, opacity: 0.364 },
  { name: "legendary", lo: 3000, hi: 4200, tier: 3, opacity: 0.404 },
] as const;

/** Snap a rating window out to the enclosing band boundaries. */
export function snapDomain(min: number, max: number): [number, number] {
  const lo = min - 100;
  const hi = max + 100;
  let outLo: number = RANK_BANDS[0].lo;
  let outHi: number = RANK_BANDS[RANK_BANDS.length - 1].hi;
  for (const b of RANK_BANDS) {
    if (b.lo <= lo) outLo = b.lo;
  }
  for (let i = RANK_BANDS.length - 1; i >= 0; i--) {
    if (RANK_BANDS[i].hi >= hi) outHi = RANK_BANDS[i].hi;
  }
  return [outLo, Math.max(outHi, outLo + 200)];
}

/** Matching label / line colours, as raw colours (charts, SVG). */
export const TIER_STROKE = [
  "hsl(var(--tier-1))",
  "hsl(var(--tier-2))",
  "hsl(var(--tier-3))",
  "hsl(var(--tier-4))",
] as const;

/** Matching label colours as Tailwind classes (text in JSX). */
const TIER_TEXT = [
  "text-tier-1",
  "text-tier-2",
  "text-tier-3",
  "text-tier-4",
] as const;

const DEFAULT_WALL = 1600;
const MAX_RATING = 3500;

/** The rung where the difficulty wall starts for this user — flagged red throughout. */
export function wallFor(rating?: number | null): number {
  if (!rating) return DEFAULT_WALL;
  return Math.min(MAX_RATING, Math.floor(rating / 100) * 100 + 300);
}

/** The 13 rungs of the problem ladder: the wall sits 400 below the top, clamped to 800-3500. */
export function ladderWindow(wall: number): { from: number; to: number } {
  let to = wall + 400;
  let from = to - 1200;
  if (from < 800) {
    from = 800;
    to = 2000;
  }
  if (to > MAX_RATING) {
    to = MAX_RATING;
    from = to - 1200;
  }
  return { from, to };
}

/** Bar height as a percent of the column, relative to the user's best rung in the window. */
export function rungBarHeight(pct: number, maxPct: number): number {
  return maxPct > 0 ? (pct / maxPct) * 100 : 0;
}

function tierIndex(rating: number | undefined | null): number {
  if (!rating) return 0;
  for (let i = TIERS.length - 1; i >= 0; i--) {
    if (rating >= TIERS[i].lo) return i;
  }
  return 0;
}

/** Luminance-ramp text class for a problem/contest rating. */
export function ratingText(rating: number | undefined | null): string {
  if (!rating) return "text-faint";
  return TIER_TEXT[tierIndex(rating)];
}

const VERDICT_MAP: Record<string, string> = {
  WRONG_ANSWER: "WA",
  TIME_LIMIT_EXCEEDED: "TLE",
  MEMORY_LIMIT_EXCEEDED: "MLE",
  RUNTIME_ERROR: "RE",
  COMPILATION_ERROR: "CE",
  CHALLENGED: "HACK",
  SKIPPED: "SKIP",
  IDLENESS_LIMIT_EXCEEDED: "ILE",
  PRESENTATION_ERROR: "PE",
  TESTING: "…",
};

/** `OK` -> `AC`, everything else to its Codeforces shorthand. */
export function verdictShort(verdict: string): string {
  if (verdict === "OK") return "AC";
  return VERDICT_MAP[verdict] ?? verdict;
}

const VERDICT_LONG: Record<string, string> = {
  AC: "Accepted",
  WA: "Wrong answer",
  TLE: "Time limit exceeded",
  MLE: "Memory limit exceeded",
  RE: "Runtime error",
  CE: "Compilation error",
  HACK: "Challenged",
  SKIP: "Skipped",
  ILE: "Idleness limit exceeded",
  PE: "Presentation error",
};

/**
 * The spoken form of a verdict code. The column is deliberately terse for
 * scanning, but "WA" announced bare is not a word — screen readers get this
 * instead, via an `sr-only` span beside the code.
 */
export function verdictLong(verdict: string): string {
  const short = verdictShort(verdict);
  return VERDICT_LONG[short] ?? short;
}

/** The segmented filter on /submissions. */
export const VERDICT_FILTERS = ["ALL", "AC", "WA", "TLE", "RE", "MLE"] as const;
export type VerdictFilter = (typeof VERDICT_FILTERS)[number];

/** Seconds -> `m:ss`, the contest clock used across /analysis and the strips. */
export function clock(seconds: number): string {
  const sign = seconds < 0 ? "−" : "";
  const s = Math.abs(Math.round(seconds));
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Seconds -> `h:mm`, for the contest-duration axis under the gantt. */
export function hourClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
}

/** Seconds -> `45s`, `4m 28s`, `1h 30m`: the one duration format for prose, cells and strips. */
export function duration(seconds: number): string {
  const total = Math.round(Math.abs(seconds));
  const sign = seconds < 0 && total > 0 ? "−" : "";
  if (total < 60) return `${sign}${total}s`;
  if (total < 3600) {
    return `${sign}${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
  }
  return `${sign}${Math.floor(total / 3600)}h ${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}m`;
}

/** Seconds -> an axis label on a 15-minute grid: `0`, `45m`, `1h 30m`, `3h`. */
export function axisTick(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes === 0) return "0";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");
const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const LONG_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Thin-space grouping, matching the prototypes' `1 284` / `3 900KB`. */
export function group(n: number): string {
  return NUMBER_FORMAT.format(n).replace(/,/g, " ");
}

/** Memory as a human unit — `393 000KB` wrapped its column and read as noise. */
export function bytes(n: number | undefined | null): string {
  if (!n) return "—";
  const kb = n / 1024;
  if (kb < 1000) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

export function shortDate(seconds: number): string {
  return SHORT_DATE.format(new Date(seconds * 1000));
}

export function longDate(seconds: number): string {
  return LONG_DATE.format(new Date(seconds * 1000));
}

/** The numbered sidebar — also the source of each page's eyebrow. */
export const NAV = [
  { num: "01", label: "Overview", href: "/", eyebrow: "Codeforces dossier" },
  { num: "02", label: "Progress", href: "/progress", eyebrow: "Change over time" },
  { num: "03", label: "Submissions", href: "/submissions", eyebrow: "Submission log" },
  { num: "04", label: "Problems", href: "/problems", eyebrow: "Problem ladder" },
  { num: "05", label: "Rating change", href: "/rating_change", eyebrow: "Rated history" },
  { num: "06", label: "Timeline", href: "/analysis", eyebrow: "Contest post-mortem" },
  { num: "07", label: "Blogs", href: "/blogs", eyebrow: "Community" },
  { num: "08", label: "Feedback", href: "/feedback", eyebrow: "Feedback" },
] as const;

export function eyebrowFor(href: string): string {
  const item = NAV.find((n) => n.href === href);
  return item ? `${item.num} — ${item.eyebrow}` : "";
}

/** What a page says when the store holds a failed load in place of data. */
export function loadFailureText(error: string, handle?: string | null): string {
  if (error !== "Username is not Valid") {
    return "Codeforces did not answer. Nothing is wrong with your handle — try again in a minute.";
  }
  return handle
    ? `Codeforces has no user named ${handle}. Check the spelling.`
    : "Codeforces has no user by that name. Check the spelling.";
}

/**
 * `href` with `?handle=` set to the handle on screen. Other parameters and the
 * fragment stay; an existing `handle` is replaced in place. No handle, no change.
 */
export function withHandle(href: string, handle?: string | null): string {
  if (!handle) return href;
  const hashAt = href.indexOf("#");
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const rest = hashAt === -1 ? href : href.slice(0, hashAt);
  const queryAt = rest.indexOf("?");
  const path = queryAt === -1 ? rest : rest.slice(0, queryAt);
  const params = new URLSearchParams(queryAt === -1 ? "" : rest.slice(queryAt + 1));
  params.set("handle", handle);
  return `${path}?${params.toString()}${hash}`;
}
