/**
 * Read-through cache for the Codeforces endpoints.
 *
 * Backed by the Cache API rather than localStorage: one `user.status` payload
 * is ~3 MB for an active handle, which would blow localStorage's ~5 MB budget
 * on its own. The Cache API is built for storing responses and has a quota in
 * the hundreds of MB.
 *
 * Everything degrades to a plain fetch — the API is missing in insecure
 * contexts and can throw when the browser is set to block site data.
 */

const CACHE_NAME = "cf-api-v2";
const OLD_CACHE_NAMES = ["cf-api-v1"];
let oldDropped = false;
/** Written on the cached copy so we can age it out ourselves. */
const STAMP = "x-cached-at";

export const TTL = {
  /** Profile, submissions, rating history — move whenever the user practises. */
  profile: 5 * 60_000,
  /** Blog feed. */
  feed: 10 * 60_000,
  /** Contest list and the upcoming-contest feed. */
  contests: 60 * 60_000,
  /** The full problemset: ~5 MB and changes only when a round is archived. */
  problemset: 24 * 60 * 60_000,
} as const;

async function openStore(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    if (!oldDropped) {
      oldDropped = true;
      for (const name of OLD_CACHE_NAMES) caches.delete(name).catch(() => {});
    }
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/** Codeforces answers 200 with `{status:"FAILED"}` — never cache those. */
function isCacheable(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const status = (payload as { status?: unknown }).status;
  return status === undefined || status === "OK";
}

export type CachedResult<T> = { data: T; cachedAt: number | null };

/**
 * Network requests in flight, by URL. Pages ask for the same answers at once
 * (the shell's load and /compare both want a user.status), and Codeforces
 * rejects bursts of more than about five calls a second.
 */
const inFlight = new Map<string, Promise<string>>();

/** At most 4 network starts per second; the rest wait their turn. */
const STARTS_PER_SECOND = 4;
const recentStarts: number[] = [];

async function startSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (recentStarts.length && now - recentStarts[0] >= 1000) recentStarts.shift();
    if (recentStarts.length < STARTS_PER_SECOND) {
      recentStarts.push(now);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 - (now - recentStarts[0]) + 5));
  }
}

function fetchText(url: string): Promise<string> {
  const pending = inFlight.get(url);
  if (pending) return pending;
  const request = (async () => {
    for (let attempt = 0; ; attempt++) {
      await startSlot();
      const res = await fetch(url);
      if (res.ok) return res.text();
      // Codeforces answers a bad handle with 400 and a `comment` naming it.
      // Carry both up so callers can tell "you mistyped" from "we are down".
      let comment = "";
      try {
        comment = String(JSON.parse(await res.text())?.comment ?? "");
      } catch {
        // Non-JSON error body — the status alone will have to do.
      }
      const limited = res.status === 503 || res.status === 429 || /call limit/i.test(comment);
      if (limited && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1100));
        continue;
      }
      throw Object.assign(new Error(`${res.status} ${res.statusText} — ${url}`), {
        status: res.status,
        comment,
      });
    }
  })().finally(() => inFlight.delete(url));
  inFlight.set(url, request);
  return request;
}

// Without lang, Codeforces picks the language per visitor, so some visitors get
// Russian rank, problem and contest names inside the English UI.
export function inEnglish(url: string): string {
  if (!url.startsWith("https://codeforces.com/api/") || /[?&]lang=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}lang=en`;
}

/**
 * GET `url`, returning a cached copy when it is younger than `ttlMs`.
 * `force` skips the read but still refreshes the stored copy.
 */
export async function cachedGet<T = any>(
  rawUrl: string,
  ttlMs: number,
  force = false
): Promise<CachedResult<T>> {
  const url = inEnglish(rawUrl);
  const store = await openStore();

  if (store && !force) {
    try {
      const hit = await store.match(url);
      if (hit) {
        const cachedAt = Number(hit.headers.get(STAMP) ?? 0);
        if (cachedAt && Date.now() - cachedAt < ttlMs) {
          return { data: (await hit.json()) as T, cachedAt };
        }
      }
    } catch {
      // Unreadable cache entry — fall through and refetch.
    }
  }

  const text = await fetchText(url);
  const data = JSON.parse(text) as T;

  if (store && isCacheable(data)) {
    try {
      const headers = new Headers({
        "content-type": "application/json",
        [STAMP]: String(Date.now()),
      });
      await store.put(url, new Response(text, { status: 200, headers }));
    } catch {
      // Over quota or storage blocked — serving uncached is fine.
    }
  }

  return { data, cachedAt: null };
}

/** Convenience wrapper for callers that do not care where the data came from. */
export async function getJson<T = any>(url: string, ttlMs: number, force = false): Promise<T> {
  return (await cachedGet<T>(url, ttlMs, force)).data;
}

/** Drop every cached response — used by the manual refresh in the masthead. */
export async function clearApiCache(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    await caches.delete(CACHE_NAME);
  } catch {
    // Nothing to do; the next fetch simply goes to the network.
  }
}
