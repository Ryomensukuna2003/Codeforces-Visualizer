import type { ComponentProps } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { cn } from "@/lib/utils";

interface MarkdownFadeProps {
  content: string;
  className?: string;
}

const Heading = (props: ComponentProps<"p">) => (
  <p {...props} className="mt-5 mb-1 text-label font-medium uppercase text-faint first:mt-0" />
);

const components: Components = {
  h1: ({ node: _node, ...props }) => <Heading {...props} />,
  h2: ({ node: _node, ...props }) => <Heading {...props} />,
  h3: ({ node: _node, ...props }) => <Heading {...props} />,
  h4: ({ node: _node, ...props }) => <Heading {...props} />,
  p: ({ node, ...props }) => {
    const only = node?.children.length === 1 ? node.children[0] : null;
    const boldOnly = only?.type === "element" && only.tagName === "strong";
    return boldOnly ? <Heading {...props} /> : <p {...props} />;
  },
  ul: ({ node: _node, ...props }) => <ul {...props} className="list-none" />,
  ol: ({ node: _node, ...props }) => <ol {...props} className="list-none" />,
  li: ({ node: _node, ...props }) => (
    <li {...props} className="before:mr-2 before:content-['—']" />
  ),
};

export default function MarkdownFade({ content, className }: MarkdownFadeProps) {
  return (
    <div className={cn("animate-in fade-in slide-in-from-top-5 duration-500", className)}>
      <ReactMarkdown components={components}>{content}</ReactMarkdown>
    </div>
  );
}
