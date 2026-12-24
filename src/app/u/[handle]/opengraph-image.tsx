import { ImageResponse } from "next/og";
import { HANDLE_RE } from "@/lib/analytics";

export const alt = "Codeforces rating card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const RANKS = new Set([
  "newbie",
  "pupil",
  "specialist",
  "expert",
  "candidate master",
  "master",
  "international master",
  "grandmaster",
  "international grandmaster",
  "legendary grandmaster",
]);

const CACHED = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
const UNCACHED = "no-store";
const FALLBACK_LINE = "Rating graph, submission history and problem ladder.";

type Facts = { handle: string; line: string };
type Answer = { facts: Facts | null; stable: boolean };

const rating = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 5000 ? v : null;

async function lookup(handle: string): Promise<Answer> {
  try {
    const res = await fetch(
      `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}&lang=en`,
      { cache: "no-store", signal: AbortSignal.timeout(4000) }
    );
    if (res.status === 400) return { facts: null, stable: true };
    if (!res.ok) return { facts: null, stable: false };
    const body = await res.json();
    const user = body?.status === "OK" ? body.result?.[0] : null;
    if (typeof user?.handle !== "string" || !HANDLE_RE.test(user.handle)) {
      return { facts: null, stable: false };
    }
    const now = rating(user.rating);
    const peak = rating(user.maxRating);
    const rank =
      typeof user.rank === "string" && RANKS.has(user.rank) ? user.rank : null;
    const line =
      now === null
        ? "unrated"
        : [rank, String(now), peak !== null ? `peak ${peak}` : null]
            .filter((p): p is string => p !== null)
            .join(", ");
    return { facts: { handle: user.handle, line }, stable: true };
  } catch {
    return { facts: null, stable: false };
  }
}

async function monoFont(): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700",
      { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(3000) }
    ).then((r) => r.text());
    const url = /src: url\((https:[^)]+)\)/.exec(css)?.[1];
    if (!url) return null;
    return await fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) =>
      r.arrayBuffer()
    );
  } catch {
    return null;
  }
}

function Card({ handle, line }: Facts) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#000000",
        color: "#fafafa",
        fontFamily: "JetBrains Mono, monospace",
        padding: "72px 80px",
        borderLeft: "16px solid #ef4444",
      }}
    >
      <div style={{ display: "flex", fontSize: 26, color: "#8a8a8a", letterSpacing: 4 }}>
        CODEFORCES DOSSIER
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: handle.length > 14 ? 64 : 82,
            fontWeight: 700,
            lineHeight: 1.05,
          }}
        >
          {handle}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 32,
            color: "#a3a3a3",
            marginTop: 24,
            maxWidth: 1000,
            lineHeight: 1.4,
          }}
        >
          {line}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 24,
          color: "#8a8a8a",
        }}
      >
        <div style={{ display: "flex" }}>cfstats.vercel.app</div>
        <div style={{ display: "flex" }}>
          from Codeforces, {new Date().toISOString().slice(0, 10)} UTC
        </div>
      </div>
    </div>
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  let handle = "cfstats";
  let facts: Facts | null = null;
  let stable = false;
  let font: ArrayBuffer | null = null;

  try {
    const typed = (await params).handle;
    if (HANDLE_RE.test(typed)) {
      handle = typed;
      const [answer, f] = await Promise.all([lookup(typed), monoFont()]);
      facts = answer.facts;
      stable = answer.stable;
      font = f;
    }
  } catch {
    stable = false;
  }

  const card = facts ?? { handle, line: FALLBACK_LINE };
  const headers = { "Cache-Control": stable ? CACHED : UNCACHED };
  const fonts = font
    ? [{ name: "JetBrains Mono", data: font, style: "normal" as const, weight: 700 as const }]
    : undefined;

  try {
    // ImageResponse renders lazily inside its body stream, so only reading the
    // body here lets a render failure reach the fallback below.
    const image = new ImageResponse(<Card {...card} />, { ...size, fonts, headers });
    return new Response(await image.arrayBuffer(), { headers: image.headers });
  } catch {
    return new ImageResponse(<Card handle={handle} line={FALLBACK_LINE} />, {
      ...size,
      headers: { "Cache-Control": UNCACHED },
    });
  }
}
