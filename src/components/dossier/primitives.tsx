"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadFailureText } from "@/lib/dossier";
import { sameHandle, useUsernameStore } from "@/components/Providers/contextProvider";
import { useStore } from "@/components/Providers/fetchAPI";

/**
 * Shared dossier chrome.
 *
 * Three rules hold the whole system together:
 *  - Type comes from the seven named steps in tailwind.config, never ad-hoc px.
 *  - Text uses three tiers: foreground / muted-foreground / faint. Rule colours
 *    are never used for text.
 *  - Rules divide sections (`border-rule`) and rows (`border-hair`). Columns are
 *    aligned, not fenced — vertical dividers are opt-in and rare.
 */

/* Labels ------------------------------------------------------------------ */

/**
 * The one label treatment. Uppercase + tracking is reserved for the two places
 * it genuinely aids scanning — the page eyebrow and table column headers — and
 * is opted into with `caps`.
 */
export function Label({
  children,
  caps,
  className,
}: {
  children: React.ReactNode;
  caps?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "text-label font-medium text-faint",
        caps && "uppercase",
        className
      )}
    >
      {children}
    </span>
  );
}

/** Stands in for a chunk that failed to download: without it, the rejected import
 *  takes the whole page down. */
export function LoadFailed() {
  return (
    <div className="flex h-full items-center justify-center px-5 text-meta text-faint">
      This part did not load. Reload the page to try again.
    </div>
  );
}

/* Page header ------------------------------------------------------------- */

