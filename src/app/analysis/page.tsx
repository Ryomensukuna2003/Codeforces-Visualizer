"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useStore } from "@/components/Providers/fetchAPI";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import {
  DataFailed,
  EmptyOrLoading,
  FigCaption,
  Notice,
  PageHeader,
  Row,
  RowLink,
  StatStrip,
  Table,
  TagChip,
  PartFailed,
} from "@/components/dossier/primitives";
import { axisTick, duration, eyebrowFor, group, longDate, signed, verdictShort } from "@/lib/dossier";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { timeCostPerTag } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface RatingEntry {
  contestId: number;
  contestName: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}

interface ContestSubmission {
  id: number;
  contestId: number;
  creationTimeSeconds: number;
  relativeTimeSeconds: number;
  problem: { contestId: number; index: string; name: string; rating?: number; tags: string[] };
  author: { participantType: string };
  verdict: string;
}

interface ProblemSummary {
  index: string;
  name: string;
  rating?: number;
  tags: string[];
  solved: boolean;
  attempts: number;
  firstAttemptTime: number;
  lastAttemptTime: number;
  solveTime: number | null;
  verdicts: string[];
  marks: { at: number; ac: boolean }[];
}

/** Two hours is the standard round; only used until contest.list answers. */
const FALLBACK_DURATION = 7200;

