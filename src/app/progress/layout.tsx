import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Codeforces progress by month",
  description: "Problems solved per month, solved count at each problem rating, streaks and rating change for any Codeforces handle.",
  path: "/progress",
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
