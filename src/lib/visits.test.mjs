/**
 * The per-handle visit record behind "since your last visit".
 * Run: `node src/lib/visits.test.mjs`
 *
 * Imports the real module (Node strips the types). The zone is pinned so local
 * day boundaries do not depend on the machine running this.
 */
process.env.TZ = "America/New_York";

import assert from "node:assert/strict";
import {
  readVisit,
  commitVisit,
  commitVisitor,
  snapshotBaselineMs,
  localDay,
  VISITS_KEY,
  VISITOR_KEY,
  MAX_HANDLES,
} from "./visits.ts";

const ms = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const HOUR = 3_600_000;

function memory(seed = {}) {
  const data = { ...seed };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

const throwing = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
};

const records = (s) => JSON.parse(s.data[VISITS_KEY]);

// ---------- first visit, then a reload, then a return

{
  const s = memory();
  const day1 = ms(2026, 12, 10, 12);
  assert.deepEqual(readVisit(s, "Tourist", day1), { baselineMs: null, kind: "new" });
  commitVisit(s, "Tourist", day1);
  assert.deepEqual(records(s), { tourist: { day: "2026-12-10", lastAt: day1, prevAt: null } });
  assert.deepEqual(Object.keys(s.data), [VISITS_KEY], "only the visits key is written");

  // Reload an hour later: same day, no baseline (nothing earlier exists).
  assert.deepEqual(readVisit(s, "tourist", day1 + HOUR), { baselineMs: null, kind: "same-day" });
  commitVisit(s, "tourist", day1 + HOUR);
  assert.equal(records(s).tourist.lastAt, day1 + HOUR, "case 2 moves lastAt only");
  assert.equal(records(s).tourist.prevAt, null);
  assert.equal(records(s).tourist.day, "2026-12-10");

  // Twelve days later: a return. The baseline is the last visit.
  const later = ms(2026, 12, 22, 9);
  assert.deepEqual(readVisit(s, "TOURIST", later), { baselineMs: day1 + HOUR, kind: "returned" });
  commitVisit(s, "tourist", later);
  assert.deepEqual(records(s).tourist, { day: "2026-12-22", lastAt: later, prevAt: day1 + HOUR });

  // After the commit, a reload or a second component reads the same baseline.
  for (const n of [later, later + 1000, later + 5 * HOUR]) {
    assert.deepEqual(readVisit(s, "tourist", n), { baselineMs: day1 + HOUR, kind: "same-day" });
  }
  // Strict mode runs the commit twice.
  commitVisit(s, "tourist", later + 10);
  commitVisit(s, "tourist", later + 20);
  assert.equal(records(s).tourist.prevAt, day1 + HOUR);
  assert.equal(readVisit(s, "tourist", later + 30).baselineMs, day1 + HOUR);
}

// ---------- two visits across midnight

{
  const s = memory();
  const late = ms(2026, 12, 10, 23, 50);
  commitVisit(s, "a", late);
  const early = ms(2026, 12, 11, 0, 10);
  assert.equal(localDay(early), "2026-12-11");
  assert.deepEqual(readVisit(s, "a", early), { baselineMs: null, kind: "same-day" }, "20 minutes apart is not a return");
  commitVisit(s, "a", early);
  assert.equal(records(s).a.day, "2026-12-10", "day stays");
  assert.equal(records(s).a.prevAt, null);

  // Six hours or more across midnight is a return.
  const s2 = memory();
  commitVisit(s2, "a", ms(2026, 12, 10, 23, 0));
  assert.equal(readVisit(s2, "a", ms(2026, 12, 11, 4, 59)).kind, "same-day", "5 h 59 min later");
  assert.equal(readVisit(s2, "a", ms(2026, 12, 11, 5, 0)).kind, "returned", "exactly 6 h later, next day");
  assert.equal(readVisit(s2, "a", ms(2026, 12, 11, 5, 0)).baselineMs, ms(2026, 12, 10, 23, 0));
}

// ---------- handles are case-insensitive and independent

{
  const s = memory();
  const t = ms(2026, 12, 10);
  commitVisit(s, "NalaayakK", t);
  assert.deepEqual(Object.keys(records(s)), ["nalaayakk"]);
  assert.equal(readVisit(s, "  nalaayakk ", t + HOUR).kind, "same-day");
  assert.equal(readVisit(s, "tourist", t + HOUR).kind, "new", "another handle has its own record");
  assert.deepEqual(readVisit(s, "", t), { baselineMs: null, kind: "same-day" });
  commitVisit(s, "", t);
  commitVisit(s, undefined, t);
  assert.deepEqual(Object.keys(records(s)), ["nalaayakk"], "empty handle writes nothing");
}

