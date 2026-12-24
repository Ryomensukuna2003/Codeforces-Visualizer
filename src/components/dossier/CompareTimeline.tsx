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

const labelCol = "w-7 shrink-0 sm:w-[220px]";
const ratingCol = "hidden w-[42px] shrink-0 sm:block";
const resultCol = "w-[96px] shrink-0";

function Handle({ children }: { children: string }) {
  return <span className="inline-block max-w-[14ch] truncate align-bottom">{children}</span>;
}

function LegendItem({ swatch, children }: { swatch: string; children: React.ReactNode }) {
  return (
    <span className="mr-3 inline-flex items-center">
      <span className={cn("mr-[5px] inline-block h-2 w-2", swatch)} />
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
        : side.marks.map((m, i) => (
            <div
              key={i}
              className={cn(
                "absolute w-[3px]",
                m.ok ? cn("inset-y-0", accepted) : "bottom-0 h-1.5 bg-red-500"
              )}
              style={{ left: `${Math.min(100, Math.max(0, (m.at / duration) * 100))}%` }}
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
      aria-label={`${handle}: ${label}`}
      className={cn(
        lost ? "text-alert" : leads ? "font-semibold text-foreground" : "text-muted-foreground"
      )}
    >
      {text}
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
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const legend = (
    <>
      <LegendItem swatch="bg-foreground">
        <Handle>{you}</Handle>, upper track
      </LegendItem>
      <LegendItem swatch="bg-muted-foreground">
        <Handle>{rival}</Handle>, lower track
      </LegendItem>
      <LegendItem swatch="bg-red-500">failed</LegendItem>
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
                className="flex min-h-[44px] items-center gap-3.5 border-b border-hair px-5"
              >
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
            <div className="relative flex min-w-0 flex-1 text-label tabular-nums text-faint">
              {ticks.map((f, i) => (
                <span key={f} className={i === ticks.length - 1 ? "absolute right-0" : "flex-1"}>
                  {duration === null ? "—" : hourClock(duration * f)}
                </span>
              ))}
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
