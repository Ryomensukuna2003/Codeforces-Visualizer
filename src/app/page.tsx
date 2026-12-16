"use client";

import dynamic from "next/dynamic";
import { useUsernameStore } from "@/components/Providers/contextProvider";
import { Landing } from "@/components/dossier/Landing";
import { LoadFailed } from "@/components/dossier/primitives";
import Skeleton_Fragment from "@/components/skeleton-components";
import { CompetitiveProgrammingQuotes } from "@/components/CP-Quotes";

const CodeforcesVisualizerComponent = dynamic(
  () => import("../components/codeforces-visualizer").then((m) => m.CodeforcesVisualizerComponent, () => LoadFailed),
  { loading: () => <Skeleton_Fragment verdict={<CompetitiveProgrammingQuotes />} /> }
);

/**
 * `/` is two states of one route, not two routes: the cover sheet until there is
 * a handle, the dossier once there is. Keeping it on `/` is what lets a shared
 * `/?handle=…` link land on the thing it names, and keeps the canonical URL and
 * the share card pointing at one page.
 */
export default function Home() {
  const { username } = useUsernameStore() as unknown as { username: string };

  return username ? <CodeforcesVisualizerComponent /> : <Landing />;
}
