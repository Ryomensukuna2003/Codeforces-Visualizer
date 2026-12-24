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
  /** View a handle. Writes the URL and never changes `myHandle`. */
  setUsername: (username: string) => void;
  /** Make a handle the visitor's own and view it. */
  setMyHandle: (handle: string) => void;
  handleDialogMode: HandleDialogMode;
  openHandleDialog: (mode: HandleDialogMode) => void;
  Attempted: string[];
  setAttempted: (Attempted: string[]) => void;
  UsernamePopupisopen: boolean;
  setUsernamePopupisopen: (isOpen: boolean) => void;
};

/** `?handle=` on first load, if it is a well-formed handle. */
function handleFromUrl(): string {
  if (typeof window === "undefined") return "";
  const raw = new URLSearchParams(window.location.search).get("handle")?.trim() ?? "";
  return HANDLE_RE.test(raw) ? raw : "";
}

const loadedWithHandle = handleFromUrl() !== "";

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
}

/**
 * Only `myHandle` is persisted. The handle on screen lives in memory and in
 * `?handle=`, so two tabs never change each other's handle. `Attempted` is
 * derived from the submission history on every load, and persisting
 * `UsernamePopupisopen` would reopen the dialog on every visit.
 */
export const useUsernameStore = create<UsernameState>()(
  devtools(
    persist(
      (set, get) => ({
        username: "",
        myHandle: "",
        setUsername: (username: string) => {
          set({ username });
          writeUrl(username);
        },
        setMyHandle: (handle: string) => {
          const hadHandle = get().myHandle !== "";
          set({ myHandle: handle, username: handle });
          writeUrl(handle);
          if (!hadHandle && loadedWithHandle) countMetric("shared:claimed");
        },
        handleDialogMode: "view",
        openHandleDialog: (mode) => set({ handleDialogMode: mode, UsernamePopupisopen: true }),
        Attempted: [],
        setAttempted: (Attempted: string[]) => set({ Attempted }),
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
        partialize: (state) => ({ myHandle: state.myHandle }),
        migrate: (persisted, version) =>
          migrateStoredHandle(persisted, version, (h) => HANDLE_RE.test(h)),
        // `?handle=` wins over the stored handle: it is the more specific
        // request, and it is what makes a shared link show the sender's dossier.
        // Done here, not in `onRehydrateStorage`: this runs before the store
        // exists for any callback, and before the first render.
        merge: (persisted, current) => {
          const stored = (persisted as { myHandle?: unknown } | undefined)?.myHandle;
          const myHandle = typeof stored === "string" && HANDLE_RE.test(stored) ? stored : "";
          return { ...current, myHandle, username: handleFromUrl() || myHandle };
        },
      }
    )
  )
);
