/**
 * Set intersections and rank comparisons, with two branches that were live bugs
 * in the code this replaces. Run: `node src/lib/compare.test.mjs`
 *
 * Imports the real module — Node strips the types — so there is no second copy
 * of the logic here to drift out of sync with what ships.
 */
import assert from "node:assert/strict";
import {
  sharedContests,
  h2hRecord,
  gapSeries,
  solvedProblems,
  solveDiff,
  tagLedger,
  buildH2HVerdict,
  contestTimeline,
  timelineDuration,
  timelineSentence,
  sideText,
} from "./compare.ts";

const rated = (rows) => ({
  result: rows.map(([contestId, rank, newRating, t]) => ({
    contestId,
    contestName: `Round ${contestId}`,
    rank,
    newRating,
    ratingUpdateTimeSeconds: t,
  })),
});

// contest 1 you win, 2 they win, 3 a tie, 9 only you, 8 only them
const you = rated([[1, 100, 1500, 10], [2, 900, 1480, 20], [3, 50, 1520, 30], [9, 7, 1600, 40]]);
const rival = rated([[1, 400, 1700, 10], [2, 30, 1750, 20], [3, 50, 1740, 30], [8, 9, 1800, 35]]);

/* shared contests --------------------------------------------------------- */

const shared = sharedContests(you, rival);
assert.equal(shared.length, 3, "only contests both entered");
assert.deepEqual(shared.map((c) => c.contestId), [1, 2, 3], "oldest first");
assert.equal(shared[0].outcome, 1, "lower rank number wins");
assert.equal(shared[1].outcome, -1);
assert.equal(shared[2].outcome, 0, "identical rank is a draw");
assert.ok(shared.every((c) => c.margin >= 1), "margin is a ratio, never below 1");

// The ratio, not the difference. Rank distributions are roughly logarithmic, so
// a raw difference lets one blowout deep in the standings own the whole "biggest
// wins" list: 16348-vs-7135 is 9213 places against 143-vs-63's 80, a 115x
// distortion. As ratios the two are comparable — which is how a competitor reads
// them, since places near the top are far harder won.
const close = sharedContests(rated([[1, 63, 1500, 10]]), rated([[1, 143, 1700, 10]]))[0];
const blowout = sharedContests(rated([[1, 7135, 1500, 10]]), rated([[1, 16348, 1700, 10]]))[0];
const byDifference = (16348 - 7135) / (143 - 63);
const byMargin = blowout.margin / close.margin;
assert.ok(byDifference > 100, `a difference metric distorts by ${byDifference.toFixed(0)}x`);
assert.ok(byMargin < 1.1, `the ratio keeps them comparable (${byMargin.toFixed(2)}x)`);

/* the record — the tie bug ------------------------------------------------- */

const rec = h2hRecord(shared);
assert.equal(rec.met, 3);
assert.equal(rec.won, 1);
assert.equal(rec.lost, 1);
assert.equal(rec.drawn, 1);
// The helper this replaces set `leftWins: left >= right`, so a tie counted as a
// win AND landed in neither tally. A draw belongs in exactly one bucket, and
// out of the win-rate denominator.
assert.equal(rec.won + rec.lost + rec.drawn, rec.met, "every meeting lands in exactly one bucket");
assert.equal(rec.winRate, 50, "win rate is over decided meetings, not all of them");
assert.deepEqual(rec.form, [true, false], "draws are not form");

const never = h2hRecord([]);
assert.equal(never.met, 0);
assert.equal(never.winRate, 0);
assert.equal(never.biggestWin, null);

/* the gap series — the NaN-sort bug ---------------------------------------- */

// Disjoint timelines: the old ISO-string sort `(a,b) => a-b` was NaN for every
// pair, so the rival's contests were appended after all of yours instead of
// interleaved. Time must come out strictly increasing.
const gaps = gapSeries(rated([[1, 1, 1500, 100], [2, 1, 1600, 300]]),
                       rated([[7, 1, 1400, 200], [8, 1, 1900, 400]]));
const times = gaps.map((g) => g.t);
assert.deepEqual(times, [...times].sort((a, b) => a - b), "chronological");
assert.ok(times.length > 1 && times.every((t, i) => i === 0 || t > times[i - 1]), "strictly increasing");

// Carried forward, and never reported before both sides have a rating.
assert.equal(gaps[0].t, 200, "no gap until the rival has a rating too");
assert.equal(gaps[0].gap, 100, "1500 - 1400");
assert.equal(gaps.at(-1).gap, 1600 - 1900, "last known on each side");
assert.deepEqual(gapSeries(rated([]), rated([])), []);

/* solved sets -------------------------------------------------------------- */

