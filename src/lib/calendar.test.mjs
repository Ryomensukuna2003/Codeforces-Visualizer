/**
 * Add-to-calendar builders. Run: `node src/lib/calendar.test.mjs`
 *
 * Imports the real module (Node strips the types).
 */
import assert from "node:assert/strict";
import { calendarStamp, googleCalendarUrl, icsText, icsFilename, foldLine, eventDetails } from "./calendar.ts";

const start = Date.UTC(2026, 11, 28, 14, 35) / 1000;
const contest = {
  id: 1139,
  name: "Codeforces Round 1139 (Div. 1, Div. 2); a\\b",
  startTimeSeconds: start,
  durationSeconds: 9000,
};

const unfold = (text) => text.replace(/\r\n /g, "");
const octets = (s) => new TextEncoder().encode(s).length;

// ---------- UTC stamp

assert.equal(calendarStamp(start), "20261228T143500Z");
assert.equal(calendarStamp(0), "19700101T000000Z");
assert.equal(calendarStamp(start + 59.9), "20261228T143559Z", "fractions are dropped");

// ---------- Google link

{
  const url = new URL(googleCalendarUrl(contest));
  assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("text"), contest.name, "comma and brackets survive");
  assert.equal(url.searchParams.get("dates"), "20261228T143500Z/20261228T170500Z", "start, and start + 9000 s");
  assert.equal(url.searchParams.get("details"), eventDetails(1139));
  assert.ok(!googleCalendarUrl(contest).includes(" "), "every value is percent-encoded");
  assert.ok(googleCalendarUrl(contest).includes("text=Codeforces%20Round%201139%20(Div.%201%2C%20Div.%202)"));
  // A name that tries to add a parameter stays inside its value.
  const tricky = new URL(googleCalendarUrl({ ...contest, name: "x&dates=1/2#y" }));
  assert.equal(tricky.searchParams.get("text"), "x&dates=1/2#y");
  assert.equal(tricky.searchParams.get("dates"), "20261228T143500Z/20261228T170500Z");

  // Missing, zero, negative or non-numeric duration falls back to two hours.
  for (const durationSeconds of [undefined, 0, -5, NaN, null]) {
    const d = new URL(googleCalendarUrl({ ...contest, durationSeconds })).searchParams.get("dates");
    assert.equal(d, "20261228T143500Z/20261228T163500Z", String(durationSeconds));
  }
}

// ---------- details text

assert.equal(
  eventDetails(1139),
  "Contest page: https://codeforces.com/contests/1139\nAfter the round, see where it went: https://cfstats.vercel.app/analysis",
);

// ---------- ICS

{
  const text = icsText(contest, start - 3600);
  assert.ok(text.endsWith("\r\n"));
  assert.ok(!/[^\r]\n/.test(text), "every line break is CRLF");
  for (const line of text.split("\r\n")) assert.ok(octets(line) <= 75, `line over 75 octets: ${line}`);

  const lines = unfold(text).split("\r\n");
  assert.equal(lines[0], "BEGIN:VCALENDAR");
  assert.deepEqual(lines.slice(1, 4), ["VERSION:2.0", "PRODID:-//cfstats//EN", "BEGIN:VEVENT"]);
  assert.ok(lines.includes("UID:cf-1139@cfstats"));
  assert.ok(lines.includes("DTSTAMP:20261228T133500Z"));
  assert.ok(lines.includes("DTSTART:20261228T143500Z"));
  assert.ok(lines.includes("DTEND:20261228T170500Z"));
  assert.ok(lines.includes("URL:https://codeforces.com/contests/1139"));
  assert.deepEqual(lines.slice(-3), ["END:VEVENT", "END:VCALENDAR", ""]);

  // Unfolding gives back the escaped text: commas, semicolons and backslashes escaped.
  assert.ok(lines.includes("SUMMARY:Codeforces Round 1139 (Div. 1\\, Div. 2)\\; a\\\\b"));
  const description = lines.find((l) => l.startsWith("DESCRIPTION:"));
  assert.equal(
    description,
    "DESCRIPTION:Contest page: https://codeforces.com/contests/1139\\nAfter the round\\, see where it went: https://cfstats.vercel.app/analysis",
    "newline and comma escaped",
  );
  assert.ok(text.includes("\r\n "), "the description is long enough to fold");

  // Unescaping the description restores the plain text.
  const plain = description
    .slice("DESCRIPTION:".length)
    .replace(/\\n/g, "\n")
    .replace(/\\([\\;,])/g, "$1");
  assert.equal(plain, eventDetails(1139));

  // Default duration.
  const noDuration = icsText({ ...contest, durationSeconds: undefined }, start);
  assert.ok(noDuration.includes("DTEND:20261228T163500Z"));

  // Newlines in a name cannot start a new property.
  const injected = icsText({ ...contest, name: "x\r\nATTENDEE:evil" }, start);
  assert.ok(!unfold(injected).split("\r\n").some((l) => l.startsWith("ATTENDEE")));
}

// ---------- folding

{
  assert.equal(foldLine("short"), "short");
  assert.equal(foldLine(""), "");
  const exact = "a".repeat(75);
  assert.equal(foldLine(exact), exact, "75 octets fit");
  const folded = foldLine("a".repeat(76));
  assert.equal(folded, `${"a".repeat(75)}\r\n a`);
  const long = "x".repeat(400);
  const parts = foldLine(long).split("\r\n");
  assert.ok(parts.every((p) => octets(p) <= 75));
  assert.equal(parts.slice(1).every((p) => p.startsWith(" ")), true);
  assert.equal(unfold(foldLine(long)), long);

  // A multi-byte character is never cut in half and counts in octets, not characters.
  const accents = "é".repeat(100) + "日本語".repeat(30) + "😀".repeat(30);
  const f = foldLine(accents);
  assert.ok(f.split("\r\n").every((p) => octets(p) <= 75));
  assert.equal(unfold(f), accents);
  assert.ok(!f.includes("�"));
  assert.equal(foldLine("é".repeat(37) + "é").split("\r\n").length, 2, "76 octets of 2-byte characters fold");
}

// ---------- file name

assert.equal(icsFilename(contest), "codeforces-round-1139-div-1-div-2-a-b.ics");
assert.equal(icsFilename({ ...contest, name: "日本語" }), "contest-1139.ics", "nothing ASCII left");
assert.equal(icsFilename({ ...contest, name: "  --  " }), "contest-1139.ics");
assert.ok(icsFilename({ ...contest, name: "a".repeat(200) }).length <= 64);

console.log("calendar.test.mjs: all checks passed");
