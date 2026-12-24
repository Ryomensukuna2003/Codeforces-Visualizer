import { Skeleton } from "./ui/skeleton";

/**
 * Loading state for the dossier overview — the same rules, strips and captions
 * as the real page, so nothing shifts when the data lands.
 *
 * The verdict slot takes a real node (the quote) rather than being covered by a
 * blurred overlay: the skeleton is the shape of the page, so the one thing worth
 * reading while it loads belongs inside it.
 */

export const Bar = ({ className }: { className?: string }) => <Skeleton className={className} />;

/** The verdict box keeps this minimum in every state, so a quote and a verdict take the same room. */
export const VERDICT_BOX = "min-h-[271px] sm:min-h-[147px] md:min-h-[178px] lg:min-h-[116px]";

/** The strip caption: two rows under `sm`, one from `sm`, at a fixed height in every state. */
export const SINCE_CAPTION =
  "grid min-h-[68px] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-hair px-5 py-2.5 sm:flex sm:min-h-[44px]";

/** The note line of a strip cell: one line, fixed box. */
export const NotePlaceholder = () => (
  <span className="block h-[1.35em]">
    <Bar className="h-3 w-20" />
  </span>
);

export const SinceStripSkeleton = () => (
  <div>
    <div className={SINCE_CAPTION}>
      <Bar className="h-3 w-32" />
      <Bar className="h-3 w-24 justify-self-end sm:order-3" />
      <Bar className="col-span-2 h-3 w-48 sm:order-2 sm:col-span-1" />
    </div>
    <div className="flex flex-wrap items-stretch border-b border-rule">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="min-w-[150px] flex-1 px-5 py-4">
          <Bar className="mb-2.5 h-[11px] w-16" />
          <StatValuePlaceholder />
          <div className="mt-2 text-label">
            <NotePlaceholder />
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** Same box as the `text-stat` line it stands in for. */
export const StatValuePlaceholder = () => <Bar className="h-6 w-16" />;

/** A stand row with its meter not drawn yet. Pass `metric` once the name is known. */
export const StandRowPlaceholder = ({ metric }: { metric?: string }) => (
  <div
    className="flex items-center gap-3 py-2"
    {...(metric ? { role: "img", "aria-label": `${metric}: loading` } : {})}
  >
    {metric ? (
      <span className="w-[74px] shrink-0 text-meta text-muted-foreground">{metric}</span>
    ) : (
      <Bar className="h-3 w-[74px] shrink-0" />
    )}
    <Bar className="h-4 min-w-0 flex-1" />
    {metric ? <span className="w-7 shrink-0" /> : <Bar className="h-3 w-7 shrink-0" />}
  </div>
);

const SkeletonFragment = ({ verdict }: { verdict?: React.ReactNode }) => (
  <>
    {/* Masthead */}
    <div className="border-b border-rule px-5 pb-7 pt-8">
      <div className="mb-4 h-[22px] sm:h-[11px]">
        <Bar className="h-3 w-60" />
      </div>
      <Bar className="h-[2.1rem] w-[380px] max-w-full sm:h-[3.325rem]" />
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Bar className="h-[19px] w-20" />
        <Bar className="h-4 w-32" />
        <Bar className="h-4 w-24" />
      </div>
      <div className="mt-7 border-l-2 border-hair py-5 pl-6 pr-5">
        <div className={VERDICT_BOX}>
          {verdict ?? (
            <>
              <Bar className="mb-3 h-3 w-24" />
              <Bar className="mb-2.5 h-5 w-full max-w-[640px]" />
              <Bar className="h-5 w-2/3 max-w-[440px]" />
            </>
          )}
        </div>
        <div className="mt-4 min-h-[44px] md:min-h-4">
          <Bar className="h-3 w-56" />
        </div>
      </div>
    </div>

    <SinceStripSkeleton />

    {/* Stat strip */}
    <div className="flex flex-wrap items-stretch border-b border-rule">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="min-w-[150px] flex-1 px-5 py-4">
          <Bar className="mb-2.5 h-[11px] w-20" />
          <StatValuePlaceholder />
        </div>
      ))}
    </div>

    {/* Rating curve + stand meters */}
    <div className="flex flex-col border-b border-rule xl:flex-row">
      <div className="min-w-0 flex-1 xl:border-r xl:border-rule">
        <div className="flex min-h-[44px] items-center justify-between border-b border-hair px-5 py-2.5">
          <Bar className="h-3 w-52" />
          <Bar className="h-3 w-24" />
        </div>
        <Bar className="h-[280px] w-full" />
      </div>
      <div className="shrink-0 border-t border-rule xl:w-[392px] xl:border-t-0">
        <div className="flex min-h-[44px] items-center border-b border-hair px-5 py-2.5">
          <Bar className="h-3 w-36" />
        </div>
        <div className="px-5 pb-4 pt-4">
          {Array.from({ length: 6 }, (_, i) => (
            <StandRowPlaceholder key={i} />
          ))}
        </div>
        <div className="border-t border-hair">
          <div className="flex items-center justify-between gap-3 px-5 py-3">
            <Bar className="h-3 w-24" />
            <Bar className="h-3 w-28" />
          </div>
          <div className="flex min-h-[34px] items-center border-t border-hair px-5 max-md:min-h-[44px]">
            <Bar className="h-3 w-40" />
          </div>
          <div className="flex min-h-[34px] items-center border-t border-hair px-5 py-2.5 max-md:min-h-[44px]">
            <Bar className="h-3 w-24" />
          </div>
        </div>
      </div>
    </div>

    {/* Coach */}
    <div>
      <div className="flex min-h-[44px] items-center justify-between border-b border-hair px-5 py-2.5">
        <Bar className="h-3 w-48" />
        <Bar className="h-3 w-28" />
      </div>
      <div className="px-5 pb-6 pt-4">
        <div className="mb-3 min-h-[1.35em] text-meta" />
        <Bar className="h-[38px] w-56 max-md:h-[44px]" />
      </div>
    </div>
  </>
);

export default SkeletonFragment;