const subs = (rows) => ({
  result: rows.map(([name, rating, verdict, tags, t]) => ({
    verdict,
    creationTimeSeconds: t,
    problem: { name, rating, tags, contestId: 1, index: "A" },
  })),
});

const mine = solvedProblems(subs([
  ["Alpha", 1500, "OK", ["dp"], 10],
  ["Alpha", 1500, "OK", ["dp"], 90],      // same problem again — newest wins
  ["Beta", 1600, "WRONG_ANSWER", ["dp"], 20],
  ["Gamma", 1700, "OK", ["greedy", "math"], 30],
]));
assert.equal(mine.size, 2, "distinct problems, accepted only");
assert.equal(mine.get("Alpha|1500").solvedAt, 90, "most recent accepted submission");

const theirs = solvedProblems(subs([
  ["Alpha", 1500, "OK", ["dp"], 50],
  ["Delta", 1600, "OK", ["graphs"], 60],
  ["Epsilon", 1800, "OK", ["graphs", "dp"], 70],
]));

const diff = solveDiff(mine, theirs);
assert.equal(diff.both, 1, "Alpha");
assert.equal(diff.onlyYours, 1, "Gamma");
assert.deepEqual(diff.onlyTheirs.map((p) => p.name), ["Epsilon", "Delta"], "their newest first");

// The `name|rating` key is shared with solvedKeys(); the same title at two
// ratings is two problems. Documented, not accidental.
const twoRatings = solvedProblems(subs([
  ["Same", 1500, "OK", [], 1],
  ["Same", 1900, "OK", [], 2],
]));
assert.equal(twoRatings.size, 2);

/* tag ledger --------------------------------------------------------------- */

const ledger = tagLedger(mine, theirs);
const byTag = Object.fromEntries(ledger.map((r) => [r.tag, r]));
assert.equal(byTag.dp.both, 1, "Alpha is dp and both solved it");
assert.equal(byTag.dp.onlyTheirs, 1, "Epsilon is dp and only they solved it");
assert.equal(byTag.greedy.onlyYours, 1, "Gamma");
assert.ok(ledger[0].onlyTheirs - ledger[0].onlyYours >= ledger.at(-1).onlyTheirs - ledger.at(-1).onlyYours,
  "biggest deficit first");
assert.deepEqual(tagLedger(new Map(), new Map()), [], "no overlap, no rows");

/* the verdict -------------------------------------------------------------- */

const text = (p) => p.map((x) => x.text).join("");
const met = text(buildH2HVerdict({
  you: "a", rival: "b", youRating: 1500, rivalRating: 1700,
  record: rec, reachCount: 801, reachFrom: 1500, reachTo: 1800,
}));
assert.ok(met.includes("met") && met.includes("3 rated contests"), met);
assert.ok(met.includes("200 behind on rating"), met);
assert.ok(met.includes("801 problems"), met);

// Never claims a record it does not have.
const unmet = text(buildH2HVerdict({
  you: "a", rival: "b", youRating: 1500, rivalRating: 320,
  record: never, reachCount: 0, reachFrom: 1500, reachTo: 1800,
}));
assert.ok(unmet.includes("never been in the same rated contest"), unmet);
assert.ok(!unmet.includes("finished ahead in"), "no phantom win record");

console.log("compare: ties bucketed once, gap series chronological, tag diff difficulty-neutral — ok");

/* in-contest timeline ------------------------------------------------------ */

const sub = (cid, index, at, verdict = "OK", type = "CONTESTANT", name = `P${index}`, rating) => ({
  problem: { contestId: cid, index, name, rating },
  author: { participantType: type },
  relativeTimeSeconds: at,
  verdict,
});
const payload = (rows) => ({ result: rows });

// 1. Practice, virtual and the "no clock" sentinel give no mark.
const junk = contestTimeline(
  payload([
    sub(1, "A", 100, "OK", "PRACTICE"),
    sub(1, "A", 100, "OK", "VIRTUAL"),
    sub(1, "A", 2147483647),
    sub(1, "A", 100000),
    sub(1, "A", 100, "TESTING"),
    sub(1, "A", -1),
    sub(1, 7, 100),
  ]),
  payload([]),
  1
);
assert.deepEqual(junk, { rows: [], youSolved: 0, rivalSolved: 0, lastAt: 0 });

// 2. Another contest gives no row.
assert.equal(contestTimeline(payload([sub(2, "A", 60)]), payload([sub(2, "A", 60)]), 1).rows.length, 0);

