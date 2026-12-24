/**
 * Add-to-calendar links for the next contest: a Google Calendar URL and the
 * text of an `.ics` file (RFC 5545). No runtime imports (see progress.ts).
 */

export type CalendarContest = {
  id: number;
  name: string;
  startTimeSeconds: number;
  durationSeconds?: number;
};

const DEFAULT_DURATION = 7200;
const MAX_OCTETS = 75;

const durationOf = (c: CalendarContest) =>
  Number.isFinite(c.durationSeconds) && (c.durationSeconds as number) > 0
    ? (c.durationSeconds as number)
    : DEFAULT_DURATION;

/** `YYYYMMDDTHHMMSSZ`, UTC. */
export function calendarStamp(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function eventDetails(id: number): string {
  return `Contest page: https://codeforces.com/contests/${id}\nAfter the round, see where it went: https://cfstats.vercel.app/analysis`;
}

export function googleCalendarUrl(c: CalendarContest): string {
  const end = c.startTimeSeconds + durationOf(c);
  const params = [
    ["action", "TEMPLATE"],
    ["text", c.name],
    ["dates", `${calendarStamp(c.startTimeSeconds)}/${calendarStamp(end)}`],
    ["details", eventDetails(c.id)],
  ];
  return `https://calendar.google.com/calendar/render?${params
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&")}`;
}

function escapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Lines over 75 octets continue on the next line after CRLF and one space. The
 * cut never lands inside a multi-byte character.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let current = "";
  let octets = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = lines.length === 0 ? MAX_OCTETS : MAX_OCTETS - 1;
    if (octets + size > limit) {
      lines.push(current);
      current = "";
      octets = 0;
    }
    current += ch;
    octets += size;
  }
  lines.push(current);
  return lines.join("\r\n ");
}

export function icsText(c: CalendarContest, nowSeconds = Date.now() / 1000): string {
  const end = c.startTimeSeconds + durationOf(c);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//cfstats//EN",
    "BEGIN:VEVENT",
    `UID:cf-${c.id}@cfstats`,
    `DTSTAMP:${calendarStamp(nowSeconds)}`,
    `DTSTART:${calendarStamp(c.startTimeSeconds)}`,
    `DTEND:${calendarStamp(end)}`,
    `SUMMARY:${escapeText(c.name)}`,
    `DESCRIPTION:${escapeText(eventDetails(c.id))}`,
    `URL:https://codeforces.com/contests/${c.id}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function icsFilename(c: CalendarContest): string {
  const slug = c.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${slug || `contest-${c.id}`}.ics`;
}
