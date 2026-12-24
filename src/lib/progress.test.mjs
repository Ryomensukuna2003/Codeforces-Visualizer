/**
 * Change-over-time maths behind the overview strip and /progress.
 * Run: `node src/lib/progress.test.mjs`
 *
 * Imports the real module (Node strips the types). The zone is pinned so local
 * day, week and month boundaries do not depend on the machine running this.
 */
process.env.TZ = "America/New_York";

import assert from "node:assert/strict";
import {
  firstSolves,
  deltaSince,
  windowStats,
  windowStart,
  aboveNote,
  weekCounts,
  monthly,
  yearly,
  byRating,
  streaks,
  thenAndNow,
  changeOf,
} from "./progress.ts";

/** Epoch seconds for a local wall-clock time. */
const at = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime() / 1000;

const sub = (t, name, rating, verdict = "OK", extra = {}) => ({
  creationTimeSeconds: t,
  verdict,
  problem: { name, rating, contestId: 1520, index: "D", ...extra },
});

const contest = (t, oldRating, newRating, rank = 100) => ({
  contestId: t,
  contestName: `Round ${t}`,
  rank,
  oldRating,
  newRating,
  ratingUpdateTimeSeconds: t,
});

// ---------- firstSolves

{
  const subs = [
    sub(500, "A", 800),
    sub(300, "A", 800), // duplicate AC, earlier: this one is the first
    sub(200, "A", 800, "WRONG_ANSWER"), // a failed attempt is not a solve
    sub(400, "B", undefined), // unrated problem
    sub(450, "A", 900), // same title, other rating: a separate key (matches solvedKeys)
    { creationTimeSeconds: 100, verdict: "OK" }, // no problem object
  ];
  const solves = firstSolves(subs);
  assert.equal(solves.length, 3);
  assert.deepEqual(solves.map((s) => s.at), [300, 400, 450], "oldest first");
  assert.equal(solves[0].key, "A|800");
  assert.equal(solves[1].rating, undefined);
  assert.equal(solves[1].key, "B|undefined", "same key as solvedKeys() in utils.ts");
  assert.equal(solves[0].contestId, 1520);
  assert.equal(solves[0].index, "D");
  assert.deepEqual(firstSolves([]), []);
  assert.deepEqual(firstSolves(undefined), []);
  assert.equal(firstSolves([sub(1, "Z", 0)])[0].rating, undefined, "rating 0 is no rating");
}

// ---------- deltaSince

