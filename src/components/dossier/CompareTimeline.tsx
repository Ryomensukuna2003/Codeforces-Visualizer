import { cn } from "@/lib/utils";
import { hourClock } from "@/lib/dossier";
import {
  sideText,
  timelineSentence,
  type ContestTimeline,
  type SharedContest,
  type TimelineSide,
} from "@/lib/compare";
import { FigCaption } from "@/components/dossier/primitives";

const linkClass =
  "text-muted-foreground underline underline-offset-4 hover:text-foreground max-md:inline-flex max-md:min-h-[44px] max-md:items-center";

const labelCol = "w-7 shrink-0 sm:w-[140px] lg:w-[220px]";
const ratingCol = "hidden w-[42px] shrink-0 lg:block";
const resultCol = "w-[96px] shrink-0";

function Handle({ children }: { children: string }) {
  return <span className="inline-block max-w-[14ch] truncate align-bottom">{children}</span>;
}

function LegendItem({ swatch, children }: { swatch?: string; children: React.ReactNode }) {
  return (
    <span className="mr-3 inline-flex items-center">
      {swatch ? <span className={cn("mr-[5px] inline-block h-2 w-2", swatch)} /> : null}
      {children}
    </span>
  );
}

function Track({
  side,
  duration,
  accepted,
}: {
  side: TimelineSide;
  duration: number | null;
  accepted: string;
}) {
  return (
    <div className={cn("relative h-3.5 border-l border-hair bg-track", duration === null && "animate-pulse")}>
      {duration === null
        ? null
        : [...side.marks].sort((a, b) => Number(a.ok) - Number(b.ok)).map((m, i) => (
            <div
              key={i}
              className={cn(
                "absolute w-[3px]",
                m.ok ? cn("inset-y-0", accepted) : "bottom-0 h-1.5 bg-red-500"
              )}
              style={{ left: `min(${Math.min(100, Math.max(0, (m.at / duration) * 100))}%, calc(100% - 3px))` }}
            />
          ))}
    </div>
  );
}

function Result({ handle, side, leads }: { handle: string; side: TimelineSide; leads: boolean }) {
  const { text, label } = sideText(side);
  const lost = side.solvedAt === null && side.marks.length > 0;
  return (
    <span
      className={cn(
        lost ? "text-alert" : leads ? "font-semibold text-foreground" : "text-muted-foreground"
      )}
    >
      <span aria-hidden>{text}</span>
      <span className="sr-only">
        {handle}: {label}
      </span>
    </span>
  );
}

export function CompareTimeline({
  contest,
  you,
  rival,
  timeline,
  duration,
  durationKnown,
  analysisHref,
}: {
  contest: SharedContest;
  you: string;
  rival: string;
  timeline: ContestTimeline;
  duration: number | null;
  durationKnown: boolean;
  analysisHref: string | null;
}) {
  const summary = timelineSentence(timeline, you, rival);
  const ticks: number[] = [];
  if (duration !== null) {
    const step = duration > 7200 ? 3600 : 1800;
    for (let t = 0; t <= duration; t += step) ticks.push(t);
  }

  const legend = (
    <>
      <LegendItem swatch="bg-foreground">
        <Handle>{you}</Handle>, upper track
      </LegendItem>
      <LegendItem swatch="bg-muted-foreground">
        <Handle>{rival}</Handle>, lower track
      </LegendItem>
      <LegendItem swatch="bg-red-500">failed</LegendItem>
      <LegendItem>−N, not solved after N failed</LegendItem>
    </>
  );

  return (
    <div
      id={`tl-${contest.contestId}`}
      role="region"
      aria-label={`Timeline of ${contest.contestName}`}
      className="border-b border-rule bg-inset"
    >
      <FigCaption aside={legend}>Who solved what, and when</FigCaption>

      {summary ? (
        <p className="border-b border-hair px-5 py-3 text-meta text-muted-foreground">{summary}</p>
      ) : null}

      {timeline.rows.length ? (
        <>
          <ul>
            {timeline.rows.map((r) => (
              <li
                key={r.index}
                className="flex min-h-[44px] items-center gap-3.5 border-b border-hair px-5 max-sm:flex-wrap max-sm:gap-y-1 max-sm:pb-2"
              >
                <span aria-hidden className="basis-full truncate pt-2 text-label text-faint sm:hidden">
                  {r.name}
                </span>
                <span
                  className={cn(labelCol, "truncate text-meta text-foreground")}
                  title={`${r.index}. ${r.name}`}
                >
                  {r.index}
                  <span className="max-sm:sr-only">. {r.name}</span>
                </span>
                <span className={cn(ratingCol, "text-label tabular-nums text-faint")}>
                  {r.rating ?? "—"}
                </span>
                <div aria-hidden className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Track side={r.you} duration={duration} accepted="bg-foreground" />
                  <Track side={r.rival} duration={duration} accepted="bg-muted-foreground" />
                </div>
                <div
                  className={cn(
                    resultCol,
                    "flex flex-col text-right font-mono text-meta leading-4 tabular-nums"
                  )}
                >
                  <Result handle={you} side={r.you} leads={r.first === 1} />
                  <Result handle={rival} side={r.rival} leads={r.first === -1} />
                </div>
              </li>
            ))}
          </ul>

          <div aria-hidden className="mb-3 mt-1.5 flex gap-3.5 px-5">
            <span className={labelCol} />
            <span className={ratingCol} />
            <div className="relative h-3 min-w-0 flex-1 text-label tabular-nums text-faint">
              {duration === null ? (
                <span className="absolute left-0 top-0">—</span>
              ) : (
                ticks.map((t) => (
                  <span
                    key={t}
                    className={cn("absolute top-0", t === duration && "right-0")}
                    style={t === duration ? undefined : { left: `${(t / duration) * 100}%` }}
                  >
                    {hourClock(t)}
                  </span>
                ))
              )}
            </div>
            <span className={resultCol} />
          </div>

          {!durationKnown && duration !== null ? (
            <p className="px-5 pb-3 text-label text-faint">
              Contest length unknown. The scale ends after the last submission.
            </p>
          ) : null}
        </>
      ) : (
        <p className="px-5 py-6 text-body text-muted-foreground">
          No in-contest submissions on record for this round.
        </p>
      )}

      <div className="flex min-h-[44px] flex-wrap items-center gap-x-5 px-5 text-meta">
        <a
          href={`https://codeforces.com/contest/${contest.contestId}`}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Open this round on Codeforces
        </a>
        {analysisHref ? (
          <a href={analysisHref} className={linkClass}>
            Open the post-mortem for {you}
          </a>
        ) : null}
      </div>
    </div>
  );
}
