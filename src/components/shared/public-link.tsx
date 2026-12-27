"use client";

import { useRef, useState } from "react";

import { BookingHost } from "@/components/shared/booking-host";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { CODE_LINK_PARAM } from "@/features/public-booking/client/use-offer";
import { cn } from "@/lib/cn";

/**
 * Her public page (/b/[slug]): her published site, or her booking page
 * while none is published. Clients book there without an account, so the
 * address is a real link she can open and copy to share.
 */
export function PublicLink({
  slug,
  code,
  className,
}: {
  slug: string;
  /** A promotional code, already filled in for whoever opens the link. */
  code?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const address = useRef<HTMLAnchorElement>(null);
  const path = `/b/${slug}${code ? `?${CODE_LINK_PARAM}=${code}` : ""}`;

  async function copy() {
    try {
      // The origin she is on is the one her clients reach: no build variable.
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied("yes");
    } catch {
      // Clipboard refused: select the address so she can copy it by hand.
      const range = document.createRange();
      if (address.current) range.selectNodeContents(address.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setCopied("failed");
    }
    window.setTimeout(() => setCopied(null), 2500);
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-3",
        className,
      )}
    >
      <p className="flex min-w-0 flex-1 basis-44 flex-col gap-1">
        <span className="text-[13px] text-ink-soft">
          {code
            ? "Ta page, avec le code déjà rempli"
            : "Ta page de réservation"}
        </span>
        <a
          ref={address}
          href={path}
          target="_blank"
          rel="noopener"
          className="text-[15.5px] leading-snug font-semibold wrap-anywhere text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
        >
          <BookingHost />
          {path}
          <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
        </a>
      </p>
      <button
        type="button"
        onClick={copy}
        aria-label="Copier le lien"
        className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-paper transition-colors hover:bg-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {copied === "yes" ? <CheckIcon size={17} /> : <CopyIcon size={17} />}
        {copied === "yes" ? "Copié" : "Copier"}
      </button>
      <span
        role="status"
        className={
          copied === "failed" ? "text-[13px] text-ink-soft" : "sr-only"
        }
      >
        {copied === "yes"
          ? "Lien copié"
          : copied === "failed"
            ? "Adresse sélectionnée : copie-la"
            : ""}
      </span>
    </div>
  );
}
