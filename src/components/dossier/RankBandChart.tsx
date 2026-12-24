"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { RANK_BANDS, TIER_STROKE, snapDomain } from "@/lib/dossier";
import { cn } from "@/lib/utils";
import { LoadFailed } from "./primitives";

/**
 * recharts lives behind this import, so it never blocks the page around it.
 * Everything that sets a size stays in this file: the box is already the right
 * height before the plot arrives.
 */
const loadPlot = () => import("./RankBandPlot");
const CurvePlot = dynamic(() => loadPlot().then((m) => m.CurvePlot, () => LoadFailed), { ssr: false });
const DeltaPlot = dynamic(() => loadPlot().then((m) => m.DeltaPlot, () => () => null), { ssr: false });

// Start now, alongside the Codeforces requests, not after they land.
if (typeof window !== "undefined") void loadPlot().catch(() => {});

export type Series = {
  key: string;
  label: string;
  /** The rival curve on /compare: muted, 2px, dasharray 7 5. */
  dashed?: boolean;
};

/**
 * Rating curve on rank bands — the shared chart object behind `/`,
 * `/rating_change` and `/compare`.
 *
 * Bands are `ReferenceArea`s stacked behind the series with a `ReferenceLine`
 * at each boundary; tier names sit in an absolutely-positioned overlay row
 * rather than as axis ticks, so the chart keeps its full width.
 */
export function RankBandChart({
  data,
  series,
  xKey = "label",
  height,
  className,
}: {
  data: Record<string, any>[];
  series: Series[];
  xKey?: string;
  /** Omit to fill the parent — used where the panel's height is set by its neighbour. */
  height?: number;
  className?: string;
}) {
  const domain = React.useMemo<[number, number]>(() => {
    const values = data.flatMap((d) =>
      series.map((s) => d[s.key]).filter((v): v is number => typeof v === "number")
    );
    if (!values.length) return [1000, 1800];
    return snapDomain(Math.min(...values), Math.max(...values));
  }, [data, series]);

  const visibleBands = RANK_BANDS.filter((b) => b.hi > domain[0] && b.lo < domain[1]);

  if (!data.length) {
    return (
      <div
        className={cn(
          "flex items-center justify-center text-meta text-faint",
          height === undefined && "h-full",
          className
        )}
        style={height === undefined ? undefined : { height }}
      >
        No rated contests yet.
      </div>
    );
  }

  return (
    <div
      className={cn("relative", height === undefined && "h-full", className)}
      style={height === undefined ? undefined : { height }}
    >
      {/* ResponsiveContainer needs a definite height. In the overview's column
          layout this box only has a min-height, so without the absolute wrapper
          the curve measures 0 px tall below the xl breakpoint. */}
      <div className="absolute inset-0">
        <CurvePlot data={data} series={series} xKey={xKey} domain={domain} bands={visibleBands} />
      </div>

      {/* Each band names itself, inside itself. The old overlay stacked all the
          names in one horizontal row at the top, which reads as an x-axis legend
          — exactly the wrong axis for bands that are horizontal stripes. */}
      <div className="pointer-events-none absolute inset-0">
        {visibleBands.map((b) => {
          const lo = Math.max(b.lo, domain[0]);
          const hi = Math.min(b.hi, domain[1]);
          const span = domain[1] - domain[0];
          const heightPct = ((hi - lo) / span) * 100;
          // Under ~5% the band is thinner than its own label; leave it unlabelled
          // rather than let the name spill into its neighbour.
          if (heightPct < 5) return null;
          return (
            <span
              key={b.name}
              className="absolute left-5 text-label uppercase"
              style={{
                top: `${(1 - (hi - domain[0]) / span) * 100}%`,
                marginTop: 4,
                color: TIER_STROKE[b.tier],
              }}
            >
              {b.name}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Per-contest delta row, sat immediately beneath a `RankBandChart` at the same
 * x-scale: same data length and same zero margins, so the columns line up with
 * the points above. Gains grow up in foreground, losses grow down in red,
 * normalised against the largest absolute delta.
 */
export function DeltaRow({
  data,
  dataKey = "delta",
  xKey = "label",
  height = 56,
}: {
  data: Record<string, any>[];
  dataKey?: string;
  xKey?: string;
  height?: number;
}) {
  const peak = React.useMemo(
    () => Math.max(1, ...data.map((d) => Math.abs(Number(d[dataKey]) || 0))),
    [data, dataKey]
  );

  if (!data.length) return null;

  return (
    <div className="border-t border-hair" style={{ height }}>
      <DeltaPlot data={data} dataKey={dataKey} xKey={xKey} peak={peak} />
    </div>
  );
}
