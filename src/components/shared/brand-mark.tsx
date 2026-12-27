import Link from "next/link";

import { brand } from "@/lib/brand";
import { cn } from "@/lib/cn";

export function BrandMark({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex items-center gap-2.5 text-ink", className)}
      aria-label={`${brand.name} — accueil`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- its own export, already small */}
      <img src="/brand/fleur.webp" alt="" width="30" height="27" />
      <span className="font-display text-[22px] leading-none tracking-[-0.01em]">
        {brand.name}
      </span>
    </Link>
  );
}
