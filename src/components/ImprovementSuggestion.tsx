"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useUsernameStore } from "@/components/Providers/contextProvider"; // Zustand store
import { countMetric } from "@/components/Providers/fetchAPI";
import { ImprovementSuggestionProps } from "@/app/types";
import SleepingCat from "./cat";

const loadMarkdown = () => import("./ui/markdownFade");
const PlainText = ({ content, className }: { content: string; className?: string }) => (
  <p className={`whitespace-pre-wrap ${className}`}>{content}</p>
);
const MarkdownFade = dynamic(() => loadMarkdown().then((m) => m.default, () => PlainText), { ssr: false });

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cacheKey = (handle: string) => `coach:${handle.toLowerCase()}`;

const ERROR_MESSAGES: Record<string, string> = {
  busy: "Gemini is busy right now. Try again in a few minutes.",
  quota: "The free Gemini limit is used up for now. Try again later.",
  timeout: "Gemini took too long. Try again.",
  failed: "The coach could not answer. Try again.",
};

type Saved = { text: string; savedAt: number };

function readCached(handle: string): Saved | null {
  try {
    const raw = localStorage.getItem(cacheKey(handle));
    if (!raw) return null;
    const { text, savedAt } = JSON.parse(raw) as { text?: unknown; savedAt?: unknown };
    if (typeof text !== "string" || !text || typeof savedAt !== "number") return null;
    return Date.now() - savedAt < CACHE_TTL_MS ? { text, savedAt } : null;
  } catch {
    return null;
  }
}

function writeCached(handle: string, text: string, savedAt: number) {
  try {
    localStorage.setItem(cacheKey(handle), JSON.stringify({ text, savedAt }));
  } catch {}
}

/** `today, 14:20` or `yesterday, 21:05`, in the visitor's time zone. */
function savedLabel(savedAt: number): string {
  const d = new Date(savedAt);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${d.toDateString() === today.toDateString() ? "today" : "yesterday"}, ${time}`;
}

const isoDate = (seconds: number) => (seconds ? new Date(seconds * 1000).toISOString().slice(0, 10) : seconds);

function waitingText(elapsedMs: number): string {
  if (elapsedMs < 8_000) return "Asking Gemini…";
  if (elapsedMs < 30_000) return "Gemini is slow right now. Still trying.";
  return "Trying a backup model. This can take up to 50 seconds.";
}

export function ImprovementSuggestion({
  userData,
  problemStats,
  ready,
  failedPart,
}: ImprovementSuggestionProps & { ready: boolean; failedPart?: "submissions" | "rating history" }) {
  const { username } = useUsernameStore() as { username: string };
  const [saved, setSaved] = useState<Saved | null>(null);
  const [fresh, setFresh] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [justDone, setJustDone] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  const suggestion = saved?.text ?? null;

  useEffect(() => {
    setSaved(readCached(username));
    setFresh(false);
    setError(null);
    setJustDone(false);
    return () => {
      inflight.current?.abort();
      inflight.current = null;
      setWaiting(false);
    };
  }, [username]);

  useEffect(() => {
    if (!waiting) {
      setElapsed(0);
      return;
    }
    const start = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - start), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  useEffect(() => {
    if (!justDone) return;
    const id = setTimeout(() => setJustDone(false), 3000);
    return () => clearTimeout(id);
  }, [justDone]);

  const getSuggestion = async () => {
    if (inflight.current || failedPart) return;
    const controller = new AbortController();
    inflight.current = controller;
    const handle = username;

    setWaiting(true);
    setError(null);
    setJustDone(false);
    void loadMarkdown().catch(() => {});
    // Counted here rather than on success, because this is the question the
    // counter exists to answer: does anyone press the button. A success-only
    // count cannot distinguish "nobody wants this" from "it never works".
    countMetric("coach:clicked");
    try {
      const response = await fetch("/api/getsuggestion", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          userData: {
            ...userData,
            handle,
            lastOnlineTimeSeconds: isoDate(userData.lastOnlineTimeSeconds),
            registrationTimeSeconds: isoDate(userData.registrationTimeSeconds),
          },
          problemStats,
        }),
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;

      if (!response.ok || !data?.suggestion) {
        const reason = data?.error in ERROR_MESSAGES ? data.error : "failed";
        countMetric("coach:failed");
        if (reason !== "failed") countMetric(`coach:${reason}`);
        setError(ERROR_MESSAGES[reason]);
      } else {
        const savedAt = Date.now();
        writeCached(handle, data.suggestion, savedAt);
        setSaved({ text: data.suggestion, savedAt });
        setFresh(true);
        setJustDone(true);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error("Error fetching suggestion:", err);
      countMetric("coach:failed");
      setError(ERROR_MESSAGES.failed);
    } finally {
      if (inflight.current === controller) {
        inflight.current = null;
        setWaiting(false);
      }
    }
  };

  const cancel = () => {
    if (!inflight.current) return;
    inflight.current.abort();
    inflight.current = null;
    setWaiting(false);
    countMetric("coach:cancelled");
  };

  const status = waiting
    ? waitingText(elapsed)
    : error
      ? suggestion
        ? `${error} Your saved answer is still shown.`
        : error
      : justDone
        ? "Answer ready."
        : failedPart
          ? `${failedPart === "submissions" ? "Submissions" : "Rating history"} did not load.`
          : "";

  const action =
    "border border-rule px-3.5 py-2.5 text-meta text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-40 max-md:min-h-[44px]";

  return (
    <div className="relative overflow-visible border-b border-rule">
      <div className="flex min-h-[44px] items-center justify-between gap-4 border-b border-hair px-5 py-2.5">
        <span className="text-meta font-medium text-muted-foreground">
          What to work on next
        </span>
        <span className="shrink-0 text-label text-faint">
          {suggestion ? "generated by Gemini" : "answers come from Gemini"}
        </span>
      </div>

      <div className="px-5 pb-6 pt-4">
        <p role="status" className="sr-only">
          {status}
        </p>
        {status ? (
          <p aria-hidden className="mb-3 text-meta text-muted-foreground">
            {status}
          </p>
        ) : null}
        {suggestion && saved ? (
          <>
            {!fresh && (
              <p className="mb-2 text-label text-faint">
                Saved answer from {savedLabel(saved.savedAt)}
              </p>
            )}
            <MarkdownFade
              content={suggestion}
              className="mb-4 max-w-[900px] text-body leading-[1.7] text-muted-foreground"
            />
          </>
        ) : null}
        <button
          type="button"
          className={action}
          onClick={waiting ? cancel : getSuggestion}
          disabled={!waiting && (!ready || !!failedPart)}
        >
          {waiting
            ? "Cancel"
            : failedPart
              ? `Needs your ${failedPart}`
              : error
              ? "Try again"
              : suggestion
                ? "Ask again"
                : ready
                  ? "Get a personalized suggestion"
                  : "Reading submissions…"}
        </button>
        {!suggestion && !waiting && (
          <div className="absolute bottom-0 right-10 z-10 hidden sm:block">
            <SleepingCat />
          </div>
        )}
      </div>
    </div>
  );
}