// 3. Wrong, then OK, then a resubmit: one failed mark, one OK mark, nothing after.
const wrongThenOk = contestTimeline(
  payload([sub(1, "B", 1680), sub(1, "B", 600, "WRONG_ANSWER"), sub(1, "B", 2400)]),
  payload([]),
  1
).rows[0];
assert.equal(wrongThenOk.you.failed, 1);
assert.equal(wrongThenOk.you.solvedAt, 1680);
assert.deepEqual(wrongThenOk.you.marks, [{ at: 600, ok: false }, { at: 1680, ok: true }]);

// 4. first: only you, same second, nobody.
const firsts = contestTimeline(
  payload([sub(1, "C", 5000), sub(1, "D", 300), sub(1, "E", 400, "WRONG_ANSWER"), sub(1, "F", 100), sub(1, "G", 900)]),
  payload([sub(1, "D", 300), sub(1, "E", 450, "WRONG_ANSWER"), sub(1, "F", 200), sub(1, "G", 800)]),
  1
);
const firstOf = Object.fromEntries(firsts.rows.map((r) => [r.index, r.first]));
assert.deepEqual(firstOf, { C: 1, D: 0, E: null, F: 1, G: -1 });
assert.equal(firsts.lastAt, 5000);

// 5. Row order is by index, numeric-aware, whatever the input order.
const order = contestTimeline(
  payload([sub(1, "C", 4), sub(1, "B", 3), sub(1, "A2", 2), sub(1, "A1", 1)]),
  payload([]),
  1
);
assert.deepEqual(order.rows.map((r) => r.index), ["A1", "A2", "B", "C"]);

// 6. A problem only the rival attempted.
const onlyRival = contestTimeline(payload([]), payload([sub(1, "D", 9480, "OK", "CONTESTANT", "Dee", 2400)]), 1).rows[0];
assert.equal(onlyRival.you.marks.length, 0);
assert.equal(sideText(onlyRival.you).text, "—");
assert.equal(sideText(onlyRival.you).label, "no attempt");
assert.equal(onlyRival.first, -1);
assert.equal(onlyRival.name, "Dee");
assert.equal(onlyRival.rating, 2400);

// 7. Contest length.
assert.equal(timelineDuration(7200, 9000), 7200);
assert.equal(timelineDuration(undefined, 9524), 10800);
assert.equal(timelineDuration(0, 0), 7200);

// sideText forms.
assert.deepEqual(sideText({ marks: [{ at: 600, ok: false }, { at: 1680, ok: true }], solvedAt: 1680, failed: 1 }), {
  text: "0:28 +1",
  label: "solved at 0:28 after 1 failed attempt",
});
assert.deepEqual(sideText({ marks: [{ at: 1140, ok: true }], solvedAt: 1140, failed: 0 }), {
  text: "0:19",
  label: "solved at 0:19",
});
assert.deepEqual(sideText({ marks: [{ at: 1, ok: false }, { at: 2, ok: false }], solvedAt: null, failed: 2 }), {
  text: "−2",
  label: "not solved, 2 failed attempts",
});
assert.equal(sideText({ marks: [{ at: 3599, ok: true }], solvedAt: 3599, failed: 0 }).text, "0:59", "floors, never rounds up");

// 8. Round 1120 (Div. 1): the times of acceptance 3 give the sentence of acceptance 2.
const tourist = payload([
  sub(2262, "A1", 360),
  sub(2262, "A2", 480),
  sub(2262, "B", 600, "WRONG_ANSWER"),
  sub(2262, "B", 1680),
  sub(2262, "C", 4920),
]);
const benq = payload([
  sub(2262, "A1", 180),
  sub(2262, "A2", 600),
  sub(2262, "B", 1140),
  sub(2262, "C", 2760),
  sub(2262, "D", 9480),
]);
const round = contestTimeline(tourist, benq, 2262);
assert.equal(
  timelineSentence(round, "tourist", "Benq"),
  "tourist solved 4, Benq solved 5. tourist was faster on A2. Benq was faster on A1, B, C. Only Benq solved D."
);
assert.deepEqual(round.rows.map((r) => sideText(r.you).text), ["0:06", "0:08", "0:28 +1", "1:22", "—"]);
assert.deepEqual(round.rows.map((r) => sideText(r.rival).text), ["0:03", "0:10", "0:19", "0:46", "2:38"]);
assert.equal(round.lastAt, 9480);

// One side with nothing, nobody solved, and the rival omitted from "first".
assert.equal(
  timelineSentence(contestTimeline(payload([]), payload([sub(5, "A", 60)]), 5), "x", "y"),
  "x solved 0, y solved 1. Only y solved A. x has no in-contest submissions on record."
);
assert.equal(
  timelineSentence(contestTimeline(payload([sub(5, "A", 60, "WRONG_ANSWER")]), payload([sub(5, "A", 70, "WRONG_ANSWER")]), 5), "x", "y"),
  "x solved 0, y solved 0."
);

