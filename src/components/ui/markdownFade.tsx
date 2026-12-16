import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

interface MarkdownFadeProps {
  content: string;
  className?: string;
}

export default function MarkdownFade({ content, className }: MarkdownFadeProps) {
  return (
    <div className={cn("animate-in fade-in slide-in-from-top-5 duration-500", className)}>
      <ReactMarkdown>{content}</ReactMarkdown>
    </div>
  );
}
