import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HANDLE_RE } from "@/lib/analytics";
import { SITE_NAME } from "@/lib/seo";
import { Redirect } from "./Redirect";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  if (!HANDLE_RE.test(handle)) return {};
  const title = `${handle} on Codeforces — rating and solved problems`;
  const description = `Rating graph, solved problems and contest history for ${handle}, read from the public Codeforces API.`;
  // Link previews read og:title and twitter:title, not <title>. The root
  // layout's openGraph object is replaced, not merged, so it is restated here.
  return {
    title,
    description,
    robots: { index: false, follow: true },
    alternates: { canonical: `/u/${handle}` },
    openGraph: {
      type: "profile",
      locale: "en_US",
      siteName: SITE_NAME,
      url: `/u/${handle}`,
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharedDossier({ params }: Props) {
  const { handle } = await params;
  if (!HANDLE_RE.test(handle)) notFound();
  return <Redirect handle={handle} />;
}
