"use client";

import { useMemo, useState } from "react";
import { useStore } from "../../components/Providers/fetchAPI";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { RankBandChart, DeltaRow } from "@/components/dossier/RankBandChart";
import {
  BoxTabs,
  DataFailed,
  EmptyOrLoading,
  FigCaption,
  Notice,
  PageHeader,
  Pagination,
  PartFailed,
  Row as TableRow,
  RowLink,
  StatStrip,
  TD,
  TH,
  THead,
  Table,
} from "@/components/dossier/primitives";
import { eyebrowFor, group, longDate, shortDate, signed } from "@/lib/dossier";

type Row = {
  id: number;
  contestName: string;
  ratingUpdateTimeSeconds: number;
  rank: number;
  oldRating: number;
  newRating: number;
  delta: number;
  /** Codeforces reports the first rated contest as 0 -> initial rating. */
  seed: boolean;
};

const TABS = ["All", "Div 2", "Div 3", "Edu"] as const;
type Tab = (typeof TABS)[number];

const MATCHERS: Record<Tab, (name: string) => boolean> = {
  All: () => true,
  "Div 2": (n) => /div\.?\s*2/i.test(n),
  "Div 3": (n) => /div\.?\s*3/i.test(n),
  Edu: (n) => /educational/i.test(n),
};

const PER_PAGE = 100;

