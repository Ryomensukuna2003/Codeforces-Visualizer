import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { TTL, cachedGet, clearApiCache, getJson, type CachedResult } from "@/lib/api-cache";

/**
 * Fire-and-forget: analytics must never be able to fail a page load, so this
 * swallows everything. `keepalive` lets it finish if the page is closing.
 */
export const postQuietly = (url: string, body: unknown) => {
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
};

/** Bump an aggregate product counter. */
export const countMetric = (name: string) => postQuietly("/api/metric", { name });

/** Bumped by every fetchData call, so a slow answer to an older call is dropped. */
let latestRun = 0;
let loadedHandle: string | null = null;

/** The oldest cache stamp, or null when any part came from the network. */
const asOf = (parts: CachedResult<unknown>[]): number | null => {
  const stamps = parts.map((p) => p.cachedAt).filter((t): t is number => typeof t === "number");
  return stamps.length === parts.length ? Math.min(...stamps) : null;
};

export const useStore = create(
  devtools((set) => ({
    userInfoData: null,
    allSubmissionsData: null,
    allRating: null,
    contestData: null,
    fetchedAt: null,
    /** True when the visible data came from cache rather than the network. */
    fromCache: false,
    isLoading: false,

    /**
     * `force` bypasses the read-through cache and refreshes every stored copy.
     * Wired to the masthead's "updated N min ago" control.
     */
    fetchData: async (username: string, force = false) => {
      const run = ++latestRun;
      const current = () => run === latestRun;
      const switching = loadedHandle !== username;
      loadedHandle = username;
      // A different handle must not show the previous one's numbers while its
      // own data arrives piece by piece.
      set({
        isLoading: true,
        ...(switching && {
          userInfoData: null,
          allSubmissionsData: null,
          allRating: null,
          fetchedAt: null,
          fromCache: false,
        }),
      });
      try {
        if (force) await clearApiCache();

        const userInfo = cachedGet(
          `https://codeforces.com/api/user.info?handles=${username}`,
          TTL.profile,
          force
        );
        const rating = cachedGet(
          `https://codeforces.com/api/user.rating?handle=${username}`,
          TTL.profile,
          force
        );
        const submissions = cachedGet(
          `https://codeforces.com/api/user.status?handle=${username}&from=1`,
          TTL.profile,
          force
        );
        const contests = cachedGet(
          "https://codeforces.com/api/contest.list?gym=false",
          TTL.contests,
          force
        );
        // The feed and the contest list are the same for every handle, so they
        // are stored even when this run has ended or been replaced.
        getJson("https://codeforces.com/api/recentActions?maxCount=100", TTL.feed, force).then(
          (recentBlogs) => set({ recentBlogs }),
          () => current() && set({ recentBlogs: null })
        );

        // Each answer is stored as it lands, so a page can draw the profile and
        // rating history without waiting for the multi-megabyte submission list.
        const header = Promise.all([userInfo, rating]).then(([info, history]) => {
          if (!current()) return;
          set({
            userInfoData: info.data,
            allRating: history.data,
            fetchedAt: asOf([info, history]) ?? Date.now(),
          });
        });
        submissions.then((s) => current() && set({ allSubmissionsData: s.data }), () => {});
        contests.then((c) => set({ contestData: c.data }), () => {});

        const [info, subs, history] = await Promise.all([
          userInfo,
          submissions,
          rating,
          contests,
          header,
        ]);
        if (!current()) return;

        const stamp = asOf([info, subs, history]);
        set({
          // Drives the dossier masthead's "updated N min ago" eyebrow.
          fetchedAt: stamp ?? Date.now(),
          fromCache: stamp !== null,
          isLoading: false,
        });
        // The denominator for `fetch:invalid-handle` and `fetch:unreachable`.
        // Without it those two counters are a raw failure count with no scale:
        // twelve unreachables is either a bad afternoon or a total outage, and
        // there was no way to tell which.
        countMetric("overview:loaded");
      } catch (error) {
        if (!current()) return;
        // End this run, so a slower answer from it cannot replace the error.
        latestRun++;
        console.error("Failed to fetch data:", error);
        // Codeforces answers a bad handle with 400 and a `comment` naming it.
        // Anything else — offline, DNS, a Codeforces outage, a 5xx — is not the
        // user's fault, and telling them their handle is wrong sends them
        // retyping a handle that was fine.
        const status = (error as any)?.status;
        const comment: string = (error as any)?.comment ?? "";
        const badHandle = status === 400 || /handle|not found/i.test(comment);
        countMetric(badHandle ? "fetch:invalid-handle" : "fetch:unreachable");
        set({
          isLoading: false,
          userInfoData: badHandle ? "Username is not Valid" : "Codeforces is unreachable",
        });
      }
    },
  }))
);
