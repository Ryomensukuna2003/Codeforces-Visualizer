"use client";

import * as React from "react";
import { useState, useEffect, useMemo, startTransition } from "react";
import { sameHandle, useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric, postQuietly, useStore, type PartError } from "./Providers/fetchAPI";
import Skeleton_Fragment, { Bar, StatValuePlaceholder, VERDICT_BOX } from "./skeleton-components";
import { CompetitiveProgrammingQuotes } from "./CP-Quotes";
import { ImprovementSuggestion } from "./ImprovementSuggestion";
import { RankBandChart } from "./dossier/RankBandChart";
import { SinceStrip } from "./dossier/SinceStrip";
import { StandParameters } from "./dossier/StandParameters";
import { actionButton, DataFailed, FigCaption, Label, PartFailed, StatStrip } from "./dossier/primitives";
import { buildStandRadarData } from "@/lib/stand-radar-metrics";
import { group, shortDate, signed } from "@/lib/dossier";
import Link from "next/link";
import { buildVerdict, cn, deltaLast30d, submissionSummary, weakTags } from "@/lib/utils";

import {
  UserInfo,
  Rating,
  ProblemRatingDistribution,
  TagStatistics as TagStatisticsType,
} from "@/app/types";

import {
  processRatings,
  processBarGraphData,
  processSubmissions,
  processRatingGraph,
  processRatingFreqGraph,
  getUpcomingContests,
} from "../lib/utils";

