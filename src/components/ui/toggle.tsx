"use client"

import * as React from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { countMetric } from "@/components/Providers/fetchAPI"

function useThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  const isDark = resolvedTheme === "dark"
  const label = !mounted
    ? "Switch theme"
    : isDark
      ? "Switch to light theme"
      : "Switch to dark theme"
  const toggle = () => {
    setTheme(isDark ? "light" : "dark")
    countMetric("theme:toggled")
  }
  return { mounted, isDark, label, toggle }
}

function useIsDesktop() {
  const [desktop, setDesktop] = React.useState(false)
  React.useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)")
    const sync = () => setDesktop(query.matches)
    sync()
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])
  return desktop
}

interface ModeToggleProps {
  className?: string
}

export function ModeToggle({ className }: ModeToggleProps) {
  const { label, toggle } = useThemeToggle()
  const desktop = useIsDesktop()

  return (
    // `relative` is load-bearing: the Moon is absolutely positioned so the two
    // icons cross-fade in one spot, and `Button` sets no positioning context.
    <Button
      variant="ghost"
      size="icon"
      className={cn("relative", className)}
      onClick={toggle}
      aria-label={label}
      title={label}
      tabIndex={desktop ? -1 : undefined}
      aria-hidden={desktop ? true : undefined}
    >
      <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
    </Button>
  )
}

export function ThemeRow({ className }: ModeToggleProps) {
  const { mounted, isDark, toggle } = useThemeToggle()

  // No aria-label: the visible "Theme Dark change" is the name (WCAG 2.5.3).
  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "flex w-full items-baseline gap-2 border-t border-rule px-[18px] py-3 text-left text-meta transition-colors hover:bg-rowhover",
        className
      )}
    >
      <span className="text-label font-medium text-faint">Theme</span>
      <span className="inline-block w-[5ch] text-foreground">
        {mounted ? (isDark ? "Dark" : "Light") : null}
      </span>
      <span className="ml-auto text-muted-foreground underline">change</span>
    </button>
  )
}
