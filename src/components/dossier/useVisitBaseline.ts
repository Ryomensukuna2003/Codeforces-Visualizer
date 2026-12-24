"use client";

import { useEffect, useMemo, useState } from "react";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { countMetric, useStore } from "@/components/Providers/fetchAPI";
import {
  commitVisit,
  commitVisitor,
  readVisit,
  snapshotBaselineMs,
  type VisitStorage,
} from "@/lib/visits";

type VisitBaseline = {
  status: "pending" | "ready";
  baselineSec: number | null;
  source: "visit" | "snapshot" | null;
};

const READY_EMPTY: VisitBaseline = { status: "ready", baselineSec: null, source: null };

const snapshotRequests = new Map<string, Promise<number | null>>();

function snapshotBaseline(canonical: string): Promise<number | null> {
  const key = canonical.toLowerCase();
  let request = snapshotRequests.get(key);
  if (!request) {
    request = fetch(`/api/snapshot?handle=${encodeURIComponent(canonical)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => snapshotBaselineMs(body?.history, Date.now()))
      .catch(() => null);
    snapshotRequests.set(key, request);
  }
  return request;
}

function getStorage(): VisitStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The moment "since your last visit" counts from. The local record is read
 * during render so the first paint is already right; the snapshot date is the
 * fallback for a browser with no record.
 */
export function useVisitBaseline(handle: string | undefined): VisitBaseline {
  const { userInfoData } = useStore() as unknown as { userInfoData: any };

  const local = useMemo(() => {
    const storage = getStorage();
    if (!handle || !storage) return { baselineMs: null, kind: "same-day" as const };
    return readVisit(storage, handle, Date.now());
  }, [handle]);

  useEffect(() => {
    const storage = getStorage();
    if (!handle || !storage) return;
    const now = Date.now();
    commitVisit(storage, handle, now, useUsernameStore.getState().myHandle);
    const kind = commitVisitor(storage, now);
    if (kind === "new") countMetric("visit:new");
    else if (kind === "returned") countMetric("visit:returned");
  }, [handle]);

  const canonical: string | null =
    handle &&
    typeof userInfoData?.result?.[0]?.handle === "string" &&
    userInfoData.result[0].handle.toLowerCase() === handle.toLowerCase()
      ? userInfoData.result[0].handle
      : null;
  const needsSnapshot = Boolean(handle) && local.baselineMs === null;

  const [snapshot, setSnapshot] = useState<{ handle: string; ms: number | null } | null>(null);
  useEffect(() => {
    if (!needsSnapshot || !canonical) return;
    let current = true;
    snapshotBaseline(canonical).then((ms) => {
      if (current) setSnapshot({ handle: canonical.toLowerCase(), ms });
    });
    return () => {
      current = false;
    };
  }, [needsSnapshot, canonical]);

  if (!handle) return READY_EMPTY;
  if (local.baselineMs !== null) {
    return { status: "ready", baselineSec: Math.floor(local.baselineMs / 1000), source: "visit" };
  }
  if (typeof userInfoData === "string") return READY_EMPTY;
  if (!canonical || snapshot?.handle !== canonical.toLowerCase()) {
    return { status: "pending", baselineSec: null, source: null };
  }
  if (snapshot.ms === null) return READY_EMPTY;
  return { status: "ready", baselineSec: Math.floor(snapshot.ms / 1000), source: "snapshot" };
}
