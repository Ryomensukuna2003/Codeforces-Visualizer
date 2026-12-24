import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HANDLE_RE } from "@/lib/analytics";
import { Redirect } from "./Redirect";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  if (!HANDLE_RE.test(handle)) return {};
  return {
    title: `${handle} on Codeforces — rating and solved problems`,
    description: `Rating graph, solved problems and contest history for ${handle}, read from the public Codeforces API.`,
    robots: { index: false, follow: true },
    alternates: { canonical: `/u/${handle}` },
  };
}

export default async function SharedDossier({ params }: Props) {
  const { handle } = await params;
  if (!HANDLE_RE.test(handle)) notFound();
  return <Redirect handle={handle} />;
}
