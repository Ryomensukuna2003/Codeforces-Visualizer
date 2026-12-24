import Link from "next/link";
import { PageHeader } from "@/components/dossier/primitives";
import { NAV } from "@/lib/dossier";

export default function NotFound() {
  return (
    <>
      <PageHeader eyebrow="404" title="No such page" />
      <div className="px-5 py-10">
        <p className="max-w-[62ch] text-body text-muted-foreground">
          This address is not part of CF Stats. The sections are:
        </p>
        <ul className="mt-4 max-w-[62ch]">
          {NAV.map((item) => (
            <li key={item.href} className="border-b border-hair">
              <Link
                href={item.href}
                className="flex min-h-[44px] items-center gap-4 text-body text-foreground underline underline-offset-4"
              >
                <span className="w-6 shrink-0 font-display text-meta text-faint no-underline">
                  {item.num}
                </span>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