export function PageHeader({
  eyebrow,
  title,
  intro,
  actions,
  children,
}: {
  eyebrow: string;
  title: string;
  /**
   * One or two sentences saying what this screen shows — rendered **only when
   * there is no handle**.
   *
   * That state is the one a crawler always renders, since the handle lives in
   * localStorage and the server has none; it is also what someone arriving from
   * a search result sees. Every route was a title and an empty table to both of
   * them — well under 350 characters of body text, which is thin content no
   * matter how good the `<title>` is.
   *
   * Gating on the handle is what keeps it from becoming clutter: prose that
   * explains the page is worth reading exactly once, and a returning user with a
   * handle set never sees it at all.
   */
  intro?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { username } = useUsernameStore() as unknown as { username: string };

  return (
    <div className="border-b border-rule px-5 pb-6 pt-7">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <Label caps className="mb-3 block font-display">
            {eyebrow}
          </Label>
          <h1 className="font-display text-title font-bold leading-[1.12] text-foreground [text-wrap:balance]">{title}</h1>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {intro && !username ? (
        <p className="handle-hidden mt-5 max-w-[68ch] text-body text-muted-foreground">{intro}</p>
      ) : null}
      {children}
    </div>
  );
}

/* Stat strip -------------------------------------------------------------- */

export type Stat = {
  label: string;
  value: React.ReactNode;
  /** Red — reserved for failure and urgency (worst drop, time wasted). */
  accent?: boolean;
  /** Small line under the figure, e.g. the change since a date. */
  note?: React.ReactNode;
};

const STAT_COLS = {
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
} as const;

export function StatStrip({
  items,
  cols,
  children,
}: {
  items: Stat[];
  /** Forces the column count from `lg` up; otherwise cells are at least 150 px wide. */
  cols?: keyof typeof STAT_COLS;
  children?: React.ReactNode;
}) {
  const odd = items.length % 2 === 1 && !children;
  return (
    <div className="overflow-hidden border-b border-rule">
      <div
        className={cn(
          "-mb-px -mr-px grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]",
          cols && STAT_COLS[cols]
        )}
      >
        {items.map((s, i) => (
          <div
            key={s.label}
            className={cn(
              "border-b border-r border-hair px-5 py-4",
              odd && i === items.length - 1 && "max-sm:col-span-2"
            )}
          >
            <Label className="mb-2.5 block">{s.label}</Label>
            <div
              className={cn(
                "font-display text-stat font-bold tabular-nums",
                s.accent ? "text-alert" : "text-foreground"
              )}
            >
              {s.value}
            </div>
            {s.note !== undefined ? (
              <div className="mt-2 text-label tabular-nums text-faint">{s.note}</div>
            ) : null}
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}

/* Section caption --------------------------------------------------------- */

/**
 * Names a panel. Deliberately not numbered: these panels sit side by side and
 * are not a sequence, so `Fig. 1 / 2 / 3` decorated rather than informed.
 */
export function FigCaption({
  children,
  aside,
  className,
}: {
  children: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hair px-5 py-2.5",
        className
      )}
    >
      <span className="text-meta font-medium text-muted-foreground">{children}</span>
      {aside ? (
        <span className="text-label leading-[1.45] text-faint max-sm:basis-full">{aside}</span>
      ) : null}
    </div>
  );
}

/* Table ------------------------------------------------------------------- */

/** Table roles only make sense inside a `Table`; outside one they fail axe. */
const InTable = React.createContext(false);
const useTableRole = (role: string) => (React.useContext(InTable) ? role : undefined);

export function Table({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="table" aria-label={label} className={className}>
      <InTable.Provider value>{children}</InTable.Provider>
    </div>
  );
}

export function Row({ className, ...props }: React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      role={useTableRole("row")}
      className={cn(rowClass, "relative max-md:min-h-[44px]", className)}
      {...props}
    />
  );
}

/**
 * The one link of a clickable row: it wraps the name text, and its overlay
 * covers the whole `Row`. Nothing between `Row` and `RowLink` may be positioned
 * (relative, transform, filter, contain, content-visibility), or the overlay
 * shrinks to that box. Other controls in the row sit in their own cell with
 * `relative z-10`.
 */
export function RowLink({
  href,
  external,
  className,
  children,
}: {
  href: string;
  external?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const cls = cn(
    "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground",
    className
  );
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
        {children}
        {/* Pinned: an absolute span after truncated text would sit past the
            row edge and widen the page. */}
        <span className="sr-only left-0 top-0">, opens Codeforces</span>
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/** Column headers stay put on 100-row pages. */
export function THead({ children }: { children: React.ReactNode }) {
  return (
    <div role={useTableRole("rowgroup")} className="sticky top-0 z-10 border-b border-rule bg-inset">
      <div role={useTableRole("row")} className="flex items-stretch">
        {children}
      </div>
    </div>
  );
}

export function TH({
  children,
  className,
  first,
}: {
  children: React.ReactNode;
  className?: string;
  first?: boolean;
}) {
  return (
    <div
      role={useTableRole("columnheader")}
      className={cn(
        "flex items-center py-2.5 text-label font-medium uppercase text-faint",
        first ? "flex-1 px-5" : "shrink-0 justify-center px-2",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Body cell matching a `<TH>` — pass the same width class.
 *
 * There is no `divided` prop: it drew a LEFT seam and every call site cancelled
 * it to draw a right one instead, so the one divided column in the system now
 * says so in its own className.
 */
export function TD({
  children,
  className,
  first,
}: {
  children: React.ReactNode;
  className?: string;
  first?: boolean;
}) {
  return (
    <div
      role={useTableRole("cell")}
      className={cn(
        "flex items-center",
        // Data cells never wrap — a two-line date in a one-line row reads as a
        // layout bug, not as information.
        first ? "min-w-0 flex-1 px-5" : "shrink-0 justify-center whitespace-nowrap px-2",
        className
      )}
    >
      {children}
    </div>
  );
}

export const rowClass =
  "flex items-stretch border-b border-hair transition-colors hover:bg-rowhover";

/* Chips ------------------------------------------------------------------- */

export function TagChip({
  children,
  flagged,
  className,
}: {
  children: React.ReactNode;
  flagged?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap border px-1.5 py-px text-label lowercase tracking-normal",
        flagged ? "border-flag-rule text-flag-fg" : "border-chip text-faint",
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * Tags on one line. Uncapped tag lists were wrapping rows to two lines with up
 * to six chips, which is most of what made the tables feel noisy.
 */
export function TagList({
  tags,
  max = 2,
  flagged,
  className,
}: {
  tags: string[];
  max?: number;
  flagged?: boolean;
  className?: string;
}) {
  if (!tags?.length) return null;
  const shown = tags.slice(0, max);
  const rest = tags.length - shown.length;
  return (
    <div className={cn("flex items-center gap-1.5 overflow-hidden", className)}>
      {shown.map((t) => (
        <TagChip key={t} flagged={flagged}>
          {t}
        </TagChip>
      ))}
      {rest > 0 ? (
        <span className="shrink-0 text-label text-faint" title={tags.join(", ")}>
          +{rest}
        </span>
      ) : null}
    </div>
  );
}

/* Tabs -------------------------------------------------------------------- */

/** Boxed segmented control — `ALL / DIV 2 / DIV 3 / EDU`, `Recent / Top voted / …`. */
export function BoxTabs<T extends string>({
  options,
  value,
  onChange,
  disabled,
  titles,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  /** Options shown but not choosable yet, e.g. a window with no baseline. */
  disabled?: readonly T[];
  titles?: Partial<Record<T, string>>;
}) {
  return (
    <div className="flex border border-field">
      {options.map((opt, i) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          aria-pressed={opt === value}
          disabled={disabled?.includes(opt)}
          title={titles?.[opt]}
          className={cn(
            "px-3 py-2 text-meta transition-colors max-md:min-h-[44px] disabled:cursor-not-allowed disabled:text-faint disabled:hover:bg-transparent",
            i > 0 && "border-l border-field",
            opt === value
              ? "bg-foreground font-medium text-background"
              : "text-muted-foreground hover:bg-rowhover hover:text-foreground"
          )}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

/* Filter-row pieces ------------------------------------------------------- */

export function FilterCell({
  label,
  children,
  className,
  stacked,
}: {
  label?: string;
  children: React.ReactNode;
  className?: string;
  /** Under `sm` the cell takes its own full-width row. */
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        // `items-stretch`, no vertical padding: the row's height comes from the
        // tab strip beside it and every control fills it, so nothing sits as a
        // small box floating inside a larger one. The first cell carries the
        // page rail; the rest keep the tighter interior gutter.
        // `field-cell` moves the focus underline onto this box, so it spans the
        // whole cell rather than just the control sitting in its padding.
        "field-cell flex items-stretch gap-2 pl-4 pr-4 text-meta text-muted-foreground",
        "border-l border-hair first:border-l-0 first:pl-5 max-md:min-h-[44px]",
        stacked &&
          "max-sm:w-full max-sm:border-l-0 max-sm:border-t max-sm:border-hair max-sm:pl-5",
        className
      )}
    >
      {label ? <span className="flex items-center text-faint">{label}</span> : null}
      {children}
    </div>
  );
}

/** `rating [800] to [3200]` — the from/to pair reused by /submissions and /problems. */
export function RatingRange({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: number;
  to: number;
  onFrom: (n: number) => void;
  onTo: (n: number) => void;
}) {
  // `self-stretch` + `border-x`: the field's top and bottom edges are the row's
  // own rules, so it reads as a cell in the strip rather than a chip inside it.
  // The side hairlines are what say "you can type here".
  const field =
    "w-[76px] self-stretch max-md:min-h-[44px] border-x border-field bg-transparent px-2 text-center font-mono text-meta tabular-nums text-foreground focus:border-x-muted-foreground";
  return (
    <>
      <span className="flex items-center text-faint">rating</span>
      <input
        type="number"
        step={100}
        value={from}
        aria-label="Minimum rating"
        onChange={(e) => onFrom(Number(e.target.value))}
        className={field}
      />
      <span className="flex items-center text-faint">to</span>
      <input
        type="number"
        step={100}
        value={to}
        aria-label="Maximum rating"
        onChange={(e) => onTo(Number(e.target.value))}
        className={field}
      />
    </>
  );
}

/* Pagination -------------------------------------------------------------- */

export function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  const btn =
    "flex flex-1 items-center justify-center gap-2 py-4 text-meta transition-colors enabled:text-muted-foreground enabled:hover:bg-rowhover enabled:hover:text-foreground disabled:text-faint/50";
  return (
    <div className="flex items-stretch border-b border-rule">
      <button
        type="button"
        onClick={() => onPage(Math.max(1, page - 1))}
        disabled={page <= 1}
        className={btn}
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Previous
      </button>
      <span className="flex items-center px-8 font-mono text-meta tabular-nums text-faint">
        {page} / {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPage(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
        className={btn}
      >
        Next <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/* Empty / loading --------------------------------------------------------- */

/**
 * The three states an empty panel can be in. They were being collapsed into one
 * line that told people to "set a handle in the sidebar" while their handle was
 * set and the fetch was still in flight.
 */
export function EmptyOrLoading({
  loading,
  hasHandle,
  filtered,
  empty,
}: {
  loading: boolean;
  hasHandle: boolean;
  /** Shown when there is data but the filters exclude all of it. */
  filtered?: React.ReactNode;
  /** Shown when the handle loaded and genuinely has nothing here. */
  empty: React.ReactNode;
}) {
  if (loading) return <Notice>Reading Codeforces…</Notice>;
  if (!hasHandle) return <NoHandle />;
  return <Notice>{filtered ?? empty}</Notice>;
}

export const actionButton =
  "border border-field px-3.5 py-2.5 text-meta text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground max-md:min-h-[44px]";

/** Shown where a failed part would have drawn; Try again refetches only the failed parts. */
export function PartFailed({ text, className }: { text: string; className?: string }) {
  const retry = useStore((s: any) => s.retry) as () => void;
  const retrying = useStore((s: any) => s.retrying) as boolean;
  return (
    <div className={className ?? "flex flex-col items-start gap-3"}>
      <p>{text}</p>
      <button
        type="button"
        onClick={retry}
        disabled={retrying}
        aria-busy={retrying || undefined}
        className={cn(actionButton, "disabled:opacity-60")}
      >
        {retrying ? "Trying again…" : "Try again"}
      </button>
    </div>
  );
}

function NoHandle() {
  const { openHandleDialog } = useUsernameStore() as unknown as {
    openHandleDialog: (mode: "view" | "mine") => void;
  };
  // handle-hidden: a returning visitor's handle is restored after hydration, so
  // without it they see "No handle is set." flash before their data.
  return (
    <div className="handle-hidden">
      <Notice
        action={
          <button type="button" onClick={() => openHandleDialog("mine")} className={actionButton}>
            Set a handle
          </button>
        }
      >
        No handle is set.
      </Notice>
    </div>
  );
}

export function DataFailed({
  error,
  handle,
  onRetry,
  onChangeHandle,
  text,
}: {
  error: string;
  handle: string;
  onRetry: () => void;
  onChangeHandle: () => void;
  /** Overrides the default message, for pages that need their own wording. */
  text?: string;
}) {
  const badHandle = error === "Username is not Valid";
  const { myHandle, unconfirmed, openHandleDialog } = useUsernameStore() as unknown as {
    myHandle: string;
    unconfirmed: string;
    openHandleDialog: (mode: "view" | "mine") => void;
  };
  // A mistyped own handle must be corrected as the own handle, or every later
  // visit reopens the broken one.
  const changeHandle =
    sameHandle(handle, myHandle || unconfirmed) ? () => openHandleDialog("mine") : onChangeHandle;
  return (
    <div role="alert" className="border-b border-hair px-5 py-10 text-left text-body text-muted-foreground">
      <p className="max-w-[62ch] break-words">
        {text ?? loadFailureText(error, handle)}
      </p>
      <button
        type="button"
        onClick={badHandle ? changeHandle : onRetry}
        className={cn(actionButton, "mt-4")}
      >
        {badHandle ? "Change handle" : "Try again"}
      </button>
    </div>
  );
}

export function Notice({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-b border-hair px-5 py-10 text-left text-body text-muted-foreground">
      <div className="max-w-[62ch]">{children}</div>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
