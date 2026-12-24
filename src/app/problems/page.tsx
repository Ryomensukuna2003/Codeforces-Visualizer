"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric, useStore } from "@/components/Providers/fetchAPI";
import { Problem, ProblemStatistics, CombinedData } from "@/app/types";
import { ScrollStrip } from "@/components/dossier/ScrollStrip";
import {
  DataFailed,
  FigCaption,
  FilterCell,
  Label,
  Notice,
  PageHeader,
  Pagination,
  RatingRange,
  PartFailed,
  Row,
  RowLink,
  TD,
  TH,
  THead,
  Table,
  TagList,
  actionButton,
} from "@/components/dossier/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { eyebrowFor, group, ladderWindow, ratingText, rungBarHeight, wallFor } from "@/lib/dossier";
import { TTL, getJson } from "@/lib/api-cache";
import { isRecommended, rungCoverage, solvedKeys, weakTags } from "@/lib/utils";
import { cn } from "@/lib/utils";

const PER_PAGE = 100;
const NEEDS_SUBMISSIONS = "Needs your submissions.";
const CHIP_COUNT = 4;
const RUNG_COUNT = 13;
const PLACEHOLDER_RUNGS = Array.from({ length: RUNG_COUNT }, (_, i) => i);

export default function ProblemsPage() {
  const [problems, setProblems] = useState<CombinedData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [initialRating, setInitialFilter] = useState(800);
  const [endingFilter, setEndingFilter] = useState(3500);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  // Seeded from `?tag=` so the verdict on `/` can hand this page a topic and
  // have it open already filtered. Lazy initialiser rather than an effect: an
  // effect would render the unfiltered list first and then visibly reflow.
  // `window.location`, not `useSearchParams` — that hook forces a Suspense
  // boundary in a client page and fails the prerender.
  const [activeTags, setActiveTags] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    const tag = new URLSearchParams(window.location.search).get("tag")?.trim();
    return tag ? [tag] : [];
  });
  const [unsolvedOnly, setUnsolvedOnly] = useState(false);
  const [recommended, setRecommended] = useState(false);
  const [page, setPage] = useState(1);
  const [tagsSeeded, setTagsSeeded] = useState(activeTags.length > 0);

  const { Attempted, username, setUsernamePopupisopen } = useUsernameStore() as unknown as {
    Attempted: string[];
    username: string;
    setUsernamePopupisopen: (open: boolean) => void;
  };
  const { allSubmissionsData, userInfoData, partError } = useStore() as any;
  // Bumped by the retry button. `load` lives inside the effect, so re-running the
  // effect is the only way to call it again.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        // ~5 MB, and it only changes when a round is archived — cache for a day.
        const data = await getJson(
          "https://codeforces.com/api/problemset.problems",
          TTL.problemset,
          // A retry has to skip the 24h cached copy, or it replays the same
          // failure-free stale response and looks like it did nothing.
          reloadKey > 0
        );
        if (data.status !== "OK") throw new Error("Failed to fetch problems");

        const stats = new Map<string, number>();
        for (const s of data.result.problemStatistics as ProblemStatistics[]) {
          stats.set(`${s.contestId}${s.index}`, s.solvedCount);
        }
        const combined: CombinedData[] = (data.result.problems as Problem[])
          .filter((p) => stats.has(`${p.contestId}${p.index}`))
          .map((p) => ({ ...p, solvedCount: stats.get(`${p.contestId}${p.index}`)! }));

        if (!cancelled) setProblems(combined);
      } catch {
        if (!cancelled) {
          setError("Problemset did not load");
          countMetric("problemset:failed");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Prefer the store's own submission history so this page stands alone; fall
  // back to `Attempted` if only that is populated.
  const submissionsFailed = !!partError?.status && !allSubmissionsData;
  const solved = useMemo(() => {
    if (submissionsFailed) return new Set<string>();
    const fromSubs = solvedKeys(allSubmissionsData);
    return fromSubs.size ? fromSubs : new Set(Attempted);
  }, [allSubmissionsData, Attempted, submissionsFailed]);

  /** Weakest tags first — drives the pre-selected chip and the FOR YOU badges. */
  const weak = useMemo(() => weakTags(allSubmissionsData), [allSubmissionsData]);
  const weakSet = useMemo(() => new Set(weak.slice(0, 5).map((t) => t.tag)), [weak]);

  // The weakest tag is pre-selected once, then the user owns the selection.
  useEffect(() => {
    if (!tagsSeeded && weak.length) {
      setActiveTags([weak[0].tag]);
      setTagsSeeded(true);
    }
  }, [weak, tagsSeeded]);

  const profile = userInfoData?.result?.[0];
  const storeFailed = typeof userInfoData === "string";
  const waiting = !!username && !storeFailed;
  const profilePending = waiting && !profile;
  const submissionsPending = waiting && !allSubmissionsData && !submissionsFailed;
  const seedPending = !tagsSeeded && weak.length > 0;
  const wall = wallFor(profile?.rating);

  const rungs = useMemo(() => {
    const { from, to } = ladderWindow(wall);
    return rungCoverage(problems, Array.from(solved), from, to, 100);
  }, [problems, solved, wall]);
  const maxPct = Math.max(0, ...rungs.map((r) => r.pct));

  let wallNote: string;
  if (profile && !profile.rating) wallNote = `no rating yet · wall shown at ${wall}`;
  else if (!username) wallNote = `no handle set · wall shown at ${wall}`;
  else if (!profile) wallNote = `rating did not load · wall shown at ${wall}`;
  else wallNote = `the wall starts at ${wall}`;

  const filtered = useMemo(() => {
    const out = problems.filter((p) => {
      if (!p.rating || p.rating < initialRating || p.rating > endingFilter) return false;
      if (unsolvedOnly && solved.has(`${p.name}|${p.rating}`)) return false;
      if (activeTags.length && !activeTags.some((t) => p.tags?.includes(t))) return false;
      if (recommended) {
        if (solved.has(`${p.name}|${p.rating}`)) return false;
        if (!isRecommended(p.tags ?? [], weakSet, wall, p.rating)) return false;
      }
      return true;
    });
    out.sort((a, b) =>
      sortOrder === "asc"
        ? (a.solvedCount || 0) - (b.solvedCount || 0)
        : (b.solvedCount || 0) - (a.solvedCount || 0)
    );
    return out;
  }, [
    problems,
    initialRating,
    endingFilter,
    unsolvedOnly,
    activeTags,
    recommended,
    solved,
    weakSet,
    wall,
    sortOrder,
  ]);

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const visible = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const chips = weak.slice(0, CHIP_COUNT);
  const hiddenTagCount = Math.max(0, weak.length - CHIP_COUNT);

  const toggleTag = (t: string) => {
    setActiveTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
    setPage(1);
  };

  const pill = "px-3 py-2 text-meta transition-colors max-md:min-h-[44px]";
  const toggleClass = (on: boolean) =>
    submissionsFailed
      ? cn(actionButton, "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted-foreground")
      : cn(
          pill,
          on
            ? "bg-foreground font-medium text-background"
            : "border border-rule text-muted-foreground hover:bg-rowhover hover:text-foreground"
        );

  const head = (
    <THead>
      <TH className="w-[36px] border-r border-hair sm:w-[48px]">
        <span className="sr-only">Solved</span>
      </TH>
      <TH first>Problem</TH>
      <TH className="w-[80px]">Rating</TH>
      <TH className="hidden w-[110px] sm:flex">Solved by</TH>
    </THead>
  );

  return (
    <>
      <PageHeader
        eyebrow={eyebrowFor("/problems")}
        title="Problems"
        intro="A ladder of every Codeforces rating band, showing how many problems you have solved out of how many exist at each step — so you can see the exact difficulty where your coverage thins out, and pick unsolved problems in your weakest tags to close it."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                if (submissionsFailed) return;
                setRecommended((v) => !v);
                setPage(1);
              }}
              aria-pressed={recommended}
              aria-disabled={submissionsFailed || undefined}
              title={submissionsFailed ? NEEDS_SUBMISSIONS : undefined}
              className={toggleClass(recommended)}
            >
              Recommended for me
            </button>
            <button
              type="button"
              onClick={() => {
                if (submissionsFailed) return;
                setUnsolvedOnly((v) => !v);
                setPage(1);
              }}
              aria-pressed={unsolvedOnly}
              aria-disabled={submissionsFailed || undefined}
              title={submissionsFailed ? NEEDS_SUBMISSIONS : undefined}
              className={toggleClass(unsolvedOnly)}
            >
              Unsolved only
            </button>
          </>
        }
      />

      {/* Rung coverage — which rung are you stuck on --------------------- */}
      <div className="border-b border-rule">
        <FigCaption
          aside={
            profilePending ? (
              <Skeleton className="h-3 w-32" />
            ) : (
              <span className="text-alert">{wallNote}</span>
            )
          }
        >
          Rung coverage, problems solved at each rating. Bar height is relative to your best rung.
          <span className="sm:hidden"> Labels are rating ÷ 100.</span>
        </FigCaption>
        {/* One continuous ladder, not a row of floating bars: the rungs are a
            single scale, so they share hairlines instead of sitting in gaps. */}
        <div className="px-5 pb-5 pt-4">
          <div className="flex h-[120px] items-end border border-hair">
            {profilePending
              ? PLACEHOLDER_RUNGS.map((i) => (
                  <div
                    key={i}
                    className={cn("h-full flex-1 bg-track", i > 0 && "border-l border-hair")}
                  />
                ))
              : rungs.map((r, i) => {
                  const h = isLoading ? 0 : rungBarHeight(r.pct, maxPct);
                  return (
                    <div
                      key={r.rating}
                      role="img"
                      title={`${r.rating}: ${r.solved} of ${r.total} solved (${r.pct}%)`}
                      aria-label={`${r.rating}: ${r.solved} of ${r.total} solved`}
                      className={cn(
                        "flex h-full flex-1 flex-col justify-end bg-track",
                        i > 0 && "border-l border-hair"
                      )}
                    >
                      <div
                        className={r.rating >= wall ? "bg-red-500" : "bg-foreground"}
                        style={{
                          height: r.solved > 0 && !isLoading ? `max(2px, ${h}%)` : `${h}%`,
                        }}
                      />
                    </div>
                  );
                })}
          </div>
          <div className="flex border-x border-b border-hair">
            {profilePending
              ? PLACEHOLDER_RUNGS.map((i) => (
                  <div
                    key={i}
                    className={cn("flex-1 py-1.5 text-center", i > 0 && "border-l border-hair")}
                  >
                    <div className="font-mono text-label tabular-nums text-muted-foreground">—</div>
                    <div className="mt-1 font-mono text-label tabular-nums text-faint">—</div>
                  </div>
                ))
              : rungs.map((r, i) => (
                  <div
                    key={r.rating}
                    className={cn("flex-1 py-1.5 text-center", i > 0 && "border-l border-hair")}
                  >
                    <div
                      className={cn(
                        "font-mono text-label tabular-nums",
                        r.rating >= wall ? "text-alert" : "text-muted-foreground"
                      )}
                    >
                      <span className="sm:hidden">{r.rating / 100}</span>
                      <span className="hidden sm:inline">{r.rating}</span>
                    </div>
                    {/* A dash while the problemset is still downloading — the
                        table below already says it is loading. */}
                    <div className="mt-1 font-mono text-label tabular-nums text-faint">
                      {isLoading ? "—" : r.solved}
                    </div>
                  </div>
                ))}
          </div>
        </div>
      </div>

      {/* Filters --------------------------------------------------------- */}
      <div className="flex flex-wrap border-b border-rule">
        <FilterCell>
          <RatingRange
            from={initialRating}
            to={endingFilter}
            onFrom={(n) => {
              setInitialFilter(n);
              setPage(1);
            }}
            onTo={(n) => {
              setEndingFilter(n);
              setPage(1);
            }}
          />
        </FilterCell>

        {/* Full-height cells rather than chips floating in a taller row — the
            tag toggles read as part of the filter strip, not as objects sitting
            on top of it. */}
        <ScrollStrip
          className="flex border-l border-hair max-sm:w-full max-sm:border-l-0 max-sm:border-t"
          stripClassName="flex min-w-0 flex-1 items-stretch pl-4 text-meta max-sm:min-h-[44px] max-sm:pl-5"
        >
          <Label className="flex shrink-0 items-center whitespace-nowrap pr-2">Weakest</Label>
          {chips.map((c) => {
            const active = activeTags.includes(c.tag);
            return (
              <button
                key={c.tag}
                type="button"
                onClick={() => toggleTag(c.tag)}
                aria-pressed={active}
                title={`${c.rate}% AC over ${c.attempts} attempts`}
                className={cn(
                  "shrink-0 self-stretch whitespace-nowrap border-l border-field px-3 text-meta transition-colors max-md:min-h-[44px] last:border-r",
                  active
                    ? "bg-foreground font-medium text-background"
                    : "text-muted-foreground hover:bg-rowhover hover:text-foreground"
                )}
              >
                {c.tag}
              </button>
            );
          })}
          {hiddenTagCount > 0 && (
            <span className="flex shrink-0 items-center whitespace-nowrap pl-3 text-label text-faint max-sm:pr-5">
              +{hiddenTagCount} more
            </span>
          )}
        </ScrollStrip>

        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setSortOrder((o) => (o === "asc" ? "desc" : "asc"))}
          className="flex items-center gap-2 px-5 py-3 text-meta text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground max-md:min-h-[44px]"
        >
          Sort by solve count
          {sortOrder === "asc" ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {submissionsFailed && !isLoading && !error && (
        <Notice>
          <PartFailed text="Submissions did not load. Solved marks and recommendations are missing." />
        </Notice>
      )}

      {isLoading ? (
        <>
          {head}
          <Notice>Loading the problemset…</Notice>
        </>
      ) : error ? (
        <DataFailed
          error={error}
          handle={username}
          text="The problemset did not load from Codeforces."
          onRetry={() => setReloadKey((k) => k + 1)}
          onChangeHandle={() => setUsernamePopupisopen(true)}
        />
      ) : submissionsPending || profilePending || seedPending ? (
        <>
          {head}
          <Notice>Reading Codeforces…</Notice>
        </>
      ) : visible.length ? (
        <Table label="Problems">
          {head}
          {visible.map((p) => {
            const isSolved = solved.has(`${p.name}|${p.rating}`);
            const forYou =
              !submissionsFailed && !isSolved && isRecommended(p.tags ?? [], weakSet, wall, p.rating);
            const chip = (
              <span className="shrink-0 bg-foreground px-1.5 py-px text-label font-medium uppercase text-background">
                for you
              </span>
            );
            const firstTag = p.tags?.[0];
            return (
              <Row key={`${p.contestId}${p.index}`} className={cn(isSolved && "bg-background")}>
                <TD className="w-[36px] border-r border-hair sm:w-[48px]">
                  <span aria-hidden className={cn("font-mono text-meta", isSolved ? "text-foreground" : "text-faint")}>
                    {isSolved ? "[*]" : "[ ]"}
                  </span>
                  <span className="sr-only">{isSolved ? "Solved" : "Not solved"}</span>
                </TD>
                <TD first className="py-3">
                  <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                    <RowLink
                      external
                      href={`https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`}
                      className="block min-w-0 text-body text-foreground line-clamp-2 sm:line-clamp-none sm:truncate"
                    >
                      {p.contestId}
                      {p.index}. {p.name}
                    </RowLink>
                    {(forYou || firstTag) && (
                      <div className="mt-1 flex items-center gap-2 sm:hidden">
                        {forYou && chip}
                        {firstTag && <span className="truncate text-label text-faint">{firstTag}</span>}
                      </div>
                    )}
                    {forYou && <span className="hidden sm:inline-flex">{chip}</span>}
                    <TagList tags={p.tags ?? []} className="hidden md:flex" />
                  </div>
                </TD>
                <TD className={cn("w-[80px] font-mono text-meta tabular-nums", ratingText(p.rating))}>
                  {p.rating || "—"}
                </TD>
                <TD className="hidden w-[110px] font-mono text-meta tabular-nums text-faint sm:flex">
                  {p.solvedCount ? group(p.solvedCount) : "—"}
                </TD>
              </Row>
            );
          })}
        </Table>
      ) : (
        <>
          {head}
          <Notice>No problems match these filters.</Notice>
        </>
      )}

      <Pagination page={page} totalPages={totalPages} onPage={setPage} />
    </>
  );
}
