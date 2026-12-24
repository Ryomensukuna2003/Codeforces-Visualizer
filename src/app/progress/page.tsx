"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric, useStore } from "@/components/Providers/fetchAPI";
import { useVisitBaseline } from "@/components/dossier/useVisitBaseline";
import {
  BoxTabs,
  EmptyOrLoading,
  FigCaption,
  Notice,
  PageHeader,
  StatStrip,
  type Stat,
} from "@/components/dossier/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { eyebrowFor, group, longDate, shortDate, signed } from "@/lib/dossier";
import {
  byRating,
  changeOf,
  firstSolves,
  monthly,
  streaks,
  thenAndNow,
  weekCounts,
  windowStats,
  yearly,
  type HistoryRow,
  type Period,
  type ProgressRating,
  type ProgressSubmission,
} from "@/lib/progress";
import { cn, reachFloor } from "@/lib/utils";

const DAY_SEC = 86_400;
const WINDOW_DAYS = { "30 days": 30, "90 days": 90, "1 year": 365 } as const;
type FixedWindow = keyof typeof WINDOW_DAYS;

const GRANULARITY = ["12 months", "By year"] as const;
type Granularity = (typeof GRANULARITY)[number];

const MONTH_CAP_SM = 12;
const YEAR_CAP = 17;