export default function AnalysisPage() {
  const { allRating, allSubmissionsData, contestData, userInfoData, partError, fetchData } = useStore() as any;
  const { username, setUsernamePopupisopen } = useUsernameStore() as unknown as {
    username: string;
    setUsernamePopupisopen: (isOpen: boolean) => void;
  };

  const [contests, setContests] = useState<RatingEntry[]>([]);
  const [selectedContest, setSelectedContest] = useState<RatingEntry | null>(null);
  useEffect(() => {
    if (!allRating?.result) {
      setContests([]);
      setSelectedContest(null);
      return;
    }
    const sorted = [...allRating.result].sort(
      (a: RatingEntry, b: RatingEntry) =>
        b.ratingUpdateTimeSeconds - a.ratingUpdateTimeSeconds
    );
    setContests(sorted);
    // `?contest=` wins, then the most recent round. The post-mortem you want is
    // almost always the one you just played, and an empty page asked for a click
    // to show anything at all — but a link that names a round has to open on
    // that round, which is what makes the rows on /rating_change worth clicking.
    //
    // `window.location`, not `useSearchParams`: that hook forces a Suspense
    // boundary in a client page and fails the prerender at build time.
    const wanted = Number(
      new URLSearchParams(window.location.search).get("contest")
    );
    const asked = wanted
      ? sorted.find((c: RatingEntry) => c.contestId === wanted)
      : undefined;
    // Match the kept selection against this history: after a handle switch the
    // old contest object belongs to someone else.
    setSelectedContest(
      (current) =>
        asked ?? sorted.find((c: RatingEntry) => c.contestId === current?.contestId) ?? sorted[0] ?? null
    );
  }, [allRating]);

  // Derived, not set from an effect: the extra render painted the "no
  // submissions" notice first, then pushed everything below it down.
  const contestSubmissions = useMemo<ContestSubmission[]>(() => {
    if (!selectedContest || !allSubmissionsData?.result) return [];
    return allSubmissionsData.result.filter(
      (s: ContestSubmission) =>
        s.contestId === selectedContest.contestId &&
        s.author?.participantType === "CONTESTANT"
    );
  }, [selectedContest, allSubmissionsData]);

  const ratingDelta = selectedContest
    ? selectedContest.newRating - selectedContest.oldRating
    : 0;

  /** contest.list is already in the store — no extra request for the x-scale. */
  const contestLength = useMemo(() => {
    const match = (contestData?.result ?? []).find(
      (c: any) => c.id === selectedContest?.contestId
    );
    return match?.durationSeconds ?? FALLBACK_DURATION;
  }, [contestData, selectedContest]);

  const problemSummaries = useMemo<ProblemSummary[]>(() => {
    if (!contestSubmissions.length) return [];
    const map = new Map<string, ProblemSummary>();
    const sorted = [...contestSubmissions].sort(
      (a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds
    );

    for (const sub of sorted) {
      const key = sub.problem.index;
      if (!map.has(key)) {
        map.set(key, {
          index: sub.problem.index,
          name: sub.problem.name,
          rating: sub.problem.rating,
          tags: sub.problem.tags,
          solved: false,
          attempts: 0,
          firstAttemptTime: sub.relativeTimeSeconds,
          lastAttemptTime: sub.relativeTimeSeconds,
          solveTime: null,
          verdicts: [],
          marks: [],
        });
      }
      const entry = map.get(key)!;
      entry.attempts++;
      entry.verdicts.push(sub.verdict);
      entry.lastAttemptTime = Math.max(entry.lastAttemptTime, sub.relativeTimeSeconds);
      entry.marks.push({ at: sub.relativeTimeSeconds, ac: sub.verdict === "OK" });
      if (sub.verdict === "OK" && !entry.solved) {
        entry.solved = true;
        entry.solveTime = sub.relativeTimeSeconds;
      }
    }

    return Array.from(map.values()).sort((a, b) => a.index.localeCompare(b.index));
  }, [contestSubmissions]);

  /**
   * Wasted time per problem: for a solved problem, the gap between the first
   * wrong answer and the AC; for an unsolved one, the whole span it swallowed.
   */
  const wastedByProblem = useMemo(() => {
    const out = new Map<string, number>();
    for (const p of problemSummaries) {
      if (!p.verdicts.some((v) => v !== "OK")) continue;
      const marks = [...p.marks].sort((a, b) => a.at - b.at);
      if (p.solved) {
        const firstWrong = marks.find((m) => !m.ac);
        const ac = marks.find((m) => m.ac);
        if (firstWrong && ac) out.set(p.index, Math.max(0, ac.at - firstWrong.at));
      } else {
        const span = marks[marks.length - 1].at - marks[0].at;
        out.set(p.index, span + (marks.length === 1 ? 60 : 0));
      }
    }
    return out;
  }, [problemSummaries]);

  const totalWasted = useMemo(
    () => Array.from(wastedByProblem.values()).reduce((a, b) => a + b, 0),
    [wastedByProblem]
  );

  /**
   * Gantt lanes. "Thinking" runs from where the previous problem was put down
   * to where this one was resolved — the sequential attention model the design
   * draws. x-scale is relativeTimeSeconds / contestDurationSeconds.
   */
  const lanes = useMemo(() => {
    const byStart = [...problemSummaries].sort(
      (a, b) => a.firstAttemptTime - b.firstAttemptTime
    );
    const pos = (t: number) => `${Math.min(100, Math.max(0, (t / contestLength) * 100))}%`;
    let cursor = 0;
    const out = byStart.map((p) => {
      const end = p.solved ? p.solveTime! : p.lastAttemptTime;
      const start = Math.min(cursor, end);
      cursor = Math.max(cursor, end);
      return {
        ...p,
        thinkLeft: pos(start),
        thinkWidth: `${Math.min(100, Math.max(0, ((end - start) / contestLength) * 100))}%`,
        markPositions: p.marks.map((m) => ({ left: pos(m.at), ac: m.ac })),
        result: p.solved ? `AC ${duration(p.solveTime!)}` : "Unsolved",
      };
    });
    return out.sort((a, b) => a.index.localeCompare(b.index));
  }, [problemSummaries, contestLength]);

  const axisTicks = useMemo(() => {
    const step = Math.ceil(contestLength / 4 / 900) * 900;
    const times: number[] = [];
    for (let t = 0; t < contestLength; t += step) times.push(t);
    times.push(contestLength);
    const interior = times.slice(1, -1);
    const middle = interior.reduce<number | null>(
      (best, t) =>
        best === null || Math.abs(t - contestLength / 2) < Math.abs(best - contestLength / 2)
          ? t
          : best,
      null
    );
    return times.map((t, i) => ({
      label: axisTick(t),
      pct: (t / contestLength) * 100,
      edge: i === 0 ? "start" : i === times.length - 1 ? "end" : "mid",
      small: i === 0 || i === times.length - 1 || t === middle,
    }));
  }, [contestLength]);

  const costTags = useMemo(
    () => timeCostPerTag(problemSummaries, wastedByProblem).slice(0, 6),
    [problemSummaries, wastedByProblem]
  );

  const failedTagShare = useMemo(() => {
    const top = costTags[0];
    if (!top) return null;
    const totalFailures = problemSummaries.filter(
      (p) => !p.solved || p.verdicts.some((v) => v !== "OK")
    ).length;
    return totalFailures ? { tag: top.tag, of: totalFailures, count: top.failures } : null;
  }, [costTags, problemSummaries]);

  const solvedCount = problemSummaries.filter((p) => p.solved).length;

  return (
    <>
      <PageHeader eyebrow={eyebrowFor("/analysis")} title="Timeline" />

      <div className="border-b border-rule">
        <Select
          value={selectedContest ? String(selectedContest.contestId) : undefined}
          onValueChange={(v) =>
            setSelectedContest(contests.find((c) => String(c.contestId) === v) ?? null)
          }
        >
          <SelectTrigger
            aria-label="Contest"
            className="h-auto min-h-[44px] gap-4 border-0 bg-inset px-5 py-3 hover:bg-rowhover"
          >
            <SelectValue placeholder="Select a contest to analyze">
              {selectedContest?.contestName}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="rounded-none">
            {contests.map((c) => (
              <SelectItem
                key={c.contestId}
                value={String(c.contestId)}
                aside={<span className="ml-3 text-faint">{longDate(c.ratingUpdateTimeSeconds)}</span>}
              >
                {c.contestName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {typeof userInfoData === "string" && !(allSubmissionsData?.result && allRating?.result) ? (
        <DataFailed
          error={userInfoData}
          handle={username}
          onRetry={() => void fetchData(username, true)}
          onChangeHandle={() => setUsernamePopupisopen(true)}
        />
      ) : partError?.rating && !allRating?.result ? (
        <Notice>
          <PartFailed text="Rating history did not load." />
        </Notice>
      ) : partError?.status && !allSubmissionsData?.result ? (
        <Notice>
          <PartFailed text="Submissions did not load." />
        </Notice>
      ) : !selectedContest ? (
        <EmptyOrLoading
          loading={!!username && !allRating?.result}
          hasHandle={!!username}
          empty="No rated contest yet. A post-mortem appears after the first one."
        />
      ) : !allSubmissionsData?.result ? (
        <Notice>Reading submissions…</Notice>
      ) : (
        <>
          <StatStrip
            items={[
              { label: "Rank", value: `#${group(selectedContest.rank)}` },
              {
                label: "Rating change",
                value: signed(ratingDelta),
                accent: ratingDelta < 0,
              },
              {
                // The contest's problem count is no longer cheaply available:
                // Codeforces rejects every parameter on contest.standings, so the
                // only source is the full standings (~8 MB per contest).
                label: "Solved / tried",
                value: `${solvedCount} / ${problemSummaries.length}`,
              },
              { label: "Time on failed tries", value: duration(totalWasted), accent: totalWasted > 0 },
            ]}
          />

          {/* Where the round went ---------------------------------------- */}
          <div className="border-b border-rule">
            <FigCaption
              aside={
                <span className="flex gap-4">
                  <span>
                    <span className="mr-[5px] inline-block h-2 w-2 bg-foreground" />
                    AC
                  </span>
                  <span>
                    <span className="mr-[5px] inline-block h-2 w-2 bg-red-500" />
                    failed
                  </span>
                  <span>
                    <span className="mr-[5px] inline-block h-2 w-2 bg-chip" />
                    thinking
                  </span>
                </span>
              }
            >
              Where the {axisTick(contestLength)} went
            </FigCaption>

            {lanes.length ? (
              <div className="px-5 pb-1 pt-3.5">
                {lanes.map((l) => (
                  <div key={l.index} className="flex h-[34px] items-center gap-3.5">
                    <span
                      className={cn(
                        "w-[112px] shrink-0 truncate text-meta",
                        l.solved ? "text-foreground" : "text-muted-foreground"
                      )}
                    >
                      {l.index}. {l.name}
                    </span>
                    <span className="hidden w-[42px] shrink-0 text-label tabular-nums text-faint sm:block">
                      {l.rating ?? "—"}
                    </span>
                    {/* The track is positioned divs and nothing else, so the
                        whole attention model was invisible non-visually. */}
                    <div
                      role="img"
                      aria-label={`${l.index}: ${
                        l.solved
                          ? `solved at ${duration(l.solveTime!)}`
                          : `unsolved, last attempt at ${duration(l.lastAttemptTime)}`
                      } after ${l.markPositions.length} attempt${
                        l.markPositions.length === 1 ? "" : "s"
                      }`}
                      className="relative h-4 min-w-0 flex-1 border-l border-hair bg-background"
                    >
                      <div
                        className="absolute inset-y-0 bg-chip"
                        style={{ left: l.thinkLeft, width: l.thinkWidth }}
                      />
                      {l.markPositions.map((m, i) => (
                        <div
                          key={i}
                          className={cn(
                            "absolute -bottom-[3px] -top-[3px] w-[3px]",
                            m.ac ? "bg-foreground" : "bg-red-500"
                          )}
                          style={{ left: m.left }}
                        />
                      ))}
                    </div>
                    <span
                      className={cn(
                        "w-[86px] shrink-0 whitespace-nowrap text-right font-mono text-meta tabular-nums",
                        l.solved ? "text-foreground" : "text-alert"
                      )}
                    >
                      {l.result}
                    </span>
                  </div>
                ))}
                {/* Mirrors the lane row's own columns rather than guessing at
                    their combined width: a hardcoded `pl-[168px]` put 0:00 14px
                    left of the track and 2:00 a hundred px right of it, so the
                    axis was labelling times the bars never reached. */}
                <div className="mb-3 mt-1.5 flex gap-3.5">
                  <span className="w-[112px] shrink-0" aria-hidden />
                  <span className="hidden w-[42px] shrink-0 sm:block" aria-hidden />
                  <div className="relative h-4 min-w-0 flex-1">
                    {axisTicks.map((t) => (
                      <span
                        key={t.pct}
                        className={cn(
                          "absolute top-0 whitespace-nowrap text-label tabular-nums text-faint",
                          t.edge === "start" && "left-0",
                          t.edge === "end" && "right-0",
                          t.edge === "mid" && "-translate-x-1/2",
                          !t.small && "max-sm:hidden"
                        )}
                        style={t.edge === "mid" ? { left: `${t.pct}%` } : undefined}
                      >
                        {t.label}
                      </span>
                    ))}
                  </div>
                  <span className="w-[86px] shrink-0" aria-hidden />
                </div>
              </div>
            ) : (
              <Notice>No in-contest submissions recorded for this round.</Notice>
            )}
          </div>

          {/* Breakdown + tag cost --------------------------------------- */}
          <div className="flex flex-col items-stretch xl:flex-row">
            <div className="min-w-0 flex-1 xl:border-r xl:border-rule">
              <FigCaption aside="only problems with a submission">Problem breakdown</FigCaption>
              {/* Connected rows, not floating cards: the panel beside this one
                  already divides with hairlines, and two panels side by side
                  cannot disagree about what a row is. */}
              <div className="flex flex-col">
                {problemSummaries.map((p) => {
                  const fails = Object.entries(
                    p.verdicts
                      .filter((v) => v !== "OK")
                      .reduce<Record<string, number>>((acc, v) => {
                        const k = verdictShort(v);
                        acc[k] = (acc[k] ?? 0) + 1;
                        return acc;
                      }, {})
                  )
                    .map(([v, n]) => `${n}× ${v}`)
                    .join(", ");

                  return (
                    <div
                      key={p.index}
                      className={cn(
                        "border-b border-hair px-5 py-[15px] last:border-b-0",
                        p.solved ? "bg-card" : "border-l-2 border-l-red-500 bg-flag pl-[18px]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-baseline gap-2.5">
                          <span className="text-body font-bold text-foreground">{p.index}</span>
                          <span className="truncate text-body text-foreground">{p.name}</span>
                          {p.rating ? (
                            <span className="shrink-0 text-label tabular-nums text-faint">
                              ({p.rating})
                            </span>
                          ) : null}
                        </div>
                        <span
                          className={cn(
                            "shrink-0 border px-[9px] py-[3px] text-label tabular-nums",
                            p.solved
                              ? "border-rule text-foreground"
                              : "border-alert bg-alert uppercase text-background"
                          )}
                        >
                          {p.solved ? `AC in ${duration(p.solveTime!)}` : "Unsolved"}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3.5 text-label text-muted-foreground">
                        <span>
                          {p.attempts} attempt{p.attempts !== 1 ? "s" : ""}
                        </span>
                        {fails ? <span className="text-alert">{fails}</span> : null}
                      </div>
                      {p.tags.length ? (
                        <div className="mt-2.5 flex flex-wrap gap-[5px]">
                          {p.tags.map((t) => (
                            <TagChip key={t} flagged={!p.solved}>
                              {t}
                            </TagChip>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="shrink-0 border-t border-rule xl:w-[452px] xl:border-t-0">
              <FigCaption>Tags behind the failed tries</FigCaption>
              {costTags.length ? (
                <Table label="Tags behind the failed tries">
                  {costTags.map((t) => (
                    <Row key={t.tag}>
                      <div role="cell" className="flex min-w-0 flex-1 items-center justify-between gap-3 px-5 py-[15px]">
                        <span className="min-w-0">
                          <RowLink
                            external
                            href={`https://codeforces.com/problemset?order=BY_RATING_ASC&tags=${encodeURIComponent(
                              t.tag
                            )}`}
                            className="block text-body font-semibold text-foreground"
                          >
                            {t.tag}
                          </RowLink>
                          <span className="mt-[5px] block text-label text-faint">
                            struggled in {t.problems.join(", ")} · {t.failures} of{" "}
                            {problemSummaries.length} problems
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-label tabular-nums text-alert">
                          −{duration(t.seconds)}
                          <ArrowRight aria-hidden className="h-[11px] w-[11px]" />
                        </span>
                      </div>
                    </Row>
                  ))}
                </Table>
              ) : (
                <Notice>Clean contest — no tag gave you trouble.</Notice>
              )}

              {totalWasted > 0 && failedTagShare ? (
                <div className="border-l-2 border-red-500 bg-flag-wash py-4 pl-[18px] pr-5 text-meta leading-[1.7] text-muted-foreground">
                  <b className="text-foreground">{duration(totalWasted)}</b> went to failed
                  tries, {totalWasted / contestLength < 0.01 ? "under 1" : Math.round((totalWasted / contestLength) * 100)}% of the round.{" "}
                  {failedTagShare.count === failedTagShare.of ? (
                    <>
                      All of it was on <b className="text-foreground">{failedTagShare.tag}</b>.
                    </>
                  ) : (
                    <>
                      {failedTagShare.count} of {failedTagShare.of} failed problems had the tag{" "}
                      <b className="text-foreground">{failedTagShare.tag}</b>.
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}
    </>
  );
}
