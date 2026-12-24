import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { TTL, cachedGet, clearApiCache, getJson, type CachedResult } from "@/lib/api-cache";

export type PartError = { status?: true; rating?: true; contests?: true };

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
/** One retry at a time; a new load cancels it, a retry never cancels a load. */
let retryInFlight = false;

const FEED_URL = "https://codeforces.com/api/recentActions?maxCount=100";

const partRequest = (key: keyof PartError, username: string, force: boolean) => {
  const handle = encodeURIComponent(username);
  return key === "rating"
    ? cachedGet(`https://codeforces.com/api/user.rating?handle=${handle}`, TTL.profile, force)
    : key === "status"
      ? cachedGet(`https://codeforces.com/api/user.status?handle=${handle}&from=1`, TTL.profile, force)
      : cachedGet("https://codeforces.com/api/contest.list?gym=false", TTL.contests, force);
};

const PART_DATA = { rating: "allRating", status: "allSubmissionsData", contests: "contestData" } as const;

/** The oldest cache stamp, or null when any part came from the network. */
const asOf = (parts: (CachedResult<unknown> | null)[]): number | null => {
  const loaded = parts.filter((p): p is CachedResult<unknown> => p !== null);
  const stamps = loaded.map((p) => p.cachedAt).filter((t): t is number => typeof t === "number");
  return loaded.length > 0 && stamps.length === loaded.length ? Math.min(...stamps) : null;
};

export const useStore = create(
  devtools((set, get: () => any) => ({
    userInfoData: null,
    /** Parts that failed while the profile loaded; the string in `userInfoData` means the profile failed. */
    partError: {} as PartError,
    /** Refetches only the parts in `partError`; a failed profile refetches everything. */
    retry: async () => {
      if (!loadedHandle || retryInFlight) return;
      const username = loadedHandle;
      const state = get();
      const failed = (Object.keys(state.partError ?? {}) as (keyof PartError)[]).filter(
        (key) => state.partError[key]
      );
      if (typeof state.userInfoData !== "object" || state.userInfoData === null || !failed.length) {
        if (!state.isLoading) void state.fetchData(username, true);
        return;
      }
      const load = latestRun;
      const current = () => load === latestRun;
      retryInFlight = true;
      // A part stays marked failed until its retry lands, so pages keep showing
      // the failure (with "Trying again…") rather than an empty state.
      set({ retrying: true });
      await Promise.all(
        failed.map(async (key) => {
          try {
            const result = await partRequest(key, username, true);
            if (!current()) return;
            // Read the failures afresh: the load that is still running may
            // have recorded another one since this retry started.
            const remaining: PartError = { ...get().partError };
            delete remaining[key];
            set({ [PART_DATA[key]]: result.data, partError: remaining });
          } catch (error) {
            console.error(`Failed to fetch ${key}:`, error);
          }
        })
      );
      // A newer load (or its failure) has already reset the flags.
      if (!current()) return;
      retryInFlight = false;
      set({ retrying: false });
      // The shared contest list says nothing about how fresh the handle's data is.
      if (!Object.keys(get().partError).length && failed.some((key) => key !== "contests")) {
        set({ fetchedAt: Date.now() });
      }
    },
    /** A retry of failed parts is running. */
    retrying: false,
    recentBlogs: null,
    /** The feed failed and there is no earlier copy to show. */
    feedError: false,
    /** The blog feed is the same for every handle, so /blogs can load it without one. */
    fetchFeed: async (force = false) => {
      try {
        const recentBlogs = await getJson(FEED_URL, TTL.feed, force);
        set({ recentBlogs, feedError: false });
      } catch {
        if (!get().recentBlogs) set({ feedError: true });
      }
    },
    allSubmissionsData: null,
    allRating: null,
    contestData: null,
    fetchedAt: null,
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
      const parts: PartError = {};
      // A retry still running belongs to the load this one replaces.
      retryInFlight = false;
      set({
        isLoading: true,
        partError: {},
        retrying: false,
        ...(switching && {
          userInfoData: null,
          allSubmissionsData: null,
          allRating: null,
          fetchedAt: null,
        }),
      });
      try {
        if (force) await clearApiCache();

        const userInfo = cachedGet(
          `https://codeforces.com/api/user.info?handles=${encodeURIComponent(username)}`,
          TTL.profile,
          force
        );
        // A failed part resolves to null and is recorded, so it cannot replace a
        // profile that already rendered.
        const part = (key: keyof PartError, request: Promise<CachedResult<any>>) =>
          request.catch((error) => {
            console.error(`Failed to fetch ${key}:`, error);
            parts[key] = true;
            if (current()) set({ partError: { ...parts } });
            return null;
          });
        const rating = part("rating", partRequest("rating", username, force));
        const submissions = part("status", partRequest("status", username, force));
        const contests = part("contests", partRequest("contests", username, force));
        // The feed and the contest list are the same for every handle, so they
        // are stored even when this run has ended or been replaced.
        void get().fetchFeed(force);

        // Each answer is stored as it lands, so a page can draw the profile and
        // rating history without waiting for the multi-megabyte submission list.
        const header = Promise.all([userInfo, rating]).then(([info, history]) => {
          if (!current()) return;
          set({
            userInfoData: info.data,
            ...(history && { allRating: history.data }),
            // First load of this handle only: a refresh keeps the old stamp until
            // every part is in, or a failed part would read "updated just now".
            ...(get().fetchedAt == null && { fetchedAt: asOf([info, history]) ?? Date.now() }),
          });
        });
        submissions.then((s) => s && current() && set({ allSubmissionsData: s.data }));
        contests.then((c) => c && set({ contestData: c.data }));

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
          // The contest list is shared and kept from before, so only the
          // handle's own parts decide whether this load is complete.
          ...(!parts.rating && !parts.status && { fetchedAt: stamp ?? Date.now() }),
          isLoading: false,
        });
        // The denominator for `fetch:invalid-handle` and `fetch:unreachable`.
        // Without it those two counters are a raw failure count with no scale:
        // twelve unreachables is either a bad afternoon or a total outage, and
        // there was no way to tell which.
        countMetric(Object.keys(parts).length ? "fetch:unreachable" : "overview:loaded");
      } catch (error) {
        if (!current()) return;
        // End this run, so a slower answer from it cannot replace the error.
        // That also ends any retry, which can no longer clear its own flags.
        latestRun++;
        retryInFlight = false;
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
          retrying: false,
          userInfoData: badHandle ? "Username is not Valid" : "Codeforces is unreachable",
        });
      }
    },
  }))
);