// ---------- validation

{
  const now = ms(2026, 12, 24);
  const bad = [
    { day: 5, lastAt: "x" },
    { day: "2026-12-10", lastAt: -1, prevAt: null },
    { day: "2026-12-10", lastAt: 0, prevAt: null },
    { day: "2026-12-10", lastAt: NaN, prevAt: null },
    { day: "2026-12-10", lastAt: ms(2026, 12, 10), prevAt: "x" },
    { day: "2026-12-10", lastAt: ms(2026, 12, 10), prevAt: 0 },
    { day: "12/10/2026", lastAt: ms(2026, 12, 10), prevAt: null },
    { day: "2026-12-10", lastAt: ms(2026, 12, 10) }, // prevAt missing
    null,
    "x",
    [],
    7,
  ];
  for (const record of bad) {
    const s = memory({ [VISITS_KEY]: JSON.stringify({ h: record }) });
    assert.deepEqual(readVisit(s, "h", now), { baselineMs: null, kind: "new" }, JSON.stringify(record));
    commitVisit(s, "h", now);
    assert.deepEqual(records(s).h, { day: "2026-12-24", lastAt: now, prevAt: null }, "overwritten with a valid record");
  }

  for (const raw of ["not json", "[]", "null", "5", '"x"', "{"]) {
    const s = memory({ [VISITS_KEY]: raw });
    assert.deepEqual(readVisit(s, "h", now), { baselineMs: null, kind: "new" }, raw);
    commitVisit(s, "h", now);
    assert.deepEqual(Object.keys(records(s)), ["h"], raw);
  }

  // Clock moved back: a lastAt in the future is clamped to now. Never a negative age.
  const future = ms(2027, 12, 24);
  const s = memory({ [VISITS_KEY]: JSON.stringify({ h: { day: "2026-12-01", lastAt: future, prevAt: future } }) });
  const read = readVisit(s, "h", now);
  assert.equal(read.kind, "same-day");
  assert.equal(read.baselineMs, now, "prevAt is clamped to now");
  commitVisit(s, "h", now);
  assert.ok(records(s).h.lastAt <= now);
  assert.ok(records(s).h.prevAt <= now);

  // One bad record does not remove the good ones.
  const mixed = memory({
    [VISITS_KEY]: JSON.stringify({ good: { day: "2026-12-01", lastAt: ms(2026, 12, 1), prevAt: null }, bad: { day: 1 } }),
  });
  commitVisit(mixed, "other", now);
  assert.deepEqual(Object.keys(records(mixed)).sort(), ["good", "other"]);

  // A handle called __proto__ is just a key.
  const p = memory();
  commitVisit(p, "__proto__", now);
  assert.equal(readVisit(p, "__proto__", now + HOUR).kind, "same-day");
  assert.equal(({}).polluted, undefined);
}

// ---------- storage that throws

{
  const now = ms(2026, 12, 24);
  assert.deepEqual(readVisit(throwing, "h", now), { baselineMs: null, kind: "same-day" });
  assert.doesNotThrow(() => commitVisit(throwing, "h", now));
  assert.equal(commitVisitor(throwing, now), "same-day", "nothing is counted");

  // Reading works but writing fails: the visitor is not counted either.
  const readOnly = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
  assert.equal(commitVisitor(readOnly, now), "same-day");
  assert.doesNotThrow(() => commitVisit(readOnly, "h", now));
}

// ---------- 20 handle limit

{
  const s = memory();
  const base = ms(2026, 12, 1);
  for (let i = 0; i < MAX_HANDLES; i++) commitVisit(s, `h${i}`, base + i * HOUR);
  assert.equal(Object.keys(records(s)).length, MAX_HANDLES);
  commitVisit(s, "h20", base + 100 * HOUR);
  const keys = Object.keys(records(s));
  assert.equal(keys.length, MAX_HANDLES, "the 21st evicts one");
  assert.ok(!keys.includes("h0"), "the oldest lastAt is the one removed");
  assert.ok(keys.includes("h20") && keys.includes("h1"));

  // Touching an old handle makes it new again.
  commitVisit(s, "h1", base + 200 * HOUR);
  commitVisit(s, "h21", base + 300 * HOUR);
  const after = Object.keys(records(s));
  assert.ok(after.includes("h1"));
  assert.ok(!after.includes("h2"));
}

