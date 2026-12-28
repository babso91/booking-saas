import type { Viewport } from "next";
import Link from "next/link";

import { AuthHeading } from "@/features/auth/components/auth-heading";
import { AuthShell } from "@/features/auth/components/auth-shell";

export const viewport: Viewport = { themeColor: "#090b11" };

export default function NotFound() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-8">
        <AuthHeading
          title={
            <>
              Il n’y a rien ici. <em className="block">Que la nuit.</em>
            </>
          }
        >
          Cette page n’existe pas : le lien est peut-être incomplet.
        </AuthHeading>
        <Link
          className="inline-flex h-14 w-full items-center justify-center rounded-2xl bg-ink text-base font-medium text-paper-raised transition-transform active:scale-[0.985]"
          href="/"
        >
          Revenir à l’accueil
        </Link>
      </div>
    </AuthShell>
  );
}
