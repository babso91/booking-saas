"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

// Any page of her area that could not be read: said, with a way back. A page
// never shows an empty list, or settings she could save over hers, instead.
export default function AreaError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="font-display text-[34px] leading-[1.05] text-ink">
        Cette page n’a pas pu s’ouvrir.
      </h1>
      <p role="alert" className="text-[16px] leading-relaxed text-ink-soft">
        Rien n’est perdu : tes informations sont intactes. Réessaie dans un
        instant.
      </p>
      <Button fullWidth className="mt-3" onClick={() => retry()}>
        Réessayer
      </Button>
      <Link
        href="/app"
        className="flex h-11 items-center justify-center text-[15px] font-medium text-ink-soft hover:text-ink"
      >
        Revenir à l’agenda
      </Link>
    </main>
  );
}
