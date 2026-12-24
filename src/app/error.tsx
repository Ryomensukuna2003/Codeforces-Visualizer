"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { countMetric } from "@/components/Providers/fetchAPI";
import { PageHeader } from "@/components/dossier/primitives";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error(error);
    countMetric("error:view");
  }, [error]);

  return (
    <>
      <PageHeader eyebrow="Error" title="This page broke" />
      <div className="px-5 py-10">
        <p className="max-w-[62ch] text-body text-muted-foreground">
          Something failed while the page was drawn.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button
            type="button"
            onClick={reset}
            className="bg-primary text-primary-foreground max-md:min-h-[44px]"
          >
            Try again
          </Button>
          <Link
            href="/"
            className="text-body text-foreground underline underline-offset-4 max-md:flex max-md:min-h-[44px] max-md:items-center"
          >
            Go to the overview
          </Link>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem("cfstats.handle");
              } catch {}
              window.location.assign("/");
            }}
            className="text-body text-foreground underline underline-offset-4 max-md:flex max-md:min-h-[44px] max-md:items-center"
          >
            Clear stored handle
          </button>
        </div>
      </div>
    </>
  );
}
