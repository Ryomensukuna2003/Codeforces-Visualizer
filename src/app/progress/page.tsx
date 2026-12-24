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
  PartFailed,
  DataFailed,
} from "@/components/dossier/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { eyebrowFor, group, longDate, shortDate, signed } from "@/lib/dossier";
import {
  aboveNote,
  byRating,
  changeOf,
  firstSolves,
  monthly,
  streaks,
  thenAndNow,
  weekCounts,
  windowStart,
  windowStats,
  yearly,
  type HistoryRow,
  type Period,
  type ProgressRating,
  type ProgressSubmission,
} from "@/lib/progress";
import { cn, reachFloor } from "@/lib/utils";

const WINDOW_DAYS = { "30 days": 30, "90 days": 90, "1 year": 365 } as const;
type FixedWindow = keyof typeof WINDOW_DAYS;
const BASELINE_TAB = "Last visit";
const WINDOW_TABS = [BASELINE_TAB, "30 days", "90 days", "1 year"] as const;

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

const STRIP_LABELS = ["Rating", "New solves", "Hardest", "Submissions", "Contests", "Active days"];
const RHYTHM_LABELS = ["This week", "Current streak", "Longest streak", "Streak days"];
const MONTH_SECTION_MIN = "min-h-[820px]";
const RATING_SECTION_MIN = "min-h-[560px]";
const RHYTHM_ASIDE = "a streak day has at least one accepted submission";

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