// ---------- the browser-wide visitor key

{
  const s = memory();
  const d1 = ms(2026, 12, 10, 12);
  assert.equal(commitVisitor(s, d1), "new");
  assert.deepEqual(JSON.parse(s.data[VISITOR_KEY]), { day: "2026-12-10" });
  assert.equal(commitVisitor(s, d1 + HOUR), "same-day");
  assert.equal(commitVisitor(s, ms(2026, 12, 10, 23, 59)), "same-day");
  assert.equal(commitVisitor(s, ms(2026, 12, 11, 0, 1)), "returned", "a later local day, even minutes later");
  assert.deepEqual(JSON.parse(s.data[VISITOR_KEY]), { day: "2026-12-11" });
  assert.equal(commitVisitor(s, ms(2026, 12, 11, 8)), "same-day");

  // Invalid or malformed keys count as missing and are repaired.
  for (const raw of ["x", '{"day":5}', '{"day":"soon"}', "null", "[]"]) {
    const t = memory({ [VISITOR_KEY]: raw });
    assert.equal(commitVisitor(t, d1), "new", raw);
    assert.deepEqual(JSON.parse(t.data[VISITOR_KEY]), { day: "2026-12-10" });
  }

  // A day in the future (clock moved back) is not a return and is corrected.
  const f = memory({ [VISITOR_KEY]: JSON.stringify({ day: "2030-01-01" }) });
  assert.equal(commitVisitor(f, d1), "same-day");
  assert.deepEqual(JSON.parse(f.data[VISITOR_KEY]), { day: "2026-12-10" });
}

// ---------- snapshot fallback date

{
  const now = Date.UTC(2026, 11, 24, 3, 0); // 03:00 UTC, still Dec 23 at UTC-5
  const row = (d) => ({ capturedOn: `${d}T00:00:00.000Z`, rating: 1 });
  assert.equal(snapshotBaselineMs([row("2026-12-20"), row("2026-12-23")], now), Date.UTC(2026, 11, 23));
  assert.equal(snapshotBaselineMs([row("2026-12-23"), row("2026-12-20")], now), Date.UTC(2026, 11, 23), "order does not matter");
  assert.equal(snapshotBaselineMs([row("2026-12-24")], now), null, "today's UTC row is not a baseline");
  assert.equal(snapshotBaselineMs([row("2026-12-25")], now), null, "a future row is ignored");
  assert.equal(snapshotBaselineMs([{ capturedOn: "2026-12-23" }], now), Date.UTC(2026, 11, 23), "plain date strings work");
  assert.equal(snapshotBaselineMs([], now), null);
  assert.equal(snapshotBaselineMs(undefined, now), null);
  assert.equal(snapshotBaselineMs({}, now), null);
  assert.equal(snapshotBaselineMs([null, {}, { capturedOn: 5 }, { capturedOn: "garbage" }], now), null);
  // The date is a UTC date whichever zone the visitor is in.
  for (const tz of ["America/Los_Angeles", "Asia/Tokyo", "UTC"]) {
    process.env.TZ = tz;
    assert.equal(new Date(snapshotBaselineMs([row("2026-12-23")], now)).toISOString(), "2026-12-23T00:00:00.000Z", tz);
  }
  process.env.TZ = "America/New_York";
}

// ---------- the visitor's own record survives 21 viewed handles

{
  const s = memory();
  const t = ms(2026, 12, 1, 12);
  commitVisit(s, "me", t, "Me");
  for (let i = 0; i < 21; i++) commitVisit(s, `other${i}`, t + (i + 1) * 1000, "Me");
  const kept = records(s);
  assert.ok(kept.me, "own record is kept");
  assert.equal(Object.keys(kept).length, MAX_HANDLES);
  assert.equal(kept.other0, undefined, "the oldest other record went instead");
  assert.ok(kept.other20, "the newest record is kept");

  const plain = memory();
  commitVisit(plain, "me", t);
  for (let i = 0; i < 21; i++) commitVisit(plain, `other${i}`, t + (i + 1) * 1000);
  assert.equal(records(plain).me, undefined, "without keep the oldest record is evicted");
}

console.log("visits.test.mjs: all checks passed");
