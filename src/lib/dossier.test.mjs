/**
 * Shared formatters and link helpers. Run: `node src/lib/dossier.test.mjs`
 */
import assert from "node:assert/strict";
import { duration, axisTick, withHandle, loadFailureText, group, shortDate, longDate } from "./dossier.ts";

// ---------- duration
assert.equal(duration(0), "0s");
assert.equal(duration(45), "45s");
assert.equal(duration(60), "1m 00s");
assert.equal(duration(113), "1m 53s");
assert.equal(duration(268), "4m 28s");
assert.equal(duration(3599), "59m 59s");
assert.equal(duration(3599.6), "1h 00m");
assert.equal(duration(3600), "1h 00m");
assert.equal(duration(5400), "1h 30m");
assert.equal(duration(10800), "3h 00m");
assert.equal(duration(-268), "−4m 28s");
assert.equal(duration(-0.2), "0s");

// ---------- axisTick
assert.equal(axisTick(0), "0");
assert.equal(axisTick(2700), "45m");
assert.equal(axisTick(5400), "1h 30m");
assert.equal(axisTick(8100), "2h 15m");
assert.equal(axisTick(10800), "3h");
assert.equal(axisTick(-5), "0");

// ---------- withHandle
assert.equal(withHandle("/progress", "nalaayakk"), "/progress?handle=nalaayakk");
assert.equal(withHandle("/", "nalaayakk"), "/?handle=nalaayakk");
assert.equal(withHandle("/progress", null), "/progress");
assert.equal(withHandle("/progress", ""), "/progress");
assert.equal(withHandle("/problems?tag=dp", "x"), "/problems?tag=dp&handle=x");
assert.equal(withHandle("/problems?handle=old&tag=dp", "x"), "/problems?handle=x&tag=dp");
assert.equal(withHandle("/compare?vs=tourist#top", "x"), "/compare?vs=tourist&handle=x#top");
assert.equal(withHandle("/a#frag", "x"), "/a?handle=x#frag");
assert.equal(withHandle("/a", "a b&c"), "/a?handle=a+b%26c");

// ---------- loadFailureText
assert.equal(
  loadFailureText("Username is not Valid", "zzzz_not_real_zz"),
  "Codeforces has no user named zzzz_not_real_zz. Check the spelling.",
);
assert.equal(
  loadFailureText("Username is not Valid"),
  "Codeforces has no user by that name. Check the spelling.",
);
assert.equal(
  loadFailureText("Codeforces is unreachable", "tourist"),
  "Codeforces did not answer. Nothing is wrong with your handle — try again in a minute.",
);
assert.ok(!/sidebar/i.test(loadFailureText("Username is not Valid")));

// ---------- group, shortDate, longDate (pinned output)
{
  const sep = group(1000)[1];
  assert.ok(sep !== "," && !/\d/.test(sep) && group(1000).length === 5);
  for (const n of [0, 7, 999, 1284, 12345, 3900000, -1500, 1234.5678]) {
    assert.equal(group(n), n.toLocaleString("en-US").replace(/,/g, sep), String(n));
  }
  assert.equal(group(1284), `1${sep}284`);
  assert.equal(group(3900000), `3${sep}900${sep}000`);
  assert.equal(group(999), "999");

  const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime() / 1000;
  assert.equal(shortDate(noon(2026, 12, 24)), "Dec 24");
  assert.equal(shortDate(noon(2026, 3, 5)), "Mar 5");
  assert.equal(longDate(noon(2026, 12, 24)), "Dec 24, 2026");
  assert.equal(longDate(noon(2025, 1, 1)), "Jan 1, 2025");
}

console.log("dossier: duration, axisTick, withHandle, loadFailureText — ok");