function WindowTabs({
  value,
  onChange,
  ready,
  hasBaseline,
}: {
  value: string;
  onChange: (v: string) => void;
  ready: boolean;
  hasBaseline: boolean;
}) {
  return (
    <div className="flex border border-field">
      {WINDOW_TABS.map((opt, i) => {
        const isBaseline = opt === BASELINE_TAB;
        const disabled = !ready || (isBaseline && !hasBaseline);
        return (
          <button
            key={opt}
            type="button"
            disabled={disabled}
            title={isBaseline && ready && !hasBaseline ? "Available after your first visit is recorded." : undefined}
            onClick={() => onChange(opt)}
            aria-pressed={opt === value}
            className={cn(
              "px-3 py-2 text-meta transition-colors max-md:min-h-[44px]",
              isBaseline && "min-w-[11ch]",
              i > 0 && "border-l border-field",
              disabled
                ? "cursor-not-allowed text-faint"
                : opt === value
                  ? "bg-foreground font-medium text-background"
                  : "text-muted-foreground hover:bg-rowhover hover:text-foreground"
            )}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

const TH_CLASS = "px-2 py-2.5 text-right text-label font-medium uppercase text-faint first:pl-5 first:text-left last:pr-5";
const TD_CLASS = "px-2 py-3 text-right font-mono text-meta tabular-nums first:pl-5 first:text-left last:pr-5";

export default function ProgressPage() {
  const { username } = useUsernameStore() as unknown as { username: string };
  const { setUsernamePopupisopen } = useUsernameStore() as unknown as {
    setUsernamePopupisopen: (isOpen: boolean) => void;
  };
  const { userInfoData, allSubmissionsData, allRating, partError, retry } = useStore() as any;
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
  const isRated = typeof profile?.rating === "number";
  const pivot = reachFloor(isRated ? profile.rating : 0);
  const ratingFailed = Boolean(partError?.rating) && !allRating;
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
  const baselineReady = baseline.status === "ready" && baselineSec !== null;
  const selected = windowChoice === BASELINE_TAB && !baselineReady ? "30 days" : (windowChoice ?? "30 days");
  const isBaselineWindow = baselineReady && selected === BASELINE_TAB;

  const windowFrom = useMemo(() => {
    if (nowSec === null) return 0;
    if (isBaselineWindow) return baselineSec as number;
    return windowStart(nowSec, WINDOW_DAYS[selected as FixedWindow]);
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
    const accepted = new Set<string>();
    for (const s of subs) {
      if (s.verdict === "OK" && s.creationTimeSeconds >= windowFrom && s.creationTimeSeconds <= (nowSec as number)) {
        accepted.add(new Date(s.creationTimeSeconds * 1000).toDateString());
      }
    }
    return {
      week: weekCounts(solves, nowSec as number),
      streak: streaks(subs, nowSec as number),
      streakDays: accepted.size,
    };
  }, [full, solves, subs, nowSec, windowFrom]);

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

  const submissionsFailed = Boolean(partError?.status) && !rawSubs;
  const showTabs = hasHandle && !storeFailed && !submissionsFailed;

  const header = (
    <PageHeader
      eyebrow={eyebrowFor("/progress")}
      title="Progress"
      intro="How a Codeforces handle changes over time. Problems solved in each month and how many were above the current rating, the solved count at every problem rating, practice streaks, and what changed since the last visit."
      actions={
        showTabs ? (
          <WindowTabs
            value={selected}
            onChange={setWindowChoice}
            ready={full && baseline.status === "ready"}
            hasBaseline={baselineReady}
          />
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
        <DataFailed
          error={userInfoData}
          handle={username}
          onRetry={retry}
          onChangeHandle={() => setUsernamePopupisopen(true)}
        />
      </>
    );
  }

  if (submissionsFailed) {
    return (
      <>
        {header}
        <Notice>
          <PartFailed text="Submissions did not load." className="flex flex-col items-start gap-3" />
        </Notice>
      </>
    );
  }

  if (!full || !win || !rhythm) {
    return (
      <>
        {header}
        <FigCaption>
          <Skeleton className="h-3 w-40" />
        </FigCaption>
        <StatStrip items={skeletonItems(STRIP_LABELS)} />
        <FigCaption aside={RHYTHM_ASIDE}>Practice rhythm</FigCaption>
        <StatStrip items={skeletonItems(RHYTHM_LABELS)} />
        <FigCaption>Solved per month</FigCaption>
        <Skeleton className={cn("mx-5 my-4", MONTH_SECTION_MIN)} />
        <FigCaption>Solved by rating</FigCaption>
        <Skeleton className={cn("mx-5 my-4", RATING_SECTION_MIN)} />
        <FigCaption>Recorded here</FigCaption>
        <Skeleton className="h-[120px]" />
        {loading ? (
          <p role="status" className="sr-only">
            Reading Codeforces…
          </p>
        ) : null}
      </>
    );
  }

  const stripItems: Stat[] = [
    {
      label: "Rating",
      value:
        ratingFailed || win.ratingDelta === null || win.ratingFirstOnly
          ? "—"
          : signed(win.ratingDelta),
      note: ratingFailed
        ? "did not load"
        : win.ratingDelta === null
          ? "no rated contest"
          : win.ratingFirstOnly
            ? "first rated contest"
            : `${win.ratingFrom} → ${win.ratingTo}`,
    },
    {
      label: "New solves",
      value: win.solved > 0 ? `+${group(win.solved)}` : "0",
      note: aboveNote(win.solved, win.rated, win.solvedAbove, pivot),
    },
    {
      label: "Hardest",
      value: win.hardest?.rating ?? "—",
      note: win.hardest
        ? `${win.hardest.contestId ?? ""}${win.hardest.index ?? ""}`
        : win.solved > 0 && win.rated === 0
          ? "ratings not published yet"
          : "no rated solve",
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
    { label: "Active days", value: win.activeDays, note: `of ${win.windowDays} · any submission` },
  ];

  const { week, streak, streakDays } = rhythm;
  const rhythmItems: Stat[] = [
    { label: "This week", value: week.thisWeek, note: `last week ${week.lastWeek}` },
    {
      label: "Current streak",
      value: days(streak.current),
      note:
        streak.current > 0 && streak.currentStartDay !== null
          ? `since ${shortDate(streak.currentStartDay)}`
          : streak.lastSolveDay !== null
            ? `last solve ${shortDate(streak.lastSolveDay)}`
            : "no solve yet",
    },
    {
      label: "Longest streak",
      value: days(streak.longest),
      note: streak.longestRunning
        ? "running now"
        : streak.longestEndSec === null
          ? "no solve yet"
          : `ended ${shortDate(streak.longestEndSec)}`,
    },
    { label: "Streak days", value: streakDays, note: `of ${win.windowDays}` },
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

      {ratingFailed ? (
        <Notice>
          <PartFailed text="Rating history did not load." className="flex flex-col items-start gap-3" />
        </Notice>
      ) : null}

      <FigCaption aside={RHYTHM_ASIDE}>Practice rhythm</FigCaption>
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
              <p className="mt-3 text-label leading-[1.45] text-faint">
                Top segment: above {pivot}. Middle: {pivot} or below. Bottom: no rating.
              </p>
              {yearsHidden > YEAR_CAP ? (
                <p className="mt-1 text-label leading-[1.45] text-faint">Earlier years are in the table below.</p>
              ) : yearsHidden > MONTH_CAP_SM ? (
                <p className="mt-1 text-label leading-[1.45] text-faint sm:hidden">Earlier years are in the table below.</p>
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
                  <td className={TD_CLASS}>{p.solved > 0 && p.rated === 0 ? "—" : group(p.above)}</td>
                  <td className={TD_CLASS}>{p.hardest ?? "—"}</td>
                  <td className={cn(TD_CLASS, "max-sm:hidden")}>{group(p.submissions)}</td>
                  <td className={cn(TD_CLASS, "max-sm:hidden")}>{p.acRate === null ? "—" : `${p.acRate}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-b border-rule">
            <FigCaption
              aside={`${group(ratingRows.rated)} rated, ${group(ratingRows.unrated)} without a rating${
                isRated ? " · the marked row is your rating" : ""
              }`}
            >
              Solved by rating
            </FigCaption>
            <ul>
              {ratingRows.rows.map((row) => {
                const label = row.rating === null ? "no rating" : String(row.rating);
                const width = ratingRows.max === 0 ? 0 : (row.count / ratingRows.max) * 100;
                const mine = isRated && row.rating === pivot;
                return (
                  <li
                    key={label}
                    aria-label={`${label}: ${row.count} solved${mine ? ", your rating" : ""}`}
                    className={cn(
                      "flex items-center gap-3 border-b border-l-2 border-b-hair py-2 pl-[18px] pr-5 last:border-b-0",
                      mine ? "border-l-foreground" : "border-l-transparent"
                    )}
                  >
                    <span
                      className={cn(
                        "w-[72px] shrink-0 whitespace-nowrap font-mono text-meta tabular-nums",
                        mine ? "font-bold text-foreground" : "text-muted-foreground"
                      )}
                    >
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
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}

      <FigCaption
        aside={
          recordNow && !recordNow.failed && thenNow.n >= 1
            ? `${thenNow.n} ${thenNow.n === 1 ? "day" : "days"} on record`
            : undefined
        }
      >
        Recorded here
      </FigCaption>
      {!recordNow ? (
        <Skeleton className="h-[120px]" />
      ) : recordNow.failed ? (
        <Notice>The record did not load. Reload the page to try again.</Notice>
      ) : thenNow.n === 0 ? (
        <Notice>
          Nothing is recorded yet. Each visit stores one line for the day, so the first comparison appears tomorrow.
        </Notice>
      ) : thenNow.dates < 2 ? (
        <Notice>
          Recorded on 1 day so far ({utcDate(Date.parse(String(thenNow.first?.capturedOn)) / 1000)}). Open the overview on
          another day and this table shows what moved.
        </Notice>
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