// 9. Empty and non-array payloads.
const empty = { rows: [], youSolved: 0, rivalSolved: 0, lastAt: 0 };
for (const bad of [undefined, null, {}, { result: "no" }, [], 7])
  assert.deepEqual(contestTimeline(bad, bad, 1), empty);
assert.equal(timelineSentence(empty, "x", "y"), "");

console.log("compare: timeline marks, order, first solver, sentence — ok");

/* neutral verdict ---------------------------------------------------------- */

const neutralBase = {
  you: "tourist", rival: "Benq", youRating: 1500, rivalRating: 1700,
  record: rec, reachCount: 801, reachFrom: 1500, reachTo: 1800,
};
assert.equal(
  text(buildH2HVerdict({ ...neutralBase, neutral: true })),
  `tourist has met Benq in 3 rated contests and finished ahead in ${rec.won} — ${rec.winRate}%. tourist is 200 behind on rating today. Benq has solved 801 problems between 1500 and 1800 that tourist has not.`
);
assert.equal(text(buildH2HVerdict(neutralBase)), text(buildH2HVerdict({ ...neutralBase, neutral: false })), "default stays second person");
const neutralNever = text(buildH2HVerdict({ ...neutralBase, record: never, reachCount: 0, neutral: true }));
assert.ok(neutralNever.startsWith("tourist has never been in the same rated contest as Benq. On paper tourist is 200 behind on rating"), neutralNever);
assert.ok(neutralNever.endsWith("Nothing Benq has solved in tourist's 1500–1800 range is new to tourist."), neutralNever);
assert.ok(!/\b(you|your|they|them)\b/i.test(neutralNever), "no second or third person pronouns");
assert.ok(
  text(buildH2HVerdict({ ...neutralBase, youRating: 1700, neutral: true })).includes("tourist is level on rating today."),
);
console.log("compare: neutral verdict names both handles — ok");

/* review fixes: excluded verdicts, teams, ordering, summary sentence --------- */

for (const v of ["COMPILATION_ERROR", "SKIPPED", "PARTIAL", "TESTING"]) {
  const t = contestTimeline(payload([sub(1, "A", 100, v), sub(1, "A", 200, "WRONG_ANSWER")]), payload([]), 1).rows[0];
  assert.equal(t.you.failed, 1, `${v} adds no failed mark`);
  assert.equal(t.you.marks.length, 1, v);
}
assert.equal(
  contestTimeline(payload([sub(1, "A", 100, "CHALLENGED")]), payload([]), 1).rows[0].you.failed,
  1,
  "CHALLENGED stays a failure"
);
const team = { ...sub(1, "A", 100), author: { participantType: "CONTESTANT", teamId: 9 } };
assert.equal(contestTimeline(payload([team]), payload([]), 1).rows.length, 0, "team submissions give no mark");
assert.equal(contestTimeline(payload([sub(1, "A", 100000)]), payload([]), 1).rows.length, 0, "past the 24 h clock");

const sameSecond = contestTimeline(
  payload([{ ...sub(1, "A", 500), id: 20 }, { ...sub(1, "A", 500, "WRONG_ANSWER"), id: 10 }]),
  payload([]),
  1
).rows[0];
assert.equal(sameSecond.you.failed, 1, "same second: lower id first");
assert.equal(sameSecond.you.solvedAt, 500);

const allTie = contestTimeline(payload([sub(3, "A", 60), sub(3, "B", 90)]), payload([sub(3, "A", 60), sub(3, "B", 90)]), 3);
assert.equal(timelineSentence(allTie, "x", "y"), "x solved 2, y solved 2. Same time on A, B.");
const mixed = contestTimeline(payload([sub(3, "A", 60), sub(3, "B", 90)]), payload([sub(3, "A", 60), sub(3, "C", 10)]), 3);
assert.equal(
  timelineSentence(mixed, "x", "y"),
  "x solved 2, y solved 2. Same time on A. Only x solved B. Only y solved C."
);
const nalaayakk = contestTimeline(
  payload([sub(4, "A", 240), sub(4, "C", 100, "WRONG_ANSWER"), sub(4, "C", 200, "WRONG_ANSWER")]),
  payload(["A", "B", "C", "D", "E", "F1"].map((i, k) => sub(4, i, k === 0 ? 300 : 600 + k))),
  4
);
assert.equal(
  timelineSentence(nalaayakk, "nalaayakk", "Jaimin_Joshi"),
  "nalaayakk solved 1, Jaimin_Joshi solved 6. nalaayakk was faster on A. Only Jaimin_Joshi solved B, C, D, E, F1."
);

console.log("compare: excluded verdicts, teams, id order, faster/only sentence — ok");
