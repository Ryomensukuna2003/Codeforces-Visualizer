"use client";

import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";
import { countMetric } from "@/components/Providers/fetchAPI";
import { HANDLE_RE } from "@/lib/analytics";
import { HANDLE_STORE_VERSION, migrateStoredHandle, sameHandle } from "@/lib/myhandle";

export { sameHandle };

type HandleDialogMode = "view" | "mine";

type UsernameState = {
  /** The handle on screen. Not persisted. */
  username: string;
  /** The visitor's own handle. Persisted. */
  myHandle: string;
  /** A handle migrated from the old format, not yet confirmed as the visitor's own. Persisted. */
  unconfirmed: string;
  /** View a handle. Writes the URL and never changes `myHandle`. */
  setUsername: (username: string) => void;
  /** Make a handle the visitor's own and view it. */
  setMyHandle: (handle: string) => void;
  handleDialogMode: HandleDialogMode;
  openHandleDialog: (mode: HandleDialogMode) => void;
  UsernamePopupisopen: boolean;
  setUsernamePopupisopen: (isOpen: boolean) => void;
};

/** `?handle=` on first load, if it is a well-formed handle. */
function handleFromUrl(): string {
  if (typeof window === "undefined") return "";
  const raw = new URLSearchParams(window.location.search).get("handle")?.trim() ?? "";
  return HANDLE_RE.test(raw) ? raw : "";
}

/**
 * Mirror the handle into `?handle=`, so the page someone is looking at has an
 * address. Nothing in this app was addressable before: the handle lived only in
 * localStorage, so a link to `/submissions` opened on whoever the recipient had
 * looked up last, and there was no way to bookmark or share a dossier at all.
 *
 * `replaceState`, not `push`: switching handles is not a navigation, and stacking
 * history entries would turn Back into an undo of the handle field.
 *
 * Deliberately `window.location` rather than `useSearchParams` — that hook forces
 * a Suspense boundary in a client page and fails the prerender at build time.
 */
function writeUrl(username: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (username) url.searchParams.set("handle", username);
  else url.searchParams.delete("handle");
  window.history.replaceState(null, "", url);
  // HANDLE_SCRIPT sets this once per load; `.handle-hidden` and `.handle-shown`
  // read it, so a handle entered later must update it too.
  if (username) document.documentElement.dataset.handle = "";
  else delete document.documentElement.dataset.handle;
}

const validHandle = (v: unknown): string => (typeof v === "string" && HANDLE_RE.test(v) ? v : "");

/** A claim counts only after a `/u/` open in this tab session. The ratio is approximate. */
function countClaim() {
  try {
    if (sessionStorage.getItem("cfstats.opened") !== "1") return;
    sessionStorage.removeItem("cfstats.opened");
    countMetric("shared:claimed");
  } catch {}
}

/**
 * `myHandle` and `unconfirmed` are persisted and synced across tabs. Only the
 * viewed handle is independent per tab. Persisting `UsernamePopupisopen` would
 * reopen the dialog on every visit.
 */
export const useUsernameStore = create<UsernameState>()(
  devtools(
    persist(
      (set, get) => ({
        username: "",
        myHandle: "",
        unconfirmed: "",
        setUsername: (username: string) => {
          set({ username });
          writeUrl(username);
        },
        setMyHandle: (handle: string) => {
          const hadHandle = get().myHandle !== "";
          set({ myHandle: handle, unconfirmed: "", username: handle });
          writeUrl(handle);
          if (!hadHandle) countClaim();
        },
        handleDialogMode: "view",
        openHandleDialog: (mode) => set({ handleDialogMode: mode, UsernamePopupisopen: true }),
        // Closed by default: `/` shows the landing page when there is no
        // handle, and opened over it this dialog would restore the wall the
        // landing page exists to remove.
        UsernamePopupisopen: false,
        setUsernamePopupisopen: (isOpen: boolean) =>
          set(isOpen ? { handleDialogMode: "view", UsernamePopupisopen: true } : { UsernamePopupisopen: false }),
      }),
      {
        name: "cfstats.handle",
        version: HANDLE_STORE_VERSION,
        partialize: (state) => ({ myHandle: state.myHandle, unconfirmed: state.unconfirmed }),
        migrate: (persisted, version) =>
          migrateStoredHandle(persisted, version, (h) => HANDLE_RE.test(h)),
        // `?handle=` wins over the stored handle: it is the more specific
        // request, and it is what makes a shared link show the sender's dossier.
        // Done here, not in `onRehydrateStorage`: this runs before the store
        // exists for any callback, and before the first render.
        merge: (persisted, current) => {
          const p = persisted as { myHandle?: unknown; unconfirmed?: unknown } | undefined;
          const myHandle = validHandle(p?.myHandle);
          const unconfirmed = validHandle(p?.unconfirmed);
          return { ...current, myHandle, unconfirmed, username: handleFromUrl() || myHandle || unconfirmed };
        },
      }
    )
  )
);

if (typeof window !== "undefined") {
  // Not `persist.rehydrate()`: `merge` would also reset the handle on screen.
  window.addEventListener("storage", (e) => {
    if (e.key !== "cfstats.handle" || !e.newValue) return;
    try {
      const state = JSON.parse(e.newValue)?.state;
      const myHandle = validHandle(state?.myHandle);
      const unconfirmed = validHandle(state?.unconfirmed);
      const now = useUsernameStore.getState();
      if (now.myHandle !== myHandle || now.unconfirmed !== unconfirmed) {
        useUsernameStore.setState({ myHandle, unconfirmed });
      }
    } catch {}
  });
}
