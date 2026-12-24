"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { FloatingLabelInput } from "@/components/ui/floating-label-input";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric } from "@/components/Providers/fetchAPI";
import { HANDLE_RE } from "@/lib/analytics";
import { NAV } from "@/lib/dossier";
import { cn } from "@/lib/utils";
import { Label } from "./primitives";

/**
 * The cover sheet of the dossier.
 *
 * What stood here before was a Radix dialog with `dismissable={username !== ""}`
 * — no close control — over a blank page, demanding a Codeforces handle before
 * it would say what it was for. A visitor without a handle to hand had no way
 * past it and nothing to read, and a crawler got a modal.
 *
 * This is deliberately not a marketing page. It says what the tool does, lists
 * what is inside, and asks for the one input it needs. Nothing here is new
 * vocabulary: the numerals, the rows and the rule are the same ones the sidebar
 * and every `PageHeader` already use, because this is the same document's cover
 * rather than a different kind of page.
 */
function Bold({ accent, children }: { accent?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "font-display font-bold tabular-nums",
        accent ? "text-alert" : "text-foreground"
      )}
    >
      {children}
    </span>
  );
}

const EXAMPLES = ["tourist", "Benq"];
const HANDLE_ERROR =
  "A handle has letters, digits, underscore, dot or hyphen, 24 characters at most.";

export function Landing() {
  const { setUsername } = useUsernameStore() as unknown as {
    setUsername: (username: string) => void;
  };
  const [handle, setHandle] = React.useState("");
  const [error, setError] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) inputRef.current?.focus();
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = handle.trim();
    if (!next) return;
    if (!HANDLE_RE.test(next)) {
      setError(HANDLE_ERROR);
      return;
    }
    // `setUsername` writes the handle into the URL and `DossierShell` fetches on
    // the change, so there is nothing else to kick off here.
    setUsername(next);
  };

  return (
    <div className="px-5 pb-16 pt-7">
      <Label caps className="mb-3 block font-display">
        Codeforces dossier
      </Label>

      <h1 className="max-w-[18ch] font-display text-title font-bold text-foreground max-sm:leading-[1.12] [text-wrap:balance] sm:text-display">
        Read your Codeforces record.
      </h1>

      <form onSubmit={submit} className="mt-6 max-w-[420px]">
        <FloatingLabelInput
          id="landing-handle"
          ref={inputRef}
          label="Handle"
          className="block caret-primary max-md:min-h-[44px]"
          style={{ caretShape: "block" } as React.CSSProperties}
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={handle}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "landing-handle-error" : undefined}
          onChange={(e) => {
            setHandle(e.target.value);
            setError("");
          }}
        />
        {error ? (
          <p id="landing-handle-error" role="alert" className="mt-3 text-meta text-alert">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          className="mt-5 w-full bg-primary text-primary-foreground max-md:min-h-[44px] sm:w-auto"
        >
          View dossier
        </Button>
        <p className="mt-3 text-meta text-faint">
          No account, no sign-up. Everything is read from the public Codeforces
          API in your browser.
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-x-4 text-meta text-muted-foreground">
          <span>No handle yet? Open an example:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                countMetric("landing:example");
                setUsername(example);
              }}
              className="underline underline-offset-4 max-md:min-h-[44px]"
            >
              {example}
            </button>
          ))}
        </p>
      </form>

      <p className="mt-8 max-w-[62ch] text-body text-muted-foreground">
        Type a handle. The page reads that account&apos;s public history from the
        Codeforces API and says what changed, what is weak and what to solve
        next. It shows the rating curve against the rank bands, every submission
        by verdict and tag, coverage at each difficulty, and where any
        individual round went wrong.
      </p>

      <div className="mt-8 max-w-[62ch]">
        <Label caps className="mb-3 block font-display">
          Example verdict
        </Label>
        <div className="border-l-2 border-red-500 bg-background py-5 pl-6 pr-5">
          <p className="text-lead text-foreground [text-wrap:pretty]">
            You are sliding — <Bold accent>-62</Bold> in the last 30 days. Your AC
            rate is <Bold>71%</Bold> on ≤1400 problems and <Bold accent>23%</Bold>{" "}
            above it. 7 of your last 12 failed submissions were <Bold>dp</Bold>.
          </p>
        </div>
        <p className="mt-3 text-meta text-faint">
          Every dossier opens with a verdict in this form, built from the
          account&apos;s own numbers.
        </p>
      </div>

      {/* The same seven the sidebar numbers, in the same order, for the same
          reason: it is a fixed sequence people learn positionally. */}
      <div className="mt-10 border-t border-rule">
        <Label caps className="mb-0 block pt-6 font-display">
          What is inside
        </Label>
        <ul className="mt-4">
          {NAV.map((item) => (
            <li
              key={item.href}
              className="flex items-baseline gap-4 border-b border-rule py-3"
            >
              <span className="w-6 shrink-0 font-display text-meta text-faint">
                {item.num}
              </span>
              <span className="w-[124px] shrink-0 font-display text-body font-bold text-foreground">
                {item.label}
              </span>
              <span className="min-w-0 text-meta text-muted-foreground">
                {item.eyebrow}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
