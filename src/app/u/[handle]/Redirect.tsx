"use client";

import * as React from "react";
import { PageHeader } from "@/components/dossier/primitives";
import { countMetric } from "@/components/Providers/fetchAPI";

export function Redirect({ handle }: { handle: string }) {
  const target = `/?handle=${encodeURIComponent(handle)}`;

  React.useEffect(() => {
    try {
      sessionStorage.setItem("cfstats.opened", "1");
    } catch {}
    countMetric("shared:opened");
    window.location.replace(target);
  }, [target]);

  return (
    <>
      <PageHeader eyebrow="Codeforces dossier" title={handle} />
      <div className="px-5 pb-16 pt-7">
        <p className="text-body text-foreground">
          Opening the dossier of {handle}.{" "}
          <a href={target} className="underline underline-offset-4">
            Open it now
          </a>
        </p>
      </div>
    </>
  );
}
