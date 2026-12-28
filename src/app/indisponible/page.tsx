import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { AuthHeading } from "@/features/auth/components/auth-heading";
import { AuthShell } from "@/features/auth/components/auth-shell";

export const viewport: Viewport = { themeColor: "#090b11" };

export const metadata: Metadata = {
  title: "Connexion momentanément indisponible",
  robots: { index: false },
};

// Where the guards send a visitor when Supabase Auth cannot be reached
// (src/features/auth/data/guards.ts): a temporary error, not a sign-out.
// Her session cookies are untouched; going back to /app checks again.
export default function AuthUnavailable() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-8">
        <AuthHeading
          title={
            <>
              Une seconde. <em className="block">On revient.</em>
            </>
          }
        >
          Le service de connexion ne répond pas pour le moment. Ta session reste
          ouverte et tes informations sont intactes.
        </AuthHeading>
        <Link
          data-main=""
          className="inline-flex h-14 w-full items-center justify-center text-base transition-transform active:scale-[0.985]"
          href="/app"
        >
          Réessayer
        </Link>
      </div>
    </AuthShell>
  );
}
