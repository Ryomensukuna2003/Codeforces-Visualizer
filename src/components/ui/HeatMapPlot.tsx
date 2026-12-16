"use client"
import * as React from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"

const chartConfig = {
  submissions: {
    label: "Submissions",
    color: "hsl(var(--foreground))",
  }
} satisfies ChartConfig

export function HeatMapPlot({ data }: { data: { date: string; desktop: number }[] }) {
  // Measured in an effect, not during render: reading window while rendering
  // breaks SSR and desyncs hydration. NavBar already does it this way.
  const [isWideScreen, setIsWideScreen] = React.useState(false)

  React.useEffect(() => {
    const onResize = () => setIsWideScreen(window.innerWidth > 768)
    onResize()
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  return (
    <ChartContainer
      config={chartConfig}
      className="aspect-auto h-[200px] w-full px-5 pt-3"
    >
      <LineChart accessibilityLayer data={data} margin={{ left: 0, right: 0 }}>
        <CartesianGrid vertical={false} stroke="hsl(var(--hair))" />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={32}
          tick={{ fontSize: 11, fill: "hsl(var(--faint))" }}
          tickFormatter={(value) => {
            const date = new Date(value)
            return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
          }}
        />
        {isWideScreen && (
          <YAxis dataKey="desktop" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--faint))" }} width={30} />
        )}
        <ChartTooltip
          content={
            <ChartTooltipContent
              className="w-[150px] rounded-none"
              nameKey="submissions"
              labelFormatter={(value) =>
                new Date(value).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              }
            />
          }
        />
        <Line
          dataKey="desktop"
          type="monotone"
          stroke={chartConfig.submissions.color}
          strokeWidth={1}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  )
}
