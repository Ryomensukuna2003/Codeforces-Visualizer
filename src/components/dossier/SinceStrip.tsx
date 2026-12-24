"use client";

import { useMemo } from "react";
import Link from "next/link";
import { StatStrip, type Stat } from "./primitives";
import { useVisitBaseline } from "./useVisitBaseline";
import { Bar, NotePlaceholder, StatValuePlaceholder, SINCE_CAPTION } from "../skeleton-components";
import { aboveNote, firstSolves, weekCounts, windowStart, windowStats, type ProgressRating, type ProgressSubmission } from "@/lib/progress";
import { group, longDate, shortDate, signed } from "@/lib/dossier";
import { reachFloor } from "@/lib/utils";

const DAY = 86400;

const note = (text: string) => <span className="block h-[1.35em] truncate">{text}</span>;

function utcDate(seconds: number, withYear: boolean): string {
  return new Date(seconds * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear && { year: "numeric" }),
    timeZone: "UTC",
  });
}

function localDate(seconds: number, nowSec: number): string {
  const sameYear = new Date(seconds * 1000).getFullYear() === new Date(nowSec * 1000).getFullYear();
  return sameYear ? shortDate(seconds) : longDate(seconds);
}

function ageOf(baselineSec: number, nowSec: number): string {
  const day = (s: number) => {
    const d = new Date(s * 1000);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.max(0, Math.round((day(nowSec) - day(baselineSec)) / (DAY * 1000)));
  if (days === 0) return "earlier today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

export function SinceStrip({
  handle,
  rating,
  subs,
  ratings,
  nowMs,
  failed = false,
  ratingFailed = false,
  mine = true,
}: {
  handle: string;
  /** The profile's rating; 0 when unrated. Sets the "above" pivot. */
  rating: number;
  /** Null until the submission list has been read. */
  subs: ProgressSubmission[] | null;
  /** Null until the rating history has been read. */
  ratings: ProgressRating[] | null;
  nowMs: number | null;
  /** The submission list did not load; its cells show a dash instead of a placeholder. */
  failed?: boolean;
  ratingFailed?: boolean;
  /** The handle on screen is the visitor's own. */
  mine?: boolean;
}) {
  const baseline = useVisitBaseline(handle);
  const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);
  const pivot = reachFloor(rating);
  const thirty = windowStart(nowSec, 30);

  const baseSec = baseline.status === "ready" ? baseline.baselineSec : null;
  const hasBase = baseSec !== null;

  const sinceBase = useMemo(
    () => (hasBase ? windowStats(subs ?? [], ratings ?? [], baseSec, nowSec, pivot) : null),
    [hasBase, baseSec, subs, ratings, nowSec, pivot]
  );
  // Until submissions are read the activity test can only see contests, so a
  // visitor with a baseline is shown the "since" caption and it settles at S3.
  const active =
    sinceBase !== null && (subs === null || sinceBase.submissions > 0 || sinceBase.contests.length > 0);
  const since = hasBase && active;

  const fromSec = since ? baseSec : thirty;
  const stats = useMemo(
    () => windowStats(subs ?? [], ratings ?? [], fromSec, nowSec, pivot),
    [subs, ratings, fromSec, nowSec, pivot]
  );
  const week = useMemo(() => (subs ? weekCounts(firstSolves(subs), nowSec) : null), [subs, nowSec]);

  const fromSnapshot = baseline.source === "snapshot";
  const withYear = hasBase && new Date(baseSec * 1000).getUTCFullYear() !== new Date(nowSec * 1000).getUTCFullYear();
  const dateOf = (s: number) => (fromSnapshot ? utcDate(s, withYear) : localDate(s, nowSec));

  let title = "Last 30 days";
  let aside = baseline.status === "pending" ? "" : mine ? "Come back after your next contest." : "Look again after their next contest.";
  if (since) {
    title = fromSnapshot ? `Since ${dateOf(baseSec)}` : mine ? "Since your last visit" : "Since you last looked";
    aside = fromSnapshot ? "last recorded here on that day (UTC)" : `${dateOf(baseSec)}, ${ageOf(baseSec, nowSec)}`;
  } else if (hasBase) {
    aside = ratings ? `Nothing new since ${dateOf(baseSec)}.` : "";
  }

  const captionPending = !subs && !failed;
  const cells: Stat[] = [];
  if (!ratings) {
    cells.push(
      ratingFailed
        ? { label: "Rating", value: "—", note: note("did not load") }
        : { label: "Rating", value: <StatValuePlaceholder />, note: <NotePlaceholder /> }
    );
  } else if (stats.ratingDelta === null) {
    cells.push({ label: "Rating", value: "—", note: note("no rated contest") });
  } else if (stats.ratingFirstOnly) {
    cells.push({ label: "Rating", value: "—", note: note("first rated contest") });
  } else {
    cells.push({
      label: "Rating",
      value: signed(stats.ratingDelta),
      accent: stats.ratingDelta < 0,
      note: note(`${stats.ratingFrom} → ${stats.ratingTo}`),
    });
  }

  if (!subs || !week) {
    for (const label of ["New solves", "Hardest", "This week"]) {
      cells.push(
        failed
          ? { label, value: "—", note: note("did not load") }
          : { label, value: <StatValuePlaceholder />, note: <NotePlaceholder /> }
      );
    }
  } else {
    cells.push({
      label: "New solves",
      value: stats.solved > 0 ? `+${group(stats.solved)}` : "0",
      note: note(aboveNote(stats.solved, stats.rated, stats.solvedAbove, pivot)),
    });
    cells.push({
      label: "Hardest",
      value: stats.hardest?.rating !== undefined ? String(stats.hardest.rating) : "—",
      note: note(
        stats.hardest?.rating !== undefined
          ? `${stats.hardest.contestId ?? ""}${stats.hardest.index ?? ""}`
          : stats.solved > 0 && stats.rated === 0
          ? aboveNote(stats.solved, stats.rated, stats.solvedAbove, pivot)
          : "no rated solve"
      ),
    });
    cells.push({
      label: "This week",
      value: String(week.thisWeek),
      note: note(`last week ${week.lastWeek}`),
    });
  }

  return (
    <section aria-label={since ? mine ? "Changes since your last visit" : "Changes since you last looked" : "Changes in the last 30 days"}>
      <div className={SINCE_CAPTION}>
        {captionPending ? (
          <Bar className="h-3 w-32" />
        ) : (
          <span className="text-meta font-medium text-muted-foreground">{title}</span>
        )}
        <Link
          href="/progress"
          className="justify-self-end text-meta text-muted-foreground underline underline-offset-2 hover:text-foreground max-md:-my-2.5 max-md:inline-flex max-md:min-h-[44px] max-md:items-center sm:order-3"
        >
          Progress by month
        </Link>
        <span className="col-span-2 min-w-0 truncate text-meta text-faint sm:order-2 sm:col-span-1 sm:flex-1">
          {captionPending ? <Bar className="h-3 w-48" /> : aside || "\u00a0"}
        </span>
      </div>
      <StatStrip items={cells} />
    </section>
  );
}
