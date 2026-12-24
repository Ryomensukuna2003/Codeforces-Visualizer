"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { sameHandle, useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric, useStore } from "@/components/Providers/fetchAPI";
import { cachedGet, TTL } from "@/lib/api-cache";
import { HANDLE_RE } from "@/lib/analytics";
import { cn, reachFloor } from "@/lib/utils";
import {
  buildH2HVerdict,
  contestTimeline,
  gapSeries,
  h2hRecord,
  sharedContests,
  solveDiff,
  solvedProblems,
  tagLedger,
  timelineDuration,
  type SharedContest,
  type TagLedgerRow,
} from "@/lib/compare";
import { DeltaRow } from "@/components/dossier/RankBandChart";
import { CompareTimeline } from "@/components/dossier/CompareTimeline";
import {
  BoxTabs,
  FigCaption,
  FilterCell,
  Notice,
  PageHeader,
  Pagination,
  Row,
  RowLink,
  DataFailed,
  actionButton,
  RatingRange,
  StatStrip,
  TD,
  TH,
  THead,
  Table,
  TagList,
} from "@/components/dossier/primitives";
import { group, longDate, ratingText, shortDate, signed, withHandle } from "@/lib/dossier";

/** The three payloads a comparison needs, per handle. */
type Payloads = { info: any; subs: any; rating: any };

const CONTEST_TABS = ["Recent", "Biggest wins", "Biggest losses"] as const;
type ContestTab = (typeof CONTEST_TABS)[number];

const PER_PAGE = 50;

/**
 * Fetch one handle through the same read-through cache the rest of the app uses.
 *
 * The URLs are byte-identical to the store's, so comparing yourself against
 * someone — the common path, since the sidebar seeds this page with the handle
 * already in view — reuses the ~3 MB `user.status` payload already downloaded on
 * `/` and costs no network at all. The helper this replaces used bare axios and
 * re-downloaded everything on every comparison.
 */
async function loadHandle(handle: string): Promise<Payloads> {
  const [info, subs, rating] = await Promise.all([
    cachedGet(`https://codeforces.com/api/user.info?handles=${handle}`, TTL.profile),
    cachedGet(`https://codeforces.com/api/user.status?handle=${handle}&from=1`, TTL.profile),
    cachedGet(`https://codeforces.com/api/user.rating?handle=${handle}`, TTL.profile),
  ]);
  return { info: info.data, subs: subs.data, rating: rating.data };
}

type Problem = { text: string; kind: "input" | "bad" | "net" };

function idleText(a: string, b: string): string {
  if (!a && !b) return "Enter two handles.";
  return `Add a second handle to compare with ${a || b}.`;
}

function writeCompareUrl(a: string, b: string, onScreen: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("vs", b);
  if (onScreen && a.toLowerCase() === onScreen.toLowerCase()) url.searchParams.delete("you");
  else url.searchParams.set("you", a);
  window.history.replaceState(null, "", url);
}

function Who({ handle }: { handle: string }) {
  return (
    <span title={handle} className="inline-block max-w-[10ch] truncate align-bottom">
      {handle}
    </span>
  );
}

function validHandle(value: string | null | undefined): string {
  const v = value?.trim() ?? "";
  return HANDLE_RE.test(v) ? v : "";
}