const tl = (t) => t * 86400;
{
  const history = [contest(tl(10), 1500, 1550), contest(tl(20), 1550, 1520), contest(tl(30), 1520, 1600)];

  assert.equal(deltaSince(history, tl(31)), null, "no contest in the window");
  assert.equal(deltaSince([], 0), null, "empty history");
  assert.equal(deltaSince(undefined, 0), null);

  assert.deepEqual(deltaSince(history, tl(15)), { from: 1550, to: 1600, delta: 50, firstOnly: false });
  assert.deepEqual(deltaSince(history, tl(30)), { from: 1520, to: 1600, delta: 80, firstOnly: false });
  // Inclusive start: a contest exactly at fromSec is in, one second later is out.
  assert.equal(deltaSince(history, tl(20)).from, 1550);
  assert.equal(deltaSince(history, tl(20) + 1).from, 1520);
  // Inclusive end.
  assert.equal(deltaSince(history, tl(10), tl(20)).to, 1520);
  assert.equal(deltaSince(history, tl(10), tl(20) - 1).to, 1550);
  // Unsorted input gives the same answer.
  assert.deepEqual(deltaSince([...history].reverse(), tl(15)), deltaSince(history, tl(15)));

  // Same figure as the previous deltaLast30d: newRating of the last minus oldRating of the first.
  const old = (rows, cutoff) => {
    const w = rows.filter((r) => r.ratingUpdateTimeSeconds >= cutoff).sort((a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds);
    return w.length ? w[w.length - 1].newRating - w[0].oldRating : null;
  };
  for (const cutoff of [0, tl(10), tl(11), tl(20), tl(30), tl(31)]) {
    assert.equal(deltaSince(history, cutoff)?.delta ?? null, old(history, cutoff), `cutoff ${cutoff}`);
  }
}

{
  // First rated contest: oldRating 0 is not a starting rating.
  const history = [contest(tl(100), 0, 364), contest(tl(110), 364, 594)];
  assert.deepEqual(deltaSince(history, tl(95)), { from: 364, to: 594, delta: 230, firstOnly: false });
  assert.deepEqual(deltaSince(history, tl(100)), { from: 364, to: 594, delta: 230, firstOnly: false });
  assert.deepEqual(deltaSince(history, tl(99), tl(105)), { from: 364, to: 364, delta: 0, firstOnly: true });
  // Later window: the first contest is not in it, so the normal rule applies.
  assert.deepEqual(deltaSince(history, tl(105)), { from: 364, to: 594, delta: 230, firstOnly: false });
  // A first contest with a real starting rating uses the normal rule.
  const old1500 = [contest(tl(100), 1500, 1560)];
  assert.deepEqual(deltaSince(old1500, 0), { from: 1500, to: 1560, delta: 60, firstOnly: false });
}

// ---------- windowStats

{
  const now = at(2026, 12, 24, 12);
  const from = at(2026, 12, 14, 12);
  const subs = [
    sub(from, "Edge", 1300), // exactly at fromSec: included
    sub(from - 1, "Before", 2000), // one second earlier: out
    sub(now, "Edge2", 1000), // exactly at nowSec: included
    sub(now + 1, "Future", 3000), // clock skew: out
    sub(at(2026, 12, 20, 9), "Hard", 1700),
    sub(at(2026, 12, 20, 10), "Hard", 1700), // duplicate AC, counted once
    sub(at(2026, 12, 20, 11), "Hard", 1700, "WRONG_ANSWER"),
    sub(at(2026, 12, 21, 9), "Same", 1700), // ties the hardest, but later
    sub(at(2026, 12, 21, 10), "NoRating", undefined),
    sub(at(2025, 1, 1), "Old", 800), // solved long ago
    sub(at(2026, 12, 21, 11), "Old", 800), // re-solved later: not a new solve
  ];
  const ratings = [contest(at(2026, 12, 18), 1500, 1550, 40), contest(at(2026, 12, 22), 1550, 1530, 7)];
  const w = windowStats(subs, ratings, from, now, 1200);
  assert.equal(w.solved, 5, "Edge, Edge2, Hard, Same, NoRating");
  assert.equal(w.solvedAbove, 3, "1300, 1700, 1700 are above 1200");
  assert.equal(w.hardest.key, "Same|1700", "ties go to the most recent");
  assert.equal(w.submissions, 8);
  assert.equal(w.ac, 7);
  assert.equal(w.acRate, 88);
  assert.equal(w.contests.length, 2);
  assert.deepEqual([w.ratingFrom, w.ratingTo, w.ratingDelta, w.ratingFirstOnly], [1500, 1530, 30, false]);
  assert.equal(w.bestRank, 7);
  assert.equal(w.activeDays, 4, "Dec 14, 20, 21 and 24");
  assert.equal(w.windowDays, 11, "Dec 14 to Dec 24, both included");

  // The whole history equals the overview "Solved" stat: one per name|rating.
  const all = windowStats(subs, ratings, 0, now + 10, 1200);
  assert.equal(all.solved, new Set(subs.filter((s) => s.verdict === "OK").map((s) => `${s.problem.name}|${s.problem.rating}`)).size);
}

{
  // Empty history, no contest in the window, rank 0 ignored, unrated pivot.
  const now = at(2026, 12, 24);
  const w = windowStats([], [], 0, now, 800);
  assert.equal(w.solved, 0);
  assert.equal(w.hardest, null);
  assert.equal(w.acRate, null, "no submissions gives null, not 0 %");
  assert.equal(w.bestRank, null);
  assert.equal(w.ratingDelta, null);
  assert.equal(w.ratingFrom, null);
  assert.equal(w.activeDays, 0);
  assert.ok(w.windowDays >= 1);
  assert.equal(windowStats([], [], now, now, 800).windowDays, 1, "minimum 1");
  assert.equal(windowStats([], [], now + 99999, now, 800).windowDays, 1, "inverted window");

  const noRank = windowStats([], [contest(now - 10, 1000, 1010, 0)], now - 100, now, 1000);
  assert.equal(noRank.bestRank, null, "rank 0 is not a rank");
  assert.equal(noRank.contests.length, 1);

  // Only unrated solves: no hardest.
  const un = windowStats([sub(now - 5, "U", undefined)], [], now - 100, now, 800);
  assert.equal(un.solved, 1);
  assert.equal(un.hardest, null);
  assert.equal(un.solvedAbove, 0);

  // First rated contest alone in the window.
  const first = windowStats([], [contest(now - 50, 0, 364)], now - 100, now, 800);
  assert.deepEqual([first.ratingFrom, first.ratingTo, first.ratingDelta, first.ratingFirstOnly], [364, 364, 0, true]);
}

// ---------- local days and daylight-saving time (zone: America/New_York)

{
  // 23:30 local on Dec 31 is Jan 1 in UTC. It belongs to Dec 31 here.
  const lateNight = sub(at(2026, 12, 31, 23, 30), "Late", 1000);
  const next = sub(at(2027, 1, 1, 0, 30), "Next", 1000);
  const w = windowStats([lateNight, next], [], at(2026, 12, 31, 0), at(2027, 1, 1, 12), 800);
  assert.equal(w.activeDays, 2);
  assert.equal(w.windowDays, 2);

  // Spring forward (2026-03-08, 23 hours) and fall back (2026-11-01, 25 hours).
  assert.equal(windowStats([], [], at(2026, 3, 7, 12), at(2026, 3, 9, 12), 800).windowDays, 3);
  assert.equal(windowStats([], [], at(2026, 10, 31, 12), at(2026, 11, 2, 12), 800).windowDays, 3);
  // Two submissions 20 hours apart on the 25-hour day are still one day.
  const a = sub(at(2026, 11, 1, 0, 30), "A", 900);
  const b = sub(at(2026, 11, 1, 23, 30), "B", 900);
  assert.equal(windowStats([a, b], [], at(2026, 11, 1, 0), at(2026, 11, 2, 0), 800).activeDays, 1);
}

// ---------- weekCounts

{
  // Wed 2026-12-23 is in the week that began Mon 12-21; the week before began Mon 12-14.
  const now = at(2026, 12, 23, 15);
  const solves = [
    { key: "a", at: at(2026, 12, 21, 0, 0) }, // Monday 00:00 sharp: this week
    { key: "b", at: at(2026, 12, 20, 23, 59) }, // Sunday night: last week
    { key: "c", at: at(2026, 12, 14, 0, 0) }, // the Monday before: last week
    { key: "d", at: at(2026, 12, 13, 23, 59) }, // two weeks back
    { key: "e", at: at(2026, 12, 22, 9) },
  ];
  assert.deepEqual(weekCounts(solves, now), { thisWeek: 2, lastWeek: 2 });
  // Monday 08:00: the Monday 00:00 solve counts, the Tuesday one is in the future.
  assert.deepEqual(weekCounts(solves, at(2026, 12, 21, 8)), { thisWeek: 1, lastWeek: 2 });
  // Sunday still belongs to the week that began the Monday before.
  assert.equal(weekCounts(solves, at(2026, 12, 27, 12)).thisWeek, 2);
  assert.deepEqual(weekCounts([], now), { thisWeek: 0, lastWeek: 0 });

  // A week containing the fall-back change: Mon 2026-10-26 to Mon 2026-11-02.
  const dst = [
    { key: "x", at: at(2026, 10, 26, 0, 0) },
    { key: "y", at: at(2026, 11, 1, 23, 59) },
    { key: "z", at: at(2026, 10, 25, 23, 59) },
  ];
  assert.deepEqual(weekCounts(dst, at(2026, 11, 2, 1, 0)), { thisWeek: 0, lastWeek: 2 });
  assert.deepEqual(weekCounts(dst, at(2026, 11, 1, 23, 59)), { thisWeek: 2, lastWeek: 1 });
}

// ---------- monthly and yearly

{
  const now = at(2026, 12, 24);
  const subs = [
    sub(at(2026, 12, 3), "P1", 1500),
    sub(at(2026, 12, 4), "P2", 900),
    sub(at(2026, 12, 4, 13), "P2", 900, "WRONG_ANSWER"),
    sub(at(2026, 12, 5), "P3", undefined),
    sub(at(2026, 10, 31, 23, 30), "Oct", 1200), // local Oct 31, UTC Nov 1
    sub(at(2025, 12, 31, 20), "Edge", 1000), // 12 months back: outside Jan-Dec
    sub(at(2025, 12, 10), "Old", 1000), // Dec 2025 is 12 months before Dec 2026: outside
    sub(at(2025, 1, 5), "Older", 2000),
  ];
  const solves = firstSolves(subs);
  const months = monthly(solves, subs, 1200, now);
  assert.equal(months.length, 12);
  assert.equal(months[11].key, "2026-12", "current month is last");
  assert.equal(months[0].key, "2026-01", "oldest first, 12 calendar months");
  assert.equal(months[11].solved, 3);
  assert.equal(months[11].above, 1);
  assert.equal(months[11].atOrBelow, 1);
  assert.equal(months[11].unrated, 1);
  assert.equal(months[11].hardest, 1500);
  assert.equal(months[11].submissions, 4);
  assert.equal(months[11].ac, 3);
  assert.equal(months[11].acRate, 75);
  assert.equal(months[9].key, "2026-10");
  assert.equal(months[9].solved, 1, "23:30 on Oct 31 local stays in October");
  assert.equal(months[10].solved, 0, "a month with no solves is kept with zeros");
  assert.equal(months[10].hardest, null);
  assert.equal(months[10].acRate, null);
  assert.equal(monthly(solves, subs, 1200, now, 3).length, 3);
  assert.equal(monthly([], [], 800, now).reduce((n, m) => n + m.solved, 0), 0);

  // Year-boundary window: the last 12 months from Jan 2027 include Feb 2026 on.
  const jan = monthly(solves, subs, 1200, at(2027, 1, 15));
  assert.equal(jan[0].key, "2026-02");
  assert.equal(jan[11].key, "2027-01");

  const years = yearly(solves, subs, 1200, now);
  assert.deepEqual(years.map((y) => y.key), ["2025", "2026"]);
  assert.equal(years.reduce((n, y) => n + y.solved, 0), solves.length, "years sum to the overview Solved stat");
  assert.equal(years[0].solved, 3);
  assert.equal(years[0].hardest, 2000);

  const none = yearly([], [], 800, now);
  assert.deepEqual(none.map((y) => y.key), ["2026"]);
  assert.equal(none[0].solved, 0);

  // A submission stamped after "now" (device clock behind) still gets its year.
  const skew = [sub(at(2027, 6, 1), "Future", 900)];
  const yy = yearly(firstSolves(skew), skew, 800, now);
  assert.equal(yy.reduce((n, y) => n + y.solved, 0), 1);
}

// ---------- byRating

{
  const subs = [sub(1, "A", 800), sub(2, "B", 800), sub(3, "C", 1200), sub(4, "D", undefined), sub(5, "E", 1650), sub(6, "F", 3500), sub(7, "G", 3800)];
  const r = byRating(firstSolves(subs), 1200);
  assert.deepEqual(r.rows[0], { rating: 800, count: 2 });
  assert.equal(r.rows[r.rows.length - 1].rating, null);
  assert.equal(r.rows[r.rows.length - 1].count, 1);
  assert.equal(r.rows[r.rows.length - 2].rating, 3500, "capped at 3500");
  assert.equal(r.rows.find((x) => x.rating === 3500).count, 2, "3800 folds into the cap");
  assert.equal(r.rows.find((x) => x.rating === 1600).count, 1, "1650 sits in the 1600 row");
  assert.equal(r.rated, 6);
  assert.equal(r.unrated, 1);
  assert.equal(r.max, 2);
  assert.equal(r.rows.reduce((n, x) => n + x.count, 0), 7, "rows sum to the Solved stat");

  const empty = byRating([], 800);
  assert.equal(empty.rows[0].rating, 800);
  assert.equal(empty.rows[empty.rows.length - 2].rating, 1200, "reaches pivot + 400");
  assert.equal(empty.max, 0);
  assert.equal(empty.rated, 0);

  const high = byRating([], 3400);
  assert.equal(high.rows[high.rows.length - 2].rating, 3500, "pivot + 400 is capped");
}

// ---------- streaks

{
  const now = at(2026, 12, 24, 10);
  const day = (m, d, h = 12, v = "OK") => sub(at(2026, m, d, h), `p${m}-${d}-${h}`, 900, v);

  const none = streaks([], now);
  assert.deepEqual(none, {
    current: 0,
    currentEndsToday: false,
    longest: 0,
    longestEndSec: null,
    longestRunning: false,
    lastSolveDay: null,
    currentStartDay: null,
    days30: 0,
  });

  // Run ending today.
  const today = streaks([day(12, 22), day(12, 23), day(12, 24, 9)], now);
  assert.equal(today.current, 3);
  assert.equal(today.currentEndsToday, true);
  assert.equal(today.longest, 3);
  assert.equal(today.longestRunning, true);

  // Nothing yet today: the run that ended yesterday still counts.
  const yday = streaks([day(12, 22), day(12, 23)], now);
  assert.equal(yday.current, 2);
  assert.equal(yday.currentEndsToday, false);
  assert.equal(yday.longestRunning, true);

  // A gap of a full day breaks it.
  const broken = streaks([day(12, 21), day(12, 22)], now);
  assert.equal(broken.current, 0);
  assert.equal(broken.currentEndsToday, false);
  assert.equal(broken.longest, 2);
  assert.equal(broken.longestRunning, false);
  assert.equal(broken.longestEndSec, at(2026, 12, 22));

  // Failed submissions do not make a day. Many AC in one day make one day.
  const fails = streaks([day(12, 24, 9, "WRONG_ANSWER"), day(12, 23, 8), day(12, 23, 9), day(12, 23, 10)], now);
  assert.equal(fails.current, 1);
  assert.equal(fails.currentEndsToday, false);

  // The longest run is not the current one; ties go to the most recent.
  const long = streaks(
    [day(10, 1), day(10, 2), day(10, 3), day(11, 1), day(11, 2), day(11, 3), day(12, 24)],
    now,
  );
  assert.equal(long.longest, 3);
  assert.equal(long.longestEndSec, at(2026, 11, 3));
  assert.equal(long.longestRunning, false);
  assert.equal(long.current, 1);
  assert.equal(new Date(long.longestEndSec * 1000).getDate(), 3);

  // Across the daylight-saving change on 2026-11-01 and across a year end.
  const dst = streaks([day(10, 31), day(11, 1), day(11, 2), day(11, 3)], at(2026, 11, 3, 20));
  assert.equal(dst.current, 4);
  const ny = streaks(
    [sub(at(2026, 12, 30, 23, 59), "a", 900), sub(at(2026, 12, 31, 0, 1), "b", 900), sub(at(2027, 1, 1, 0, 1), "c", 900)],
    at(2027, 1, 1, 9),
  );
  assert.equal(ny.current, 3);

  // Accepted days in the 30 local days ending today.
  const d30 = streaks([day(11, 25), day(11, 26), day(11, 24), day(12, 24)], now);
  assert.equal(d30.days30, 3, "Nov 25 is day 30 counting today; Nov 24 is outside");
}

// ---------- thenAndNow, changeOf

{
  const rows = [
    { capturedOn: "2026-12-01T00:00:00.000Z", rating: 1200, speed: null },
    { capturedOn: "2026-12-01T00:00:00.000Z", rating: 1210, speed: 5 },
    { capturedOn: "2026-12-20T00:00:00.000Z", rating: 1300, speed: 7 },
  ];
  const t = thenAndNow(rows);
  assert.equal(t.n, 3);
  assert.equal(t.dates, 2);
  assert.equal(t.first.rating, 1200);
  assert.equal(t.last.rating, 1300);
  assert.deepEqual(thenAndNow([]), { n: 0, dates: 0, first: null, last: null });
  assert.equal(thenAndNow([rows[0]]).dates, 1);
  assert.equal(changeOf(1200, 1300), 100);
  assert.equal(changeOf(null, 1300), null);
  assert.equal(changeOf(1200, undefined), null);
  assert.equal(changeOf(0, 0), 0);
}

// ---------- G10: unrated fresh solves

{
  const now = at(2026, 12, 24, 12);
  const from = windowStart(now, 30);
  const fresh = [sub(at(2026, 12, 20), "F1", undefined), sub(at(2026, 12, 21), "F2", undefined)];
  const w0 = windowStats(fresh, [], from, now, 1200);
  assert.equal(w0.solved, 2);
  assert.equal(w0.rated, 0);
  assert.equal(w0.hardest, null);
  assert.equal(aboveNote(w0.solved, w0.rated, w0.solvedAbove, 1200), "ratings not published yet", "rule 1");

  const mixed = [...fresh, sub(at(2026, 12, 22), "R1", 1500), sub(at(2026, 12, 23), "R2", 1000)];
  const w1 = windowStats(mixed, [], from, now, 1200);
  assert.equal(w1.rated, 2);
  assert.equal(aboveNote(w1.solved, w1.rated, w1.solvedAbove, 1200), "1 above 1200 · 2 not rated yet", "rule 2");

  const all = windowStats(mixed.slice(2), [], from, now, 1200);
  assert.equal(aboveNote(all.solved, all.rated, all.solvedAbove, 1200), "1 above 1200", "rule 3");
  assert.equal(aboveNote(0, 0, 0, 1200), "nothing new");

  const subsM = [...fresh, sub(at(2026, 12, 22), "R1", 1500)];
  const solves = firstSolves(subsM);
  const dec = monthly(solves, subsM, 1200, now)[11];
  assert.equal(dec.solved, 3);
  assert.equal(dec.rated, 1);
  const onlyFresh = monthly(firstSolves(fresh), fresh, 1200, now)[11];
  assert.equal(onlyFresh.rated, 0, "rule 4: the page prints a dash when solved > 0 and rated is 0");
  assert.equal(yearly(solves, subsM, 1200, now)[0].rated, 1);
}

// ---------- G11: a window of N days is N local calendar days ending today

{
  const now = at(2026, 12, 24, 12);
  assert.equal(windowStart(now, 30), at(2026, 11, 25, 0));
  assert.equal(windowStats([], [], windowStart(now, 30), now, 800).windowDays, 30);
  assert.equal(windowStats([], [], windowStart(now, 90), now, 800).windowDays, 90);
  assert.equal(windowStats([], [], windowStart(now, 365), now, 800).windowDays, 365);
  assert.equal(windowStats([], [], windowStart(now, 1), now, 800).windowDays, 1);
  assert.equal(streaks([], now).days30 >= 0, true);
  // Across the November daylight-saving change the window is still 30 days.
  const dst = at(2026, 11, 10, 12);
  assert.equal(windowStats([], [], windowStart(dst, 30), dst, 800).windowDays, 30);
  // A solve at 00:00 on the first day is inside; one second earlier is not.
  const inside = windowStats([sub(at(2026, 11, 25, 0), "A", 900)], [], windowStart(now, 30), now, 800);
  assert.equal(inside.solved, 1);
  const outside = windowStats([sub(at(2026, 11, 25, 0) - 1, "B", 900)], [], windowStart(now, 30), now, 800);
  assert.equal(outside.solved, 0);
}

// ---------- G34: lastSolveDay and currentStartDay

{
  const now = at(2026, 12, 24, 12);
  const noon = (y, m, d) => at(y, m, d, 12);
  const never = streaks([], now);
  assert.equal(never.lastSolveDay, null);
  assert.equal(never.currentStartDay, null);

  const idle = streaks([sub(at(2026, 12, 10, 9), "A", 900), sub(at(2026, 12, 10, 23), "B", 900)], now);
  assert.equal(idle.current, 0);
  assert.equal(idle.lastSolveDay, noon(2026, 12, 10));
  assert.equal(idle.currentStartDay, null);

  const running = streaks(
    [sub(at(2026, 12, 21, 9), "A", 900), sub(at(2026, 12, 22, 9), "B", 900), sub(at(2026, 12, 23, 9), "C", 900), sub(at(2026, 12, 1, 9), "D", 900)],
    now,
  );
  assert.equal(running.current, 3, "ends yesterday, still alive");
  assert.equal(running.currentStartDay, noon(2026, 12, 21));
  assert.equal(running.lastSolveDay, noon(2026, 12, 23));

  const today = streaks([sub(at(2026, 12, 24, 1), "A", 900)], now);
  assert.equal(today.currentStartDay, noon(2026, 12, 24));
  assert.equal(today.lastSolveDay, noon(2026, 12, 24));

  const skew = streaks([sub(at(2026, 12, 26, 9), "A", 900), sub(at(2026, 12, 5, 9), "B", 900)], now);
  assert.equal(skew.lastSolveDay, noon(2026, 12, 5), "a future-stamped solve is ignored");

  const wrong = streaks([sub(at(2026, 12, 20, 9), "A", 900, "WRONG_ANSWER")], now);
  assert.equal(wrong.lastSolveDay, null);
}

console.log("progress.test.mjs: all checks passed");