export default function ContestsPage() {
  const { allRating, isLoading, partError, userInfoData, fetchData } = useStore() as any;
  const ratingFailed = !!partError?.rating && !allRating?.result;
  const { username, setUsernamePopupisopen } = useUsernameStore() as any;
  const [tab, setTab] = useState<Tab>("All");
  const [page, setPage] = useState(1);

  /** Oldest first — the chart reads left to right, the table newest first. */
  const chrono = useMemo<Row[]>(
    () =>
      (allRating?.result ?? [])
        .map((r: any) => ({
          id: r.contestId,
          contestName: r.contestName,
          ratingUpdateTimeSeconds: r.ratingUpdateTimeSeconds,
          rank: r.rank,
          oldRating: r.oldRating,
          newRating: r.newRating,
          delta: r.newRating - r.oldRating,
          seed: r.oldRating === 0,
        }))
        .sort((a: Row, b: Row) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds),
    [allRating]
  );

  const filtered = useMemo(
    () => chrono.filter((r) => MATCHERS[tab](r.contestName)),
    [chrono, tab]
  );

  const stats = useMemo(() => {
    if (!chrono.length) {
      return { contests: 0, current: 0, peak: 0, best: 0, worst: 0 };
    }
    // The seeding contest's "+1508" is not a gain — it would own both the
    // best-gain stat and the delta row's scale.
    const deltas = chrono.filter((r) => !r.seed).map((r) => r.delta);
    if (!deltas.length) deltas.push(0);
    return {
      contests: chrono.length,
      current: chrono[chrono.length - 1].newRating,
      peak: Math.max(...chrono.map((r) => r.newRating)),
      best: Math.max(...deltas),
      worst: Math.min(...deltas),
    };
  }, [chrono]);

  const chartData = useMemo(
    () =>
      filtered.map((r) => ({
        label: shortDate(r.ratingUpdateTimeSeconds),
        rating: r.newRating,
        delta: r.seed ? null : r.delta,
      })),
    [filtered]
  );

  /** Largest absolute delta — both the bar row and the inline table bars scale to it. */
  const peakDelta = useMemo(
    () => Math.max(1, ...filtered.filter((r) => !r.seed).map((r) => Math.abs(r.delta))),
    [filtered]
  );

  const deltaSummary = useMemo(() => {
    const deltas = filtered.filter((r) => !r.seed).map((r) => r.delta);
    return {
      best: deltas.length ? Math.max(...deltas) : 0,
      worst: deltas.length ? Math.min(...deltas) : 0,
    };
  }, [filtered]);

  const newestFirst = useMemo(() => filtered.slice().reverse(), [filtered]);
  const totalPages = Math.ceil(newestFirst.length / PER_PAGE);
  const visible = newestFirst.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const header = (
    <PageHeader
      eyebrow={eyebrowFor("/rating_change")}
      title="Rating change"
      intro="Your Codeforces rating plotted against the rank bands, with the per-contest delta aligned underneath it and every rated contest listed with its rank and change. Shows whether a climb came from many small gains or one good round."
      actions={
        typeof userInfoData === "string" ? undefined : (
          <BoxTabs
            options={TABS}
            value={tab}
            onChange={(t) => {
              setTab(t);
              setPage(1);
            }}
          />
        )
      }
    />
  );

  if (typeof userInfoData === "string") {
    return (
      <>
        {header}
        <DataFailed
          error={userInfoData}
          handle={username}
          onRetry={() => fetchData(username, true)}
          onChangeHandle={() => setUsernamePopupisopen(true)}
        />
      </>
    );
  }

  return (
    <>
      {header}

      <StatStrip
        items={[
          { label: "Contests", value: ratingFailed ? "—" : stats.contests },
          { label: "Current", value: stats.current || "—" },
          { label: "Peak", value: stats.peak || "—" },
          { label: "Best gain", value: ratingFailed ? "—" : signed(stats.best) },
          { label: "Worst drop", value: ratingFailed ? "—" : signed(stats.worst), accent: !ratingFailed && stats.worst < 0 },
        ]}
      />

      {ratingFailed ? null : (
        <div className="border-b border-rule">
          <FigCaption aside={`${filtered.length} rated contests`}>
            Rating on rank bands, with the change from each contest below
          </FigCaption>
          <RankBandChart
            data={chartData}
            series={[{ key: "rating", label: "rating" }]}
            height={210}
          />
          {chartData.length ? (
            <div
              role="img"
              aria-label={`Rating change in each of ${filtered.length} contests. Best ${signed(deltaSummary.best)}, worst ${signed(deltaSummary.worst)}.`}
              className="relative"
            >
              <DeltaRow data={chartData} height={56} />
              <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 bg-background px-1 font-mono text-label tabular-nums text-faint">
                ±{peakDelta}
              </span>
            </div>
          ) : null}
        </div>
      )}

      {visible.length ? (
        <Table label="Rated contests">
          <THead>
            <TH first>Contest</TH>
            <TH className="w-[72px] sm:w-[96px]">Rank</TH>
            <TH className="w-[130px] sm:w-[150px]">Rating</TH>
            <TH className="w-[72px] max-sm:hidden lg:w-[170px]">Change</TH>
            <TH className="w-[52px] max-sm:hidden">
              <span className="sr-only">Codeforces link</span>
            </TH>
          </THead>
          {visible.map((c) => {
            const up = c.delta >= 0;
            const width = c.seed ? 0 : Math.min(50, (Math.abs(c.delta) / peakDelta) * 50);
            return (
              <TableRow key={`${c.id}-${c.ratingUpdateTimeSeconds}`}>
                <TD first className="block py-3.5">
                  <div className="line-clamp-2 text-body text-foreground">
                    <RowLink href={`/analysis?contest=${c.id}`}>{c.contestName}</RowLink>
                  </div>
                  <div className="mt-1 whitespace-nowrap font-mono text-label tabular-nums text-faint">
                    {longDate(c.ratingUpdateTimeSeconds)}
                  </div>
                </TD>
                <TD className="w-[72px] font-mono sm:w-[96px] text-meta tabular-nums text-faint">
                  #{group(c.rank)}
                </TD>
                <TD className="w-[130px] flex-col justify-center sm:w-[150px]">
                  <div className="flex gap-2 font-mono text-meta tabular-nums">
                    <span className="text-faint">{c.oldRating}</span>
                    <span className="text-faint">→</span>
                    <span className="font-semibold text-foreground">{c.newRating}</span>
                  </div>
                  <span
                    className={`font-mono text-label font-semibold tabular-nums sm:hidden ${
                      c.seed || up ? "text-foreground" : "text-alert"
                    }`}
                  >
                    {c.seed ? "first contest" : signed(c.delta)}
                  </span>
                </TD>
                <TD className="w-[72px] gap-3 px-2 max-sm:hidden lg:w-[170px] lg:px-4">
                  <div className="relative hidden h-1.5 flex-1 bg-track lg:block">
                    <div
                      className={`absolute inset-y-0 ${up ? "bg-foreground" : "bg-red-500"}`}
                      style={{
                        left: up ? "50%" : `${50 - width}%`,
                        width: `${width}%`,
                      }}
                    />
                  </div>
                  <span
                    className={`w-11 text-right font-mono text-meta font-semibold tabular-nums ${
                      up ? "text-foreground" : "text-alert"
                    }`}
                  >
                    {signed(c.delta)}
                  </span>
                </TD>
                <TD className="relative z-10 w-[52px] justify-end max-sm:hidden max-md:w-[44px] max-md:px-0">
                  <a
                    href={`https://codeforces.com/contest/${c.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`CF, open ${c.contestName} on Codeforces`}
                    className="flex items-center justify-center font-mono text-label text-faint transition-colors hover:text-foreground max-md:h-11 max-md:w-11"
                  >
                    CF ↗
                  </a>
                </TD>
              </TableRow>
            );
          })}
        </Table>
      ) : partError?.rating ? (
        <Notice>
          <PartFailed text="Rating history did not load." />
        </Notice>
      ) : (
        <EmptyOrLoading
          loading={isLoading}
          hasHandle={Boolean(username)}
          filtered={chrono.length ? `No ${tab} contest on record.` : undefined}
          empty="No rated contest yet. The first rated round puts the first point here."
        />
      )}

      <Pagination page={page} totalPages={totalPages} onPage={setPage} />
    </>
  );
}
