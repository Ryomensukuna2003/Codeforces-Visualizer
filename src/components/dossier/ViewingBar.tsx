"use client";

import * as React from "react";
import Link from "next/link";
import { sameHandle, useUsernameStore } from "@/components/Providers/contextProvider";
import { useStore } from "@/components/Providers/fetchAPI";

const control =
  "inline-flex min-h-[44px] items-center text-foreground underline underline-offset-4";

/** Return to the visitor's own dossier. The caller's button unmounts, so focus moves to `#main`. */
export function useBackToMine() {
  const { myHandle, setUsername } = useUsernameStore();
  const { fetchData } = useStore() as unknown as { fetchData: (username: string) => void };
  return React.useCallback(() => {
    if (!myHandle) return;
    setUsername(myHandle);
    fetchData(myHandle);
    document.getElementById("main")?.focus();
  }, [myHandle, setUsername, fetchData]);
}

/**
 * Shown above a dossier that is not the visitor's own. A strip, not a box: no
 * red and no motion.
 */
export function ViewingBar() {
  const { username, myHandle, setMyHandle, openHandleDialog } = useUsernameStore();
  const backToMine = useBackToMine();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const other = !!username && !sameHandle(username, myHandle);
  if (!mounted || !other) return null;

  return (
    <div
      role="note"
      aria-label="Viewing another handle"
      className="flex min-h-[44px] flex-wrap items-center gap-x-4 border-b border-rule bg-inset px-5 text-meta text-muted-foreground"
    >
      <span>
        Viewing <span className="font-display font-bold text-foreground">{username}</span>.
      </span>
      {myHandle ? (
        <>
          <button type="button" onClick={backToMine} className={control}>
            Back to yours
          </button>
          <Link
            href={`/compare?you=${encodeURIComponent(myHandle)}&vs=${encodeURIComponent(username)}`}
            className={control}
          >
            Compare with you
          </Link>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setMyHandle(username);
              document.getElementById("main")?.focus();
            }}
            className={control}
          >
            This is my handle
          </button>
          <button type="button" onClick={() => openHandleDialog("mine")} className={control}>
            Enter my handle
          </button>
        </>
      )}
    </div>
  );
}