const utcDate = (sec: number) =>
  new Date(sec * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const monthName = (p: Period) =>
  new Date(p.year, p.month ?? 0, 1).toLocaleDateString("en-US", { month: "short" });

const periodLabel = (p: Period) => (p.month === null ? String(p.year) : `${monthName(p)} ${p.year}`);

const STRIP_LABELS = ["Rating", "Solved", "Hardest", "Submissions", "Contests", "Active days"];
const RHYTHM_LABELS = ["This week", "Current streak", "Longest streak", "Accepted days"];

function skeletonItems(labels: string[]): Stat[] {
  return labels.map((label) => ({
    label,
    value: <Skeleton className="h-6 w-16" />,
    note: <Skeleton className="h-[11px] w-24" />,
  }));
}

const RECORD_ROWS: { label: string; key: string; percent?: boolean }[] = [
  { label: "Rating", key: "rating" },
  { label: "Solved", key: "solved" },
  { label: "AC rate", key: "acRate", percent: true },
  { label: "Average solved rating", key: "avgSolvedRating" },
  { label: "Accuracy", key: "accuracy" },
  { label: "Range", key: "range" },
  { label: "Power", key: "power" },
  { label: "Speed", key: "speed" },
  { label: "Durability", key: "durability" },
  { label: "Potential", key: "potential" },
];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const cell = (v: unknown, percent?: boolean) =>
  isNum(v) ? `${Math.round(v)}${percent ? "%" : ""}` : "—";

type RecordState = { handle: string; failed: boolean; rows: HistoryRow[] };

const TH_CLASS = "px-2 py-2.5 text-right text-label font-medium uppercase text-faint first:pl-5 first:text-left last:pr-5";
const TD_CLASS = "px-2 py-3 text-right font-mono text-meta tabular-nums first:pl-5 first:text-left last:pr-5";

export default function ProgressPage() {
  const { username } = useUsernameStore() as unknown as { username: string };
  const { userInfoData, allSubmissionsData, allRating } = useStore() as any;
  const baseline = useVisitBaseline(username || undefined);

  const [nowSec, setNowSec] = useState<number | null>(null);
  useEffect(() => setNowSec(Math.floor(Date.now() / 1000)), []);

  const [windowChoice, setWindowChoice] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<Granularity>("12 months");

  const hasHandle = Boolean(username);
  const storeFailed = typeof userInfoData === "string";
  const profile = userInfoData?.result?.[0];
  const profileMatches =
    typeof profile?.handle === "string" && profile.handle.toLowerCase() === (username ?? "").toLowerCase();
  const rawSubs = allSubmissionsData?.result;
  const ready = hasHandle && !storeFailed && profileMatches && Array.isArray(rawSubs);
  const loading = hasHandle && !storeFailed && !ready;
  const rated = typeof profile?.rating === "number";
  const pivot = reachFloor(rated ? profile.rating : 0);
  const canonical: string | null = ready ? profile.handle : null;

  const subs = useMemo<ProgressSubmission[]>(() => (ready ? rawSubs : []), [ready, rawSubs]);
  const ratings = useMemo<ProgressRating[]>(
    () => (Array.isArray(allRating?.result) ? allRating.result : []),
    [allRating]
  );
  const solves = useMemo(() => firstSolves(subs), [subs]);

  const mounted = nowSec !== null;
  const full = ready && mounted;

  const baselineSec = baseline.baselineSec;
  const windowOptions = useMemo(() => {
    const first =
      baselineSec === null ? [] : [baseline.source === "snapshot" ? `Since ${utcDate(baselineSec)}` : "Last visit"];
    return [...first, "30 days", "90 days", "1 year"];
  }, [baselineSec, baseline.source]);
  const selected = windowChoice && windowOptions.includes(windowChoice) ? windowChoice : windowOptions[0];
  const isBaselineWindow = baselineSec !== null && selected === windowOptions[0];

  const windowFrom = useMemo(() => {
    if (nowSec === null) return 0;
    if (isBaselineWindow) return baselineSec as number;
    return nowSec - WINDOW_DAYS[selected as FixedWindow] * DAY_SEC;
  }, [nowSec, isBaselineWindow, baselineSec, selected]);

  const windowCaption = isBaselineWindow
    ? baseline.source === "snapshot"
      ? `Since ${utcDate(baselineSec as number)}`
      : `Since your last visit, ${longDate(baselineSec as number)}`
    : `Last ${WINDOW_DAYS[selected as FixedWindow]} days`;

  const win = useMemo(
    () => (full ? windowStats(subs, ratings, windowFrom, nowSec as number, pivot) : null),
    [full, subs, ratings, windowFrom, nowSec, pivot]
  );

  const rhythm = useMemo(() => {
    if (!full) return null;
    return { week: weekCounts(solves, nowSec as number), streak: streaks(subs, nowSec as number) };
  }, [full, solves, subs, nowSec]);

  const monthRows = useMemo(
    () => (full ? monthly(solves, subs, pivot, nowSec as number) : []),
    [full, solves, subs, pivot, nowSec]
  );
  const yearRows = useMemo(
    () => (full ? yearly(solves, subs, pivot, nowSec as number) : []),
    [full, solves, subs, pivot, nowSec]
  );
  const ratingRows = useMemo(() => byRating(solves, pivot), [solves, pivot]);

  const periods = granularity === "By year" ? yearRows : monthRows;
  const chartPeriods = granularity === "By year" ? periods.slice(-YEAR_CAP) : periods;
  const chartMax = Math.max(0, ...chartPeriods.map((p) => p.solved));
  const tablePeriods = useMemo(() => periods.slice().reverse(), [periods]);
  const periodTotals = useMemo(() => {
    let total = 0;
    let above = 0;
    let best: Period | null = null;
    for (const p of tablePeriods) {
      total += p.solved;
      above += p.above;
      if (p.solved > 0 && (!best || p.solved > best.solved)) best = p;
    }
    return { total, above, best };
  }, [tablePeriods]);

  const [record, setRecord] = useState<RecordState | null>(null);
  useEffect(() => {
    if (!canonical) return;
    let current = true;
    fetch(`/api/snapshot?handle=${encodeURIComponent(canonical)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("snapshot"))))
      .then((body) => {
        if (current) setRecord({ handle: canonical, failed: false, rows: Array.isArray(body?.history) ? body.history : [] });
      })
      .catch(() => {
        if (current) setRecord({ handle: canonical, failed: true, rows: [] });
      });
    return () => {
      current = false;
    };
  }, [canonical]);
  const recordNow = record && record.handle === canonical ? record : null;
  const thenNow = useMemo(() => thenAndNow(recordNow?.rows ?? []), [recordNow]);

  const opened = useRef(false);
  useEffect(() => {
    if (!full || opened.current) return;
    opened.current = true;
    countMetric("progress:opened");
  }, [full]);

  const header = (
    <PageHeader
      eyebrow={eyebrowFor("/progress")}
      title="Progress"
      intro="How a Codeforces handle changes over time. Problems solved in each month and how many were above the current rating, the solved count at every problem rating, practice streaks, and what changed since the last visit."
      actions={
        full && baseline.status === "ready" ? (
          <BoxTabs options={windowOptions} value={selected} onChange={setWindowChoice} />
        ) : null
      }
    />
  );

  if (!hasHandle) {
    return (
      <>
        {header}
        <EmptyOrLoading loading={false} hasHandle={false} empty="" />
      </>
    );
  }

  if (storeFailed) {
    return (
      <>
        {header}
        <Notice>
          {userInfoData === "Username is not Valid"
            ? "Codeforces has no user by that name. Check the spelling, then try another handle from the sidebar."
            : "Codeforces did not answer. Nothing is wrong with your handle — try again in a minute."}
        </Notice>
      </>
    );
  }

  if (!full || !win || !rhythm) {
    return (
      <>
        {header}
        <FigCaption><Skeleton className="h-3 w-40" /></FigCaption>
        <StatStrip items={skeletonItems(STRIP_LABELS)} />
        <FigCaption>Practice rhythm</FigCaption>
        <StatStrip items={skeletonItems(RHYTHM_LABELS)} />
        <FigCaption>Solved per month</FigCaption>
        <Skeleton className="mx-5 my-4 h-[216px]" />
        {loading ? <Notice>Reading Codeforces…</Notice> : null}
      </>
    );
  }

  const stripItems: Stat[] = [
    {
      label: "Rating",
      value:
        win.ratingDelta === null || (win.ratingFirst && win.contests.length === 1)
          ? "—"
          : signed(win.ratingDelta),
      note:
        win.ratingDelta === null
          ? "no rated contest"
          : win.ratingFirst && win.contests.length === 1
            ? "first rated contest"
            : `${win.ratingFrom} → ${win.ratingTo}`,
    },
    {
      label: "Solved",
      value: win.solved > 0 ? `+${group(win.solved)}` : "0",
      note: win.solved > 0 ? `${group(win.solvedAbove)} above ${pivot}` : "nothing new",
    },
    {
      label: "Hardest",
      value: win.hardest?.rating ?? "—",
      note: win.hardest ? `${win.hardest.contestId ?? ""}${win.hardest.index ?? ""}` : "no rated solve",
    },
    {
      label: "Submissions",
      value: group(win.submissions),
      note: win.acRate === null ? undefined : `${win.acRate}% accepted`,
    },
    {
      label: "Contests",
      value: win.contests.length,
      note: win.bestRank === null ? "none" : `best rank ${group(win.bestRank)}`,
    },
    { label: "Active days", value: win.activeDays, note: `of ${win.windowDays}` },
  ];

  const { week, streak } = rhythm;
  const rhythmItems: Stat[] = [
    { label: "This week", value: week.thisWeek, note: `last week ${week.lastWeek}` },
    {
      label: "Current streak",
      value: days(streak.current),
      note: streak.current === 0 ? undefined : streak.currentEndsToday ? "counted to today" : "counted to yesterday",
    },
    {
      label: "Longest streak",
      value: days(streak.longest),
      note: streak.longestRunning
        ? "running now"
        : streak.longestEndSec === null
          ? undefined
          : `ended ${shortDate(streak.longestEndSec)}`,
    },
    { label: "Accepted days", value: streak.days30, note: "of 30" },
  ];

  const noSubmissions = subs.length === 0;
  const yearsHidden = granularity === "By year" ? periods.length : 0;
  const best = periodTotals.best;

  return (
    <>
      {header}

      {baseline.status === "pending" ? (
        <>
          <FigCaption>
            <Skeleton className="h-3 w-40" />
          </FigCaption>
          <StatStrip items={skeletonItems(STRIP_LABELS)} />
        </>
      ) : (
        <>
          <FigCaption>{windowCaption}</FigCaption>
          <StatStrip items={stripItems} />
        </>
      )}

      <FigCaption aside="a streak day has at least one accepted submission">Practice rhythm</FigCaption>
      <StatStrip items={rhythmItems} />

      {noSubmissions ? (
        <Notice>No submissions yet. Solve a problem on Codeforces, then refresh.</Notice>
      ) : (
        <>
          <div className="border-b border-rule">
            <FigCaption
              aside={<BoxTabs options={GRANULARITY} value={granularity} onChange={setGranularity} />}
            >
              Solved per month
            </FigCaption>
            <div aria-hidden className="px-5 py-4">
              <div className="flex gap-0.5">
                {chartPeriods.map((p, i) => {
                  const pct = chartMax === 0 ? 0 : (p.solved / chartMax) * 100;
                  const hiddenSm = granularity === "By year" && i < chartPeriods.length - MONTH_CAP_SM;
                  return (
                    <div key={p.key} className={cn("min-w-0 flex-1", hiddenSm && "max-sm:hidden")}>
                      <div className="mb-1 text-center text-label tabular-nums text-muted-foreground">
                        <span className="sm:hidden">{compact(p.solved)}</span>
                        <span className="max-sm:hidden">{p.solved}</span>
                      </div>
                      <div className="flex h-[140px] items-end">
                        <div
                          className="flex w-full flex-col"
                          style={{ height: `${pct}%`, minHeight: p.solved > 0 ? 2 : 0 }}
                        >
                          <div className="bg-foreground" style={{ flexGrow: p.above, flexBasis: 0 }} />
                          <div className="bg-tier-2" style={{ flexGrow: p.atOrBelow, flexBasis: 0 }} />
                          <div className="bg-rule" style={{ flexGrow: p.unrated, flexBasis: 0 }} />
                        </div>
                      </div>
                      <div className="mt-1 text-center text-label text-faint">
                        {p.month === null ? `'${String(p.year).slice(2)}` : monthName(p)}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-label text-faint">
                Top segment: above {pivot}. Middle: {pivot} or below. Bottom: no rating.
              </p>
              {yearsHidden > YEAR_CAP ? (
                <p className="mt-1 text-label text-faint">Earlier years are in the table below.</p>
              ) : yearsHidden > MONTH_CAP_SM ? (
                <p className="mt-1 text-label text-faint sm:hidden">Earlier years are in the table below.</p>
              ) : null}
            </div>
          </div>

          <table className="w-full border-b border-rule">
            <caption className="caption-top border-b border-hair px-5 py-3 text-left text-meta text-muted-foreground">
              {periodTotals.total === 0 || !best
                ? "No problems solved in this period."
                : `${group(periodTotals.total)} problems solved in this period, ${group(periodTotals.above)} above ${pivot}. Best ${
                    granularity === "By year" ? "year" : "month"
                  }: ${periodLabel(best)} with ${group(best.solved)}.`}
            </caption>
            <thead>
              <tr className="border-b border-rule">
                <th scope="col" className={TH_CLASS}>
                  {granularity === "By year" ? "Year" : "Month"}
                </th>
                <th scope="col" className={TH_CLASS}>Solved</th>
                <th scope="col" className={TH_CLASS}>Above {pivot}</th>
                <th scope="col" className={TH_CLASS}>Hardest</th>
                <th scope="col" className={cn(TH_CLASS, "max-sm:hidden")}>Submissions</th>
                <th scope="col" className={cn(TH_CLASS, "max-sm:hidden")}>Accepted</th>
              </tr>
            </thead>
            <tbody>
              {tablePeriods.map((p) => (
                <tr key={p.key} className="border-b border-hair">
                  <th scope="row" className={cn(TD_CLASS, "font-medium text-foreground")}>
                    {periodLabel(p)}
                  </th>
                  <td className={TD_CLASS}>{group(p.solved)}</td>
                  <td className={TD_CLASS}>{group(p.above)}</td>
                  <td className={TD_CLASS}>{p.hardest ?? "—"}</td>
                  <td className={cn(TD_CLASS, "max-sm:hidden")}>{group(p.submissions)}</td>
                  <td className={cn(TD_CLASS, "max-sm:hidden")}>{p.acRate === null ? "—" : `${p.acRate}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-b border-rule">
            <FigCaption aside={`${group(ratingRows.rated)} rated, ${group(ratingRows.unrated)} without a rating`}>
              Solved by rating
            </FigCaption>
            <ul>
              {ratingRows.rows.map((row) => {
                const label = row.rating === null ? "no rating" : String(row.rating);
                const width = ratingRows.max === 0 ? 0 : (row.count / ratingRows.max) * 100;
                return (
                  <li
                    key={label}
                    aria-label={`${label}: ${row.count} solved`}
                    className="flex items-center gap-3 border-b border-hair px-5 py-2 last:border-b-0"
                  >
                    <span className="w-[72px] shrink-0 whitespace-nowrap font-mono text-meta tabular-nums text-muted-foreground">
                      {label}
                    </span>
                    <div className="h-3 flex-1 bg-track">
                      <div
                        className={cn(
                          "h-full",
                          row.rating === null ? "bg-rule" : row.rating > pivot ? "bg-foreground" : "bg-tier-2"
                        )}
                        style={{ width: `${width}%`, minWidth: row.count > 0 ? 2 : 0 }}
                      />
                    </div>
                    <span className="w-[48px] shrink-0 text-right font-mono text-meta tabular-nums text-foreground">
                      {group(row.count)}
                    </span>
                    {rated && row.rating === pivot ? (
                      <span className="shrink-0 text-label text-faint">your rating</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}

      <FigCaption
        aside={recordNow && !recordNow.failed ? `${thenNow.n} ${thenNow.n === 1 ? "day" : "days"} on record` : undefined}
      >
        Recorded here
      </FigCaption>
      {!recordNow ? (
        <Skeleton className="h-[120px]" />
      ) : recordNow.failed ? (
        <p className="px-5 py-8 text-body text-muted-foreground">
          The record did not load. Reload the page to try again.
        </p>
      ) : thenNow.n === 0 ? (
        <p className="px-5 py-8 text-body text-muted-foreground">
          Nothing is recorded for this handle yet. Open the overview once and come back another day.
        </p>
      ) : thenNow.dates < 2 ? (
        <p className="px-5 py-8 text-body text-muted-foreground">
          Recorded on 1 day so far ({utcDate(Date.parse(String(thenNow.first?.capturedOn)) / 1000)}). Open the overview on
          another day and this table shows what moved.
        </p>
      ) : (
        <table className="w-full border-b border-rule">
          <thead>
            <tr className="border-b border-rule">
              <th scope="col" className={TH_CLASS}>Measure</th>
              <th scope="col" className={TH_CLASS}>{utcDate(Date.parse(String(thenNow.first?.capturedOn)) / 1000)}</th>
              <th scope="col" className={TH_CLASS}>{utcDate(Date.parse(String(thenNow.last?.capturedOn)) / 1000)}</th>
              <th scope="col" className={TH_CLASS}>Change</th>
            </tr>
          </thead>
          <tbody>
            {RECORD_ROWS.map((r) => {
              const a = thenNow.first?.[r.key];
              const b = thenNow.last?.[r.key];
              const change = changeOf(a, b);
              return (
                <tr key={r.key} className="border-b border-hair">
                  <th scope="row" className={cn(TD_CLASS, "font-sans font-medium text-foreground")}>{r.label}</th>
                  <td className={TD_CLASS}>{cell(a, r.percent)}</td>
                  <td className={TD_CLASS}>{cell(b, r.percent)}</td>
                  <td className={TD_CLASS}>{change === null ? "—" : signed(Math.round(change))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
