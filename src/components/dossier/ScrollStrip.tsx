"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const arrow =
  "pointer-events-none absolute inset-y-0 flex w-9 items-center justify-center bg-card text-meta text-muted-foreground transition-opacity";

/**
 * A horizontal scroller that shows `‹` / `›` on the side where more content is
 * hidden, so a cut label at the edge reads as scrollable. Own file: only a few
 * routes use it and `/` should not load it.
 */
export function ScrollStrip({
  children,
  className,
  stripClassName,
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  /** Classes for the outer box, e.g. its border. */
  className?: string;
  /** Classes for the scrolling element, e.g. `flex`. */
  stripClassName?: string;
  as?: "div" | "nav";
} & Omit<React.HTMLAttributes<HTMLElement>, "className">) {
  const ref = React.useRef<HTMLElement>(null);
  const [more, setMore] = React.useState({ left: false, right: false });

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () =>
      setMore({
        left: el.scrollLeft > 4,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
      });
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    // Content that arrives late (chips after a fetch) changes scrollWidth
    // without resizing the window, so watch the strip and every child.
    const resize = new ResizeObserver(sync);
    const watch = () => {
      resize.observe(el);
      for (const child of Array.from(el.children)) resize.observe(child);
    };
    watch();
    const added = new MutationObserver(() => {
      watch();
      sync();
    });
    added.observe(el, { childList: true });
    return () => {
      el.removeEventListener("scroll", sync);
      resize.disconnect();
      added.disconnect();
    };
  }, []);

  return (
    <div className={cn("relative", className)}>
      <Tag
        ref={ref as React.RefObject<HTMLDivElement>}
        className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", stripClassName)}
        {...rest}
      >
        {children}
      </Tag>
      <span
        aria-hidden
        className={cn(arrow, "left-0 border-r border-rule", more.left ? "opacity-100" : "opacity-0")}
      >
        ‹
      </span>
      <span
        aria-hidden
        className={cn(arrow, "right-0 border-l border-rule", more.right ? "opacity-100" : "opacity-0")}
      >
        ›
      </span>
    </div>
  );
}