/** "updated 2 min ago" in the masthead eyebrow. */
function sinceLabel(fetchedAt: number | null, now: number | null): string {
  if (!fetchedAt || now === null) return "live";
  const mins = Math.floor((now - fetchedAt) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

const SUBMISSION_METRICS = ["Accuracy", "Range", "Power", "Speed"];
const RATING_METRICS = ["Durability", "Potential"];

export function CodeforcesVisualizerComponent() {
  const { username, myHandle, setAttempted, UsernamePopupisopen, setUsernamePopupisopen } =
    useUsernameStore() as unknown as {
      username: string;
      myHandle: string;
      setAttempted: (attempted: string[]) => void;
      UsernamePopupisopen: boolean;
      setUsernamePopupisopen: (isOpen: boolean) => void;
    };
  const mine = sameHandle(username, myHandle);
  const [questions, setquestions] = useState(0);
  const [total_Solved, setTotalSolved] = useState(0);
  const [LineGraphData, setLineGraphData] = useState<Rating[]>([]);
  const [barGraphData, setBarGraphData] = useState<ProblemRatingDistribution[]>([]);
  const [contestsParticipated, setcontestsParticipated] = useState<number>(0);
  const [bestRank, setbestRank] = useState<number>(Number.MAX_SAFE_INTEGER);
  const [worstRank, setworstRank] = useState<number>(0);
  const [averageRatingChange, setaverageRatingChange] = useState<number>(0);
  const [bestRatingChange, setbestRatingChange] = useState<number>(0);
  const [worstRatingChange, setworstRatingChange] = useState<number>(0);
  const [TotalAcceptedProblems, setTotalAcceptedProblems] = useState<number>(0);
  const [averageAcceptedProblemRating, setaverageAcceptedProblemRating] = useState<number>(0);
  const [TagStatistics, setTagStatistics] = useState<TagStatisticsType[]>([]);
  // The store object each half of the derived state was computed from. Compared
  // by identity, so a number of the previous handle (or of the previous
  // refresh) can never be read as the current one.
  const [parsedRating, setParsedRating] = useState<unknown>(null);
  const [parsedSubs, setParsedSubs] = useState<unknown>(null);
  const [parseFailedRating, setParseFailedRating] = useState<unknown>(null);
  const [parseFailedSubs, setParseFailedSubs] = useState<unknown>(null);

  const {
    userInfoData,
    allSubmissionsData,
    allRating,
    contestData,
    partError,
    fetchedAt,
    isLoading,
    fetchData,
  } = useStore() as unknown as {
    userInfoData: any;
    allSubmissionsData: any;
    allRating: any;
    contestData: any;
    partError: PartError;
    fetchedAt: number | null;
    isLoading: boolean;
    fetchData: (username: string, force?: boolean) => void;
  };

  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const profile = userInfoData?.result?.[0] as UserInfo | undefined;
  const profileHandle = profile?.handle;
  const storeError = typeof userInfoData === "string";
  const unrated = !!profile && profile.rating === undefined;
  const ratingReady = !!allRating?.result && parsedRating === allRating;
  const subsReady = !!allSubmissionsData?.result && parsedSubs === allSubmissionsData;
  const subsFailed =
    (!!partError.status && !allSubmissionsData?.result) ||
    (!!allSubmissionsData?.result && parseFailedSubs === allSubmissionsData);
  const ratingFailed =
    (!!partError.rating && !allRating?.result) ||
    (!!allRating?.result && parseFailedRating === allRating);
  const contestsFailed = !!partError.contests && !contestData?.result;

  useEffect(() => {
    if (profileHandle) return;
    setParsedRating(null);
    setParsedSubs(null);
    setParseFailedRating(null);
    setParseFailedSubs(null);
    setcontestsParticipated(0);
    setbestRank(Number.MAX_SAFE_INTEGER);
    setworstRank(0);
    setaverageRatingChange(0);
    setbestRatingChange(0);
    setworstRatingChange(0);
    setLineGraphData([]);
    setquestions(0);
    setTotalSolved(0);
    setTotalAcceptedProblems(0);
    setaverageAcceptedProblemRating(0);
    setTagStatistics([]);
    setBarGraphData([]);
  }, [profileHandle]);

  // Each parse sets all of its state in one synchronous block, and marks the
  // store object it read in that same block, so the mark and the numbers are
  // always committed together.
  useEffect(() => {
    if (!profileHandle || !allRating?.result) return;
    startTransition(() => {
      try {
        const ratingArr: Rating[] = [];
        setcontestsParticipated(allRating.result.length);
        processRatings(
          allRating,
          setbestRatingChange,
          setworstRatingChange,
          setbestRank,
          setworstRank,
          setaverageRatingChange
        );
        processRatingGraph(allRating, ratingArr);
        setLineGraphData(ratingArr);
        setParsedRating(allRating);
      } catch (error) {
        console.error("Error parsing Codeforces rating history:", error);
        setParseFailedRating(allRating);
      }
    });
  }, [allRating, profileHandle]);

  useEffect(() => {
    if (!profileHandle || !allSubmissionsData?.result) return;
    startTransition(() => {
      try {
        const uniqueProblems = new Set<string>();
        const ratingFreqMap = new Map<number, number>();
        const ratingFreq: ProblemRatingDistribution[] = [];

        setTotalAcceptedProblems(0);
        processSubmissions(
          allSubmissionsData,
          setTagStatistics,
          setTotalAcceptedProblems,
          uniqueProblems,
          ratingFreqMap
        );
        processRatingFreqGraph(ratingFreqMap, ratingFreq);
        // Fed the array just built, not the `barGraphData` state, which is still
        // the previous handle's distribution at this point — or empty on the first
        // parse, which made the average 0 for the whole session.
        processBarGraphData(ratingFreq, setaverageAcceptedProblemRating);

        setTotalSolved(uniqueProblems.size);
        setAttempted(Array.from(uniqueProblems));
        setBarGraphData(ratingFreq);
        setquestions(allSubmissionsData.result.length);
        setParsedSubs(allSubmissionsData);
      } catch (error) {
        console.error("Error parsing Codeforces submissions:", error);
        setParseFailedSubs(allSubmissionsData);
      }
    });
  }, [allSubmissionsData, profileHandle]);

  const upcomingContests = useMemo(
    () =>
      contestData?.result
        ? getUpcomingContests(contestData, Math.floor(Date.now() / 1000))
        : null,
    [contestData]
  );

  const userData = {
    handle: profile?.handle || "USER",
    rating: profile?.rating ?? 0,
    maxRating: profile?.maxRating ?? 0,
    rank: profile?.rank ?? "unranked",
    maxRank: profile?.maxRank ?? "unranked",
    contribution: profile?.contribution ?? 0,
    friendOfCount: profile?.friendOfCount ?? 0,
    lastOnlineTimeSeconds: profile?.lastOnlineTimeSeconds ?? 0,
    registrationTimeSeconds: profile?.registrationTimeSeconds ?? 0,
    avatar: profile?.titlePhoto,
    problemRatingDistribution: barGraphData,
    contestsParticipated,
    bestRank,
    worstRank,
    topSolvedTags: TagStatistics,
    recentContests: contestsParticipated,
    averageRatingChange,
    bestRatingChange,
    worstRatingChange,
    totalAcceptedProblems: TotalAcceptedProblems,
    averageAcceptedProblemRating,
  };

  const problemStats = { total: questions, solved: total_Solved, attempted: total_Solved };

  const summary = useMemo(() => submissionSummary(allSubmissionsData), [allSubmissionsData]);
  const delta30 = useMemo(() => deltaLast30d(allRating), [allRating]);
  // Weakest topic by AC rate, over tags with enough attempts to mean anything.
  // Reads the submission history already in the store, so this costs no fetch.
  const weakest = useMemo(
    () => (allSubmissionsData?.result ? weakTags(allSubmissionsData)[0] ?? null : null),
    [allSubmissionsData]
  );

  const verdict = useMemo(
    () =>
      allSubmissionsData?.result && allRating?.result
        ? buildVerdict(allSubmissionsData, allRating, userData.rating)
        : null,
    [allSubmissionsData, allRating, userData.rating]
  );
  const curve = useMemo(
    () =>
      (allRating?.result ?? [])
        .slice()
        .sort((a: any, b: any) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds)
        .map((r: any) => ({
          label: shortDate(r.ratingUpdateTimeSeconds),
          rating: r.newRating,
        })),
    [allRating]
  );
  const stand = useMemo(
    () =>
      buildStandRadarData({
        submissions: allSubmissionsData?.result ?? [],
        tagStatistics: TagStatistics,
        contestsParticipated,
        averageAcceptedProblemRating,
        userRating: userData.rating,
        registrationTimeSeconds: userData.registrationTimeSeconds,
        ratingHistory: LineGraphData,
      }),
    [
      allSubmissionsData,
      TagStatistics,
      contestsParticipated,
      averageAcceptedProblemRating,
      userData.rating,
      userData.registrationTimeSeconds,
      LineGraphData,
    ]
  );
  const standLoading = [
    ...(subsReady || subsFailed ? [] : SUBMISSION_METRICS),
    ...(ratingReady || ratingFailed ? [] : RATING_METRICS),
  ];
  const standShown = useMemo(() => {
    const failedMetrics = [
      ...(subsFailed ? SUBMISSION_METRICS : []),
      ...(ratingFailed ? RATING_METRICS : []),
    ];
    return failedMetrics.length
      ? stand.map((r) => (failedMetrics.includes(r.metric) ? { ...r, value: null } : r))
      : stand;
  }, [stand, subsFailed, ratingFailed]);
  const blank = (failed: boolean) => (failed ? "—" : <StatValuePlaceholder />);

  // Record one snapshot per handle per day, from the numbers actually on screen
  // rather than from mid-parse locals — what gets stored is then exactly what
  // the user was shown. Fire-and-forget: the endpoint upserts, and analytics
  // must never be able to fail the page. The store's parts arrive one by one
  // and the derived state is set a render after them, so every condition below
  // is needed.
  const snapshotSent = React.useRef<string | null>(null);
  const snapshotReady =
    !isLoading &&
    !!profile &&
    !unrated &&
    !!contestData?.result &&
    subsReady &&
    ratingReady;

  useEffect(() => {
    if (!snapshotReady || !profile) return;
    const key = `${profile.handle}|${fetchedAt}`;
    if (snapshotSent.current === key) return;
    snapshotSent.current = key;

    const byMetric = Object.fromEntries(stand.map((r) => [r.metric, r.value]));
    postQuietly("/api/snapshot", {
      handle: profile.handle,
      rating: profile.rating ?? null,
      maxRating: profile.maxRating ?? null,
      rank: profile.rank ?? null,
      maxRank: profile.maxRank ?? null,
      solved: total_Solved,
      submissions: questions,
      acRate: summary.acRate,
      avgSolvedRating: averageAcceptedProblemRating,
      contests: contestsParticipated,
      bestRank,
      worstRank,
      avgRatingChange: averageRatingChange,
      bestRatingChange,
      worstRatingChange,
      accuracy: byMetric.Accuracy,
      range: byMetric.Range,
      power: byMetric.Power,
      speed: byMetric.Speed,
      durability: byMetric.Durability,
      potential: byMetric.Potential ?? null,
      tagCounts: Object.fromEntries(TagStatistics.map((t) => [t.tag, t.count])),
    });
  }, [
    snapshotReady,
    fetchedAt,
    profile,
    total_Solved,
    questions,
    summary.acRate,
    averageAcceptedProblemRating,
    contestsParticipated,
    bestRank,
    worstRank,
    averageRatingChange,
    bestRatingChange,
    worstRatingChange,
    stand,
    TagStatistics,
  ]);

  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(id);
  }, [copied]);
  const copyLink = async () => {
    if (!profile) return;
    const url = `${location.origin}/u/${profile.handle}`;
    try {
      if (typeof navigator.share === "function" && window.matchMedia("(max-width: 767px)").matches) {
        await navigator.share({ title: `${profile.handle} on CF Stats`, url });
        countMetric("share:copied");
        return;
      }
      await navigator.clipboard.writeText(url);
      countMetric("share:copied");
      setCopied("copied");
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setCopied("failed");
      window.prompt("Copy this link", url);
    }
  };

  const control = cn(
    actionButton,
    "inline-flex h-11 items-center justify-center py-0 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground md:h-10"
  );

  // A failed fetch parks a string in the store. Without this the page fell
  // through and rendered a complete dossier for a placeholder handle called
  // "USER" — rank "unranked", 0 / peak 0, and a verdict in the red block.
  if (storeError && !isLoading) {
    return (
      <>
        <div className="border-b border-rule px-5 pb-7 pt-8">
          <Label caps className="mb-4 block">
            Codeforces dossier
          </Label>
          <h1 className="break-words font-display text-title font-bold text-foreground max-sm:leading-[1.12] [text-wrap:balance] sm:text-display">
            {username}
          </h1>
        </div>
        <DataFailed
          error={userInfoData}
          handle={username}
          onRetry={() => fetchData(username, true)}
          onChangeHandle={() => setUsernamePopupisopen(true)}
        />
      </>
    );
  }

  const who = profile?.handle ?? username;
  const done = subsReady && !isLoading;

  return (
    <>
      {/* One live region for the whole load, not one per part. */}
      <div role="status" aria-live="polite" className="sr-only">
        {done
          ? `${who}'s dossier is ready.`
          : subsFailed && !isLoading
          ? "Submissions did not load."
          : `Reading ${who ? `${who}'s` : "the"} Codeforces history…`}
      </div>

      {!profile ? (
        <Skeleton_Fragment
          verdict={UsernamePopupisopen ? undefined : <CompetitiveProgrammingQuotes />}
        />
      ) : (
        <>
          {/* Masthead --------------------------------------------------- */}
          <div className="border-b border-rule px-5 pb-7 pt-8">
            {/* Responses are cached for five minutes, so the timestamp doubles as
                the way out of stale data. */}
            <div className="mb-4 text-label">
              <Label caps>
                Codeforces dossier ·{" "}
                {subsFailed && !isLoading
                  ? "submissions did not load"
                  : !subsReady
                  ? "reading submissions…"
                  : isLoading
                  ? "refreshing…"
                  : `updated ${sinceLabel(fetchedAt, now)}`}
              </Label>
              <span role="status" className="sr-only">
                {copied === "copied" ? "Link copied" : copied === "failed" ? "Copy failed" : ""}
              </span>
            </div>
            <h1 className="break-words font-display text-title font-bold text-foreground max-sm:leading-[1.12] [text-wrap:balance] sm:text-display">
              {userData.handle}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="bg-foreground px-2.5 py-1 text-label font-medium uppercase text-background">
                {unrated ? "unrated" : userData.rank}
              </span>
              <span className="font-mono text-meta tabular-nums text-muted-foreground">
                {unrated ? (
                  "no rating yet"
                ) : (
                  <>
                    {userData.rating}
                    <span className="text-faint"> / peak {userData.maxRating}</span>
                  </>
                )}
              </span>
              {unrated ? null : ratingReady ? (
                <span className="font-mono text-meta tabular-nums text-foreground">
                  {delta30 === null ? "—" : signed(delta30)}{" "}
                  <span className="font-sans text-faint">last 30d</span>
                </span>
              ) : ratingFailed ? (
                <span className="font-mono text-meta text-faint">—</span>
              ) : (
                <Bar className="h-4 w-24" />
              )}
              <div className="flex gap-2 max-sm:basis-full sm:ml-auto">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => fetchData(username, true)}
                  title="Refetch from Codeforces"
                  className={control}
                >
                  Refresh
                </button>
                {unrated ? null : (
                  <button
                    type="button"
                    disabled={!subsReady || isLoading}
                    onClick={copyLink}
                    className={cn(control, "min-w-[11ch]")}
                  >
                    {copied === "copied" ? "Link copied" : copied === "failed" ? "Copy failed" : "Copy link"}
                  </button>
                )}
              </div>
            </div>

            {/* The verdict — the page's one loud element. The sentence is set in
                the text face; the damning figures switch to the display cut at
                the same size, so the numbers speak in a different voice from
                the prose. */}
            <div
              className={cn(
                "mt-7 border-l-2 bg-background py-5 pl-6 pr-5",
                subsReady && verdict ? "border-red-500" : "border-hair"
              )}
            >
              <div className={VERDICT_BOX}>
                {subsReady && verdict ? (
                  <>
                    <Label caps className="mb-3 block text-alert">
                      The verdict
                    </Label>
                    <p className="max-w-[68ch] text-lead text-foreground [text-wrap:pretty]">
                      {verdict.map((part, i) =>
                        part.bold ? (
                          <span
                            key={i}
                            className={cn(
                              "font-display font-bold tabular-nums",
                              part.accent ? "text-alert" : "text-foreground"
                            )}
                          >
                            {part.text}
                          </span>
                        ) : (
                          <React.Fragment key={i}>{part.text}</React.Fragment>
                        )
                      )}
                    </p>
                  </>
                ) : subsFailed ? (
                  <PartFailed
                    text="Submissions did not load. The numbers that need them are blank."
                    className="flex flex-col items-start gap-3 text-body text-muted-foreground"
                  />
                ) : ratingFailed ? (
                  <p className="text-body text-muted-foreground">Needs {mine ? "your" : "a"} rating history.</p>
                ) : (
                  <CompetitiveProgrammingQuotes />
                )}
              </div>

              {/* The verdict names a weakness and then left you to find it
                  yourself. `weakTags` reads the submissions already in the
                  store — no new fetch, and specifically not the 5 MB problemset,
                  which `/` has never downloaded. The row is always reserved. */}
              <div className="mt-4 min-h-[44px] md:min-h-4">
                {subsFailed ? null : !subsReady ? (
                  <Bar className="h-3 w-56" />
                ) : weakest ? (
                  <Link
                    href={`/problems?tag=${encodeURIComponent(weakest.tag)}`}
                    className="group inline-flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-meta max-md:min-h-[44px] max-md:items-center"
                  >
                    <Label caps>Weakest</Label>
                    <span className="font-display font-bold text-foreground underline-offset-4 group-hover:underline">
                      {weakest.tag}
                    </span>
                    <span className="font-mono tabular-nums text-faint">
                      {weakest.rate}% AC over {weakest.attempts}{" "}
                      <span className="whitespace-nowrap">
                        attempts{" "}
                        <span
                          aria-hidden
                          className="inline-block transition-transform group-hover:translate-x-0.5"
                        >
                          →
                        </span>
                      </span>
                    </span>
                  </Link>
                ) : null}
              </div>
            </div>
          </div>

          <SinceStrip
            handle={username}
            rating={userData.rating}
            subs={subsReady ? allSubmissionsData.result : null}
            ratings={ratingReady ? allRating.result : null}
            nowMs={now}
            failed={subsFailed}
            mine={mine}
          />

          {/* Stat strip ------------------------------------------------- */}
          <StatStrip
            items={[
              {
                label: "Solved, all time",
                value: subsReady ? group(problemStats.solved) : blank(subsFailed),
              },
              {
                label: "Submissions",
                value: subsReady ? group(problemStats.total) : blank(subsFailed),
              },
              {
                label: "AC rate",
                value: subsReady ? `${summary.acRate}%` : blank(subsFailed),
              },
              {
                label: "Best rank",
                value: !ratingReady ? (
                  blank(ratingFailed)
                ) : bestRank === Number.MAX_SAFE_INTEGER ? (
                  "—"
                ) : (
                  group(bestRank)
                ),
              },
              {
                label: "Avg change",
                value: !ratingReady ? (
                  blank(ratingFailed)
                ) : unrated ? (
                  "—"
                ) : (
                  signed(Math.round(averageRatingChange))
                ),
              },
            ]}
          />

          {/* Rating curve + stand meters -------------------------------- */}
          <div className="flex flex-col border-b border-rule [contain-intrinsic-block-size:auto_710px] [content-visibility:auto] xl:flex-row xl:items-stretch xl:[contain-intrinsic-block-size:auto_390px]">
            {/* The chart fills whatever height the Stand panel beside it settles
                on, so the two columns end on the same rule instead of leaving a
                dead band under a fixed-height plot. */}
            <div className="flex min-w-0 flex-1 flex-col xl:border-r xl:border-rule">
              <FigCaption
                aside={
                  ratingReady ? (
                    `${contestsParticipated} rated contests`
                  ) : ratingFailed ? (
                    "—"
                  ) : (
                    <Bar className="h-3 w-24" />
                  )
                }
              >
                Rating against the rank ceiling
              </FigCaption>
              {ratingReady ? (
                <RankBandChart
                  data={curve}
                  series={[{ key: "rating", label: "rating" }]}
                  className="min-h-[280px] flex-1"
                />
              ) : ratingFailed ? (
                <div className="flex min-h-[280px] flex-1 items-center justify-center px-5 text-center text-body text-muted-foreground">
                  <PartFailed text="Rating history did not load." />
                </div>
              ) : (
                <Bar className="min-h-[280px] flex-1" />
              )}
            </div>
            <div className="shrink-0 border-t border-rule xl:w-[392px] xl:border-t-0">
              <FigCaption aside={mine ? "0 to 100, from your submissions and contests" : "0 to 100, from submissions and contests"}>
                Stand parameters
              </FigCaption>
              <StandParameters
                data={standShown}
                contests={upcomingContests}
                loading={standLoading}
                contestsFailed={contestsFailed}
              />
            </div>
          </div>

          {/* Coach ------------------------------------------------------ */}
          {unrated ? null : (
            <div className="[contain-intrinsic-block-size:auto_150px] [content-visibility:auto]">
              <ImprovementSuggestion
                userData={userData}
                problemStats={problemStats}
                ready={subsReady}
                submissionsFailed={subsFailed}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
