"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RANK_BANDS } from "@/lib/dossier";
import type { Series } from "./RankBandChart";

const FG = "hsl(var(--foreground))";
const RIVAL = "hsl(var(--muted-foreground))";
/** #3f3f3f on black — the boundary hairline between bands. */
const BOUNDARY_OPACITY = 0.25;

function DossierTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="border border-rule bg-card px-3 py-2 text-meta">
      <div className="mb-1 text-faint">{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-baseline gap-3 tabular-nums">
          <span className="text-faint">{p.name}</span>
          <span className="text-foreground">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function CurvePlot({
  data,
  series,
  xKey,
  domain,
  bands,
}: {
  data: Record<string, any>[];
  series: Series[];
  xKey: string;
  domain: [number, number];
  bands: (typeof RANK_BANDS)[number][];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <XAxis dataKey={xKey} hide />
        <YAxis domain={domain} hide />

        {bands.map((b) => (
          <ReferenceArea
            key={`band-${b.name}`}
            y1={Math.max(b.lo, domain[0])}
            y2={Math.min(b.hi, domain[1])}
            fill={FG}
            fillOpacity={b.opacity}
            ifOverflow="hidden"
            isFront={false}
          />
        ))}
        {bands
          .filter((b) => b.hi < domain[1])
          .map((b) => (
            <ReferenceLine
              key={`line-${b.name}`}
              y={b.hi}
              stroke={FG}
              strokeOpacity={BOUNDARY_OPACITY}
              strokeWidth={1}
            />
          ))}

        {series.map((s) => (
          <Area
            key={s.key}
            dataKey={s.key}
            name={s.label}
            type="linear"
            stroke={s.dashed ? RIVAL : FG}
            strokeWidth={2}
            strokeDasharray={s.dashed ? "7 5" : undefined}
            fill={FG}
            fillOpacity={s.dashed ? 0 : 0.07}
            dot={false}
            activeDot={{ r: 3, fill: s.dashed ? RIVAL : FG, stroke: "none" }}
            connectNulls
            isAnimationActive={false}
          />
        ))}

        <Tooltip content={<DossierTooltip />} cursor={{ stroke: FG, strokeOpacity: 0.2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DeltaPlot({
  data,
  dataKey,
  xKey,
  peak,
}: {
  data: Record<string, any>[];
  dataKey: string;
  xKey: string;
  peak: number;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }} barCategoryGap="12%">
        {/* Not quite the same x-scale as the chart above: recharts gives an
            AreaChart a point scale and a BarChart a band scale, so bar i sits
            half a band — width / 2n — right of point i. At the 100+ contests
            this row is built for that is ~4px; forcing `scale="point"` here
            makes recharts emit no bar geometry at all, and forcing the band
            scale onto the curve insets it by a third of the width for a
            handful of contests. Left as is, deliberately. */}
        <XAxis dataKey={xKey} hide />
        <YAxis domain={[-peak, peak]} hide />
        <ReferenceLine y={0} stroke={FG} strokeOpacity={BOUNDARY_OPACITY} />
        <Bar dataKey={dataKey} isAnimationActive={false}>
          {data.map((d, i) => (
            <Cell key={i} fill={Number(d[dataKey]) >= 0 ? FG : "#ef4444"} />
          ))}
        </Bar>
        <Tooltip content={<DossierTooltip />} cursor={{ fill: FG, fillOpacity: 0.06 }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
