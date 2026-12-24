"use client";

import * as React from "react";

export function Redirect({ handle }: { handle: string }) {
  const target = `/?handle=${encodeURIComponent(handle)}`;

  React.useEffect(() => {
    window.location.replace(target);
  }, [target]);

  return (
    <div className="px-5 pb-16 pt-7">
      <p className="text-body text-foreground">
        Opening {handle}&apos;s dossier.{" "}
        <a href={target} className="underline underline-offset-4">
          Open it now
        </a>
      </p>
    </div>
  );
}
