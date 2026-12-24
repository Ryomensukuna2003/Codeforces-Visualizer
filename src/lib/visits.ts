/**
 * Which moment counts as "your last visit" for a handle, kept in localStorage.
 * The server cannot tell visitors apart, so the browser keeps the record.
 *
 * No runtime imports (see progress.ts). `now` and the storage object are
 * arguments so Node can test it.
 */

export type VisitStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

type VisitRecord = { day: string; lastAt: number; prevAt: number | null };
type VisitKind = "new" | "returned" | "same-day";

export const VISITS_KEY = "cfstats.visits";
export const VISITOR_KEY = "cfstats.visitor";
export const MAX_HANDLES = 20;
const MIN_GAP_MS = 6 * 3_600_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isMs = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

export function localDay(ms: number): string {
  const d = new Date(ms);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function validRecord(raw: unknown, now: number): VisitRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.day !== "string" || !DAY_RE.test(r.day)) return null;
  if (!isMs(r.lastAt)) return null;
  if (r.prevAt !== null && !isMs(r.prevAt)) return null;
  return {
    day: r.day,
    lastAt: Math.min(r.lastAt, now),
    prevAt: r.prevAt === null ? null : Math.min(r.prevAt as number, now),
  };
}

function readAll(storage: VisitStorage, now: number): Map<string, VisitRecord> {
  const out = new Map<string, VisitRecord>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage.getItem(VISITS_KEY) ?? "null");
  } catch (error) {
    if (error instanceof SyntaxError) return out;
    throw error;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
  for (const [handle, raw] of Object.entries(parsed)) {
    const record = validRecord(raw, now);
    if (record) out.set(handle, record);
  }
  return out;
}

const keyOf = (handle: string) => String(handle ?? "").trim().toLowerCase();
const keepOf = (handle: string | undefined) => (handle ? keyOf(handle) : null);

function classify(record: VisitRecord | undefined, now: number): VisitKind {
  if (!record) return "new";
  if (record.day === localDay(now) || now - record.lastAt < MIN_GAP_MS) return "same-day";
  return "returned";
}

/** Pure read. A throwing storage yields no baseline and nothing to count. */
export function readVisit(
  storage: VisitStorage,
  handle: string,
  now: number,
): { baselineMs: number | null; kind: VisitKind } {
  const key = keyOf(handle);
  if (!key) return { baselineMs: null, kind: "same-day" };
  try {
    const record = readAll(storage, now).get(key);
    const kind = classify(record, now);
    if (!record) return { baselineMs: null, kind: "new" };
    return { baselineMs: kind === "same-day" ? record.prevAt : record.lastAt, kind };
  } catch {
    return { baselineMs: null, kind: "same-day" };
  }
}

/** Records this visit. After a `returned` commit the same baseline is read back as `prevAt`. */
export function commitVisit(storage: VisitStorage, handle: string, now: number, keep?: string): void {
  const key = keyOf(handle);
  if (!key) return;
  const keepKey = keepOf(keep);
  try {
    const all = readAll(storage, now);
    const record = all.get(key);
    const kind = classify(record, now);
    if (!record) {
      all.set(key, { day: localDay(now), lastAt: now, prevAt: null });
    } else if (kind === "same-day") {
      all.set(key, { ...record, lastAt: now });
    } else {
      all.set(key, { day: localDay(now), lastAt: now, prevAt: record.lastAt });
    }
    while (all.size > MAX_HANDLES) {
      let oldest: string | null = null;
      for (const [h, r] of all) {
        if (h !== key && h !== keepKey && (oldest === null || r.lastAt < (all.get(oldest) as VisitRecord).lastAt)) oldest = h;
      }
      if (oldest === null) break;
      all.delete(oldest);
    }
    storage.setItem(VISITS_KEY, JSON.stringify(Object.fromEntries(all)));
  } catch {
    // Storage is optional: a blocked or full store must not break the page.
  }
}

/**
 * The browser-wide record behind the visit counters. `new` the first time,
 * `returned` on a later local day, else `same-day`. Nothing is counted when the
 * write fails, so a blocked store cannot inflate `visit:new`.
 */
export function commitVisitor(storage: VisitStorage, now: number): VisitKind {
  const today = localDay(now);
  try {
    let day: string | null = null;
    try {
      const raw = JSON.parse(storage.getItem(VISITOR_KEY) ?? "null");
      if (raw && typeof raw.day === "string" && DAY_RE.test(raw.day)) day = raw.day;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (day !== null && day >= today) {
      if (day > today) storage.setItem(VISITOR_KEY, JSON.stringify({ day: today }));
      return "same-day";
    }
    storage.setItem(VISITOR_KEY, JSON.stringify({ day: today }));
    return day === null ? "new" : "returned";
  } catch {
    return "same-day";
  }
}

/**
 * The fallback baseline for a browser with no record: the newest snapshot row
 * dated before today's UTC date, as that date at 00:00 UTC. Only the date is
 * used, never a stored number.
 */
export function snapshotBaselineMs(history: unknown, now: number): number | null {
  if (!Array.isArray(history)) return null;
  const todayUtc = new Date(now).toISOString().slice(0, 10);
  let best: string | null = null;
  for (const row of history) {
    const raw = row && typeof row === "object" ? (row as { capturedOn?: unknown }).capturedOn : null;
    if (typeof raw !== "string" || !DAY_RE.test(raw.slice(0, 10))) continue;
    const date = raw.slice(0, 10);
    if (date < todayUtc && (best === null || date > best)) best = date;
  }
  return best === null ? null : Date.parse(`${best}T00:00:00Z`);
}