export default function ComparePage() {
  const { username, myHandle } = useUsernameStore() as { username: string; myHandle: string };

  const [user1, setUser1] = useState("");
  const [user2, setUser2] = useState("");
  const [you, setYou] = useState<Payloads | null>(null);
  const [rival, setRival] = useState<Payloads | null>(null);
  const [isfetching, setisfetching] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [tab, setTab] = useState<ContestTab>("Recent");
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState(800);
  const [to, setTo] = useState(1100);
  const [openId, setOpenId] = useState<number | null>(null);
  const [listed, setListed] = useState<{ state: "idle" | "pending" | "failed" | "ok"; data: any[] }>({
    state: "idle",
    data: [],
  });
  const timelineCounted = React.useRef(false);
  const { contestData } = useStore() as any;

  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const persist = (useUsernameStore as any).persist;
    if (!persist || persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return persist.onFinishHydration(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (copy === "idle") return;
    const id = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(id);
  }, [copy]);

  // The sidebar's "add a rival" lands here — start from the handle already in view.
  useEffect(() => {
    if (!hydrated) return;
    setUser1((prev) => prev || myHandle || username);
    if (!sameHandle(username, myHandle) && !new URLSearchParams(window.location.search).has("vs"))
      setUser2((prev) => prev || username);
  }, [username, myHandle, hydrated]);

  const run = async (a: string, b: string, fromUrl = false) => {
    setYou(null);
    setRival(null);
    setPage(1);
    setProblem(null);
    setOpenId(null);
    timelineCounted.current = false;

    if (!a || !b) {
      setProblem({ text: idleText(a, b), kind: "input" });
      return;
    }
    // Case-insensitive: the old check let `Yzm007` against `yzm007` through and
    // rendered a perfect tie in every cell.
    if (a.toLowerCase() === b.toLowerCase()) {
      setProblem({ text: "Enter two different handles.", kind: "input" });
      return;
    }

    if (fromUrl) countMetric("compare:url");
    setisfetching(true);
    try {
      const [ya, rb] = await Promise.all([
        loadHandle(a).catch((e) => Promise.reject(Object.assign(e, { handle: a }))),
        loadHandle(b).catch((e) => Promise.reject(Object.assign(e, { handle: b }))),
      ]);
      setYou(ya);
      setRival(rb);
      const latest = sharedContests(ya.rating, rb.rating).at(-1);
      setOpenId(latest && window.matchMedia("(min-width: 768px)").matches ? latest.contestId : null);
      writeCompareUrl(a, b, username);
      countMetric("compare:completed");
    } catch (error) {
      // `cachedGet` throws `{ status, comment }`, not an axios error.
      const status = (error as any)?.status;
      const comment: string = (error as any)?.comment ?? "";
      const who = (error as any)?.handle;
      const badHandle = status === 400 || /handle|not found/i.test(comment);
      countMetric("compare:failed");
      setProblem({
        text: badHandle
          ? `Codeforces has no user named ${who}. Check the spelling.`
          : `Codeforces did not answer for ${who}. Try again in a minute.`,
        kind: badHandle ? "bad" : "net",
      });
    } finally {
      setisfetching(false);
    }
  };

  const compare = () => run(user1.trim(), user2.trim());

  const autoRan = React.useRef(false);
  useEffect(() => {
    if (autoRan.current || !hydrated) return;
    autoRan.current = true;
    const p = new URLSearchParams(window.location.search);
    const vs = validHandle(p.get("vs"));
    if (!vs) return;
    const a = validHandle(p.get("you")) || validHandle(p.get("handle")) || validHandle(myHandle) || validHandle(username);
    if (!a) return;
    setUser1(a);
    setUser2(vs);
    run(a, vs, true);
  }, [hydrated]);

  const swap = () => {
    setUser1(user2);
    setUser2(user1);
    setYou(rival);
    setRival(you);
    const a = rival?.info?.result?.[0]?.handle;
    const b = you?.info?.result?.[0]?.handle;
    if (a && b) writeCompareUrl(a, b, username);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  /* Derived ------------------------------------------------------------- */

  const profiles = useMemo(() => {
    const p = (side: Payloads | null) => side?.info?.result?.[0] ?? null;
    return { you: p(you), rival: p(rival) };
  }, [you, rival]);

  const shared = useMemo(
    () => (you && rival ? sharedContests(you.rating, rival.rating) : []),
    [you, rival]
  );
  const record = useMemo(() => h2hRecord(shared), [shared]);
  const gaps = useMemo(
    () => (you && rival ? gapSeries(you.rating, rival.rating) : []),
    [you, rival]
  );

  const gapPeak = useMemo(() => Math.max(1, ...gaps.map((g) => Math.abs(g.gap))), [gaps]);

  const gapLabel = useMemo(() => {
    if (!gaps.length) return "";
    const hi = Math.max(...gaps.map((g) => g.gap));
    const lo = Math.min(...gaps.map((g) => g.gap));
    const parts = [`Rating gap after each of ${gaps.length} contests.`];
    if (hi > 0) parts.push(`Largest lead ${signed(hi)},`);
    if (lo < 0) parts.push(`${hi > 0 ? "largest" : "Largest"} deficit ${signed(lo)},`);
    parts.push(`${hi > 0 || lo < 0 ? "today" : "Today"} ${signed(gaps[gaps.length - 1].gap)}.`);
    return parts.join(" ");
  }, [gaps]);

  const solved = useMemo(
    () => ({
      you: you ? solvedProblems(you.subs) : new Map(),
      rival: rival ? solvedProblems(rival.subs) : new Map(),
    }),
    [you, rival]
  );
  const diff = useMemo(() => solveDiff(solved.you, solved.rival), [solved]);
  const ledger = useMemo(() => tagLedger(solved.you, solved.rival), [solved]);

  // Seed the practice band from your own rating once the profiles land.
  const yourRating: number = profiles.you?.rating ?? 0;
  useEffect(() => {
    if (!yourRating) return;
    const floor = reachFloor(yourRating);
    setFrom(floor);
    setTo(floor + 300);
  }, [yourRating]);

  const inReach = useMemo(
    () => diff.onlyTheirs.filter((p) => p.rating && p.rating >= from && p.rating <= to),
    [diff, from, to]
  );

  const contestRows = useMemo(() => {
    const rows = [...shared];
    if (tab === "Recent") rows.reverse();
    else if (tab === "Biggest wins")
      rows.sort((a, b) => (b.outcome === 1 ? b.margin : 0) - (a.outcome === 1 ? a.margin : 0));
    else rows.sort((a, b) => (b.outcome === -1 ? b.margin : 0) - (a.outcome === -1 ? a.margin : 0));
    return rows.slice(0, 20);
  }, [shared, tab]);

  useEffect(() => {
    setOpenId((id) => (id !== null && contestRows.some((c) => c.contestId === id) ? id : null));
  }, [contestRows]);

  const storeList: any[] | null = Array.isArray(contestData?.result) ? contestData.result : null;
  const needsList = openId !== null && !storeList;
  useEffect(() => {
    if (!needsList || listed.state !== "idle") return;
    setListed({ state: "pending", data: [] });
    cachedGet("https://codeforces.com/api/contest.list?gym=false", TTL.contests)
      .then((r) =>
        setListed(
          Array.isArray(r.data?.result)
            ? { state: "ok", data: r.data.result }
            : { state: "failed", data: [] }
        )
      )
      .catch(() => setListed({ state: "failed", data: [] }));
  }, [needsList, listed.state]);

  const openContest = useMemo(
    () => (openId === null ? null : contestRows.find((c) => c.contestId === openId) ?? null),
    [openId, contestRows]
  );
  const openTimeline = useMemo(
    () => (openContest && you && rival ? contestTimeline(you.subs, rival.subs, openContest.contestId) : null),
    [openContest, you, rival]
  );
  const openLength = useMemo(() => {
    if (!openContest || !openTimeline) return { duration: null as number | null, known: false };
    const list: any[] | null = storeList ?? (listed.state === "ok" ? listed.data : null);
    if (list) {
      const seconds = list.find((c) => c?.id === openContest.contestId)?.durationSeconds;
      return {
        duration: timelineDuration(seconds, openTimeline.lastAt),
        known: typeof seconds === "number" && seconds > 0,
      };
    }
    if (listed.state === "failed") return { duration: timelineDuration(undefined, openTimeline.lastAt), known: false };
    return { duration: null as number | null, known: false };
  }, [openContest, openTimeline, storeList, listed]);

  const toggleTimeline = (id: number) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!timelineCounted.current) {
      timelineCounted.current = true;
      countMetric("compare:timeline");
    }
  };

  const totalPages = Math.max(1, Math.ceil(inReach.length / PER_PAGE));
  const visible = inReach.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const loaded = Boolean(profiles.you && profiles.rival);
  const mine = sameHandle(loaded ? profiles.you.handle : user1.trim(), myHandle);

  const verdict = useMemo(() => {
    if (!profiles.you || !profiles.rival) return null;
    return buildH2HVerdict({
      you: profiles.you.handle,
      rival: profiles.rival.handle,
      youRating: profiles.you.rating ?? 0,
      rivalRating: profiles.rival.rating ?? 0,
      record,
      reachCount: inReach.length,
      reachFrom: from,
      reachTo: to,
      neutral: !mine,
    });
  }, [profiles, record, inReach.length, from, to, mine]);
  const nameA = <Who handle={profiles.you?.handle ?? ""} />;
  const nameB = <Who handle={profiles.rival?.handle ?? ""} />;
  const practiceTitle = mine
    ? "What they have solved that you have not"
    : `Solved by ${profiles.rival?.handle}, not by ${profiles.you?.handle}`;
  const youLabel = mine ? "You" : nameA;
  const themLabel = mine ? "Them" : nameB;
  const handleInput =
    "min-h-[44px] w-full bg-transparent font-display text-stat font-bold text-foreground placeholder:font-normal placeholder:text-faint";

  /** One line of raw profile per side — the six mirrored bars, compressed. */
  const profileLine = (p: any, payload: Payloads | null, count: number) =>
    p ? (
      <div className="mt-2 font-mono text-meta tabular-nums text-faint">
        {p.rating ?? "unrated"}
        <span className="px-1.5">·</span>peak {p.maxRating ?? "—"}
        <span className="px-1.5">·</span>
        {group(payload?.rating?.result?.length ?? 0)} contests
        <span className="px-1.5">·</span>
        {group(count)} solved
      </div>
    ) : null;

  return (
    <>
      <PageHeader
        eyebrow="Head to head"
        title="Compare"
        intro="Two handles, head to head: who finished ahead in shared contests, how the rating gap moved, and what one has solved that the other has not."
      />

      {/* Handles -------------------------------------------------------- */}
      <div className="flex flex-col items-stretch border-b border-rule sm:flex-row">
        <div className="field-cell flex-1 border-b border-hair px-5 py-4 sm:border-b-0 sm:border-r">
          <label htmlFor="user1" className="mb-2.5 block text-label font-medium text-faint">
            {mine ? "You" : "First handle"}
          </label>
          <div className="flex items-baseline gap-3">
            <input
              id="user1"
              value={user1}
              placeholder="handle"
              onChange={(e) => setUser1(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && compare()}
              className={handleInput}
            />
            {profiles.you?.rank ? (
              <span className="shrink-0 bg-foreground px-[9px] py-[3px] text-label uppercase text-background">
                {profiles.you.rank}
              </span>
            ) : null}
          </div>
          {profileLine(profiles.you, you, diff.yours)}
        </div>

        {/* Was a decorative icon; it does the obvious thing now. */}
        <button
          type="button"
          onClick={swap}
          aria-label="Swap the two handles"
          className="flex min-h-[44px] w-full shrink-0 items-center justify-center border-hair py-3 transition-colors hover:bg-rowhover sm:w-[190px] sm:border-r sm:py-0"
        >
          <ArrowRightLeft className="h-5 w-5 text-faint" />
        </button>

        <div className="field-cell flex-1 border-t border-hair px-5 py-4 sm:border-t-0">
          <label htmlFor="user2" className="mb-2.5 block text-label font-medium text-faint">
            {mine ? "Rival" : "Second handle"}
          </label>
          <div className="flex items-baseline gap-3">
            <input
              id="user2"
              value={user2}
              placeholder="handle"
              onChange={(e) => setUser2(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && compare()}
              className={handleInput}
            />
            {profiles.rival?.rank ? (
              <span className="shrink-0 border border-rule px-[9px] py-[3px] text-label uppercase text-muted-foreground">
                {profiles.rival.rank}
              </span>
            ) : null}
          </div>
          {profileLine(profiles.rival, rival, diff.theirs)}
        </div>

        <div className="flex border-t border-hair sm:w-[190px] sm:border-l sm:border-t-0">
          <button
            type="button"
            onClick={compare}
            disabled={isfetching}
            className="min-h-[44px] w-full bg-foreground px-3.5 py-2.5 text-meta text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isfetching ? "Reading…" : "Compare"}
          </button>
        </div>
      </div>

      {!loaded ? (
        problem && problem.kind !== "input" ? (
          <DataFailed
            error={problem.kind === "bad" ? "Username is not Valid" : "network"}
            handle=""
            text={problem.text}
            onRetry={compare}
            onChangeHandle={() => document.getElementById("user2")?.focus()}
          />
        ) : problem ? (
          <div role="alert">
            <Notice>{problem.text}</Notice>
          </div>
        ) : (
          <Notice>
            {isfetching ? "Reading both histories…" : idleText(user1.trim(), user2.trim())}
          </Notice>
        )
      ) : (
        <>
          {/* The verdict — same treatment as the overview's -------------- */}
          <div className="border-b border-rule px-5 pb-7 pt-6">
            <div className="border-l-2 border-red-500 bg-background py-5 pl-6 pr-5">
              <span className="mb-3 block text-label font-medium uppercase text-alert">
                The head-to-head
              </span>
              <p className="max-w-[68ch] text-lead text-foreground [text-wrap:pretty]">
                {verdict?.map((part, i) =>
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
              <button type="button" onClick={copyLink} className={cn(actionButton, "mt-4 min-w-[120px]")}>
                {copy === "copied" ? "Link copied" : copy === "failed" ? "Copy failed" : "Copy link"}
              </button>
              <span role="status" className="sr-only">
                {copy === "copied" ? "Link copied" : copy === "failed" ? "Copy failed" : ""}
              </span>
            </div>
          </div>

          {/* The record -------------------------------------------------- */}
          <StatStrip
            items={[
              { label: "Met", value: group(record.met) },
              // A dash, not a zero: "0 ahead, 0 behind" reads as dead even, which
              // is a claim about a matchup that never happened.
              {
                label: mine ? "You ahead" : `${profiles.you.handle} ahead`,
                value: record.met ? group(record.won) : "—",
              },
              {
                label: mine ? "Behind" : `${profiles.you.handle} behind`,
                value: record.met ? group(record.lost) : "—",
                accent: record.lost > record.won,
              },
              { label: "Win rate", value: record.met ? `${record.winRate}%` : "—" },
              {
                label: "Last 10",
                value: record.form.length
                  ? `${record.form.filter(Boolean).length}–${record.form.filter((w) => !w).length}`
                  : "—",
              },
            ]}
          />

          {/* The gap over time ------------------------------------------- */}
          {gaps.length > 1 ? (
            <div className="border-b border-rule">
              <FigCaption aside={`${signed(gaps[gaps.length - 1].gap)} today`}>
                Rating gap, carried forward between contests
              </FigCaption>
              <div
                role="img"
                aria-label={gapLabel}
                className="relative"
              >
                <DeltaRow
                  data={gaps.map((g) => ({ label: shortDate(g.t), delta: g.gap }))}
                  height={140}
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-5 flex flex-col justify-between py-1 text-label text-faint"
                >
                  <span>{signed(gapPeak)}</span>
                  <span>0</span>
                  <span>{signed(-gapPeak)}</span>
                </div>
              </div>
            </div>
          ) : null}

          {/* Shared contests --------------------------------------------- */}
          <div className="flex flex-wrap items-stretch border-b border-rule">
            <FigCaption
              className="flex-1 border-b-0"
              aside={
                record.met > 20
                  ? `margin = worse rank ÷ better rank · showing 20 of ${group(record.met)}`
                  : "margin = worse rank ÷ better rank"
              }
            >
              {mine ? "Contests you both entered" : "Contests both entered"}
            </FigCaption>
            {record.met ? (
              <div className="flex items-center py-2 pr-5">
                <BoxTabs options={CONTEST_TABS} value={tab} onChange={setTab} />
              </div>
            ) : null}
          </div>

          {record.met ? (
            <>
              <Table label={mine ? "Contests you both entered" : "Contests both entered"}>
                <THead>
                  <TH first className="max-sm:hidden">Contest</TH>
                  <TH className="w-[96px] max-sm:hidden">{youLabel}</TH>
                  <TH className="w-[96px] max-sm:hidden">{themLabel}</TH>
                  <TH className="w-[64px] max-sm:hidden lg:w-[160px]">Margin</TH>
                  <TH className="w-[104px] max-sm:hidden">
                    <span className="sr-only">Timeline</span>
                  </TH>
                </THead>
                {contestRows.map((c) => (
                  <React.Fragment key={c.contestId}>
                    <ContestRow c={c} you={youLabel} rival={themLabel} open={openId === c.contestId} onToggle={() => toggleTimeline(c.contestId)} />
                    {openContest?.contestId === c.contestId && openTimeline ? (
                      <div role="row">
                        <div role="cell">
                          <CompareTimeline
                            contest={c}
                            you={profiles.you.handle}
                            rival={profiles.rival.handle}
                            timeline={openTimeline}
                            duration={openLength.duration}
                            durationKnown={openLength.known}
                            analysisHref={withHandle(`/analysis?contest=${c.contestId}`, profiles.you.handle)}
                          />
                        </div>
                      </div>
                    ) : null}
                  </React.Fragment>
                ))}
              </Table>
            </>
          ) : (
            <Notice>
              {!you?.rating?.result?.length
                ? `${profiles.you?.handle} has no rated contests yet, so there is no shared round to compare.`
                : !rival?.rating?.result?.length
                  ? `${profiles.rival?.handle} has no rated contests yet, so there is no shared round to compare.`
                  : `${profiles.you?.handle} and ${profiles.rival?.handle} have no rated contest in common.`}
            </Notice>
          )}

          {/* Tag ledger --------------------------------------------------- */}
          {ledger.length >= 3 ? (
            <>
              <FigCaption aside={mine ? "problems only one of you has solved" : "problems only one of the two has solved"}>By topic</FigCaption>
              <Table label={mine ? "Problems only one of you has solved, by topic" : "Problems only one of the two has solved, by topic"}>
                <THead>
                  <TH first>Tag</TH>
                  <TH className="w-[64px] text-center sm:w-[86px]">{mine ? "Only you" : <>Only {nameA}</>}</TH>
                  <TH className="hidden w-[160px] sm:flex">
                    <span className="sr-only">Balance</span>
                  </TH>
                  <TH className="w-[64px] text-center sm:w-[96px]">{mine ? "Only them" : <>Only {nameB}</>}</TH>
                  <TH className="hidden w-[70px] sm:flex">Both</TH>
                </THead>
                {ledger.map((r) => (
                  <TagRow key={r.tag} row={r} />
                ))}
              </Table>
            </>
          ) : null}

          {/* Practice list ------------------------------------------------ */}
          <FigCaption aside={`${group(inReach.length)} in range · unrated problems excluded`}>
            {practiceTitle}
          </FigCaption>
          <div className="flex flex-wrap border-b border-rule">
            <FilterCell stacked>
              <RatingRange
                from={from}
                to={to}
                onFrom={(n) => {
                  setFrom(n);
                  setPage(1);
                }}
                onTo={(n) => {
                  setTo(n);
                  setPage(1);
                }}
              />
            </FilterCell>
            <FilterCell stacked>
              <span className="text-faint">
                {mine ? "newest of their solves first" : `newest solves by ${profiles.rival?.handle} first`}
              </span>
            </FilterCell>
          </div>

          {visible.length ? (
            <>
              <Table label={practiceTitle}>
              <THead>
                <TH first>Problem</TH>
                <TH className="w-[56px]">Rating</TH>
                <TH className="hidden w-[110px] sm:flex">
                  {mine ? "They solved" : <>{nameB} solved</>}
                </TH>
              </THead>
              {visible.map((p) => (
                <Row key={p.key}>
                  <TD first className="gap-3 py-3">
                    <RowLink
                      external
                      href={
                        p.contestId && p.index
                          ? `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`
                          : "https://codeforces.com/problemset"
                      }
                      className="min-w-0 flex-1 truncate text-body text-foreground"
                    >
                      {p.contestId}
                      {p.index}. {p.name}
                    </RowLink>
                    <TagList tags={p.tags} className="max-sm:hidden" />
                  </TD>
                  <TD className={cn("w-[56px] font-mono tabular-nums", ratingText(p.rating))}>
                    <span className="text-meta">{p.rating ?? "—"}</span>
                  </TD>
                  <TD className="hidden w-[110px] font-mono text-meta tabular-nums text-faint sm:flex">
                    {p.solvedAt ? shortDate(p.solvedAt) : "—"}
                  </TD>
                </Row>
              ))}
              </Table>
              <Pagination page={page} totalPages={totalPages} onPage={setPage} />
            </>
          ) : (
            <Notice>
              {diff.onlyTheirs.length
                ? `Nothing between ${from} and ${to}. Widen the range.`
                : mine
                  ? "Nothing here they have solved that you have not."
                  : `Nothing here ${profiles.rival?.handle} has solved that ${profiles.you?.handle} has not.`}
            </Notice>
          )}
        </>
      )}
    </>
  );
}

/* Rows --------------------------------------------------------------------- */

function ContestRow({
  c,
  you,
  rival,
  open,
  onToggle,
}: {
  c: SharedContest;
  you: React.ReactNode;
  rival: React.ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const won = c.outcome === 1;
  const drawn = c.outcome === 0;
  // log10 over four decades: 264x fills about 60 % and 4601x about 92 % of the half track.
  const width = Math.min(1, Math.log10(c.margin) / 4) * 50;

  return (
    <Row
      className={cn(
        "max-sm:grid max-sm:grid-cols-[1fr_auto_auto_auto] max-sm:gap-x-3 max-sm:px-5 max-sm:py-3",
        !won && !drawn && "bg-flag"
      )}
    >
      <TD
        first
        className="min-w-0 flex-col items-start justify-center py-3 max-sm:col-span-4 max-sm:px-0 max-sm:py-0"
      >
        <a
          href={`https://codeforces.com/contest/${c.contestId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="relative z-10 w-full text-body text-foreground hover:underline max-sm:line-clamp-2 max-sm:whitespace-normal sm:truncate"
        >
          {c.contestName}
          <span className="sr-only">, opens Codeforces</span>
        </a>
        <span className="mt-[5px] text-label text-faint max-sm:hidden">
          {longDate(c.ratingUpdateTimeSeconds)}
        </span>
      </TD>
      <TD className="justify-start px-0 text-label text-faint sm:hidden">
        {longDate(c.ratingUpdateTimeSeconds)}
      </TD>
      <TD
        className={cn(
          "font-mono text-meta tabular-nums max-sm:px-0 sm:w-[96px]",
          won ? "font-semibold text-foreground" : "text-muted-foreground"
        )}
      >
        <span className="mr-1 font-sans text-label font-normal text-faint sm:hidden">{you}</span>#
        {group(c.youRank)}
      </TD>
      <TD
        className={cn(
          "font-mono text-meta tabular-nums max-sm:px-0 sm:w-[96px]",
          !won && !drawn ? "font-semibold text-alert" : "text-muted-foreground"
        )}
      >
        <span className="mr-1 font-sans text-label font-normal text-faint sm:hidden">{rival}</span>#
        {group(c.rivalRank)}
      </TD>
      <TD className="gap-3 max-sm:px-0 sm:w-[64px] lg:w-[160px]">
        <div className="relative hidden h-1.5 flex-1 bg-track lg:block">
          {!drawn ? (
            <div
              className={cn("absolute inset-y-0", won ? "bg-foreground" : "bg-red-500")}
              style={{ left: won ? "50%" : `${50 - width}%`, width: `${width}%` }}
            />
          ) : null}
        </div>
        <span
          className={cn(
            "w-11 shrink-0 text-right font-mono text-meta tabular-nums",
            drawn ? "text-faint" : won ? "text-foreground" : "text-alert"
          )}
        >
          {drawn ? "tie" : `${c.margin < 10 ? c.margin.toFixed(1) : Math.round(c.margin)}×`}
        </span>
      </TD>
      <TD className="relative z-10 max-sm:col-span-4 max-sm:justify-start max-sm:px-0 sm:w-[104px]">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`tl-${c.contestId}`}
          className="border border-field px-2.5 py-1.5 text-meta text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground aria-expanded:bg-foreground aria-expanded:text-background max-md:min-h-[44px]"
        >
          Timeline<span className="sr-only"> of {c.contestName}</span>
        </button>
      </TD>
    </Row>
  );
}

function TagRow({ row }: { row: TagLedgerRow }) {
  const peak = Math.max(row.onlyYours, row.onlyTheirs, 1);
  const yoursW = (row.onlyYours / peak) * 50;
  const theirsW = (row.onlyTheirs / peak) * 50;
  const behind = row.onlyTheirs > row.onlyYours;

  return (
    <Row className="items-center">
      <TD first className="py-3">
        <span className="truncate text-body text-foreground">{row.tag}</span>
      </TD>
      <TD
        className={cn(
          "w-[64px] font-mono text-meta tabular-nums sm:w-[86px]",
          behind ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {group(row.onlyYours)}
      </TD>
      <TD className="hidden w-[160px] sm:flex">
        <div className="relative h-1.5 flex-1 bg-track">
          <div
            className="absolute inset-y-0 bg-muted-foreground"
            style={{ left: `${50 - yoursW}%`, width: `${yoursW}%` }}
          />
          <div
            className="absolute inset-y-0 bg-foreground"
            style={{ left: "50%", width: `${theirsW}%` }}
          />
          <div className="absolute -bottom-0.5 -top-0.5 left-1/2 w-px bg-rule" />
        </div>
      </TD>
      <TD
        className={cn(
          "w-[64px] font-mono text-meta tabular-nums sm:w-[96px]",
          behind ? "font-semibold text-foreground" : "text-muted-foreground"
        )}
      >
        {group(row.onlyTheirs)}
      </TD>
      <TD className="hidden w-[70px] font-mono text-meta tabular-nums text-faint sm:flex">
        {group(row.both)}
      </TD>
    </Row>
  );
}
