import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";

import { resolvePublicCode } from "@/features/public-address/data";
import { createPublicSupabaseClient } from "@/lib/supabase/public";

// The address printed in her QR code (docs/PUBLIC_ADDRESS_CONTRACT.md),
// resolved at each scan; nothing about the scan is kept.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Réservation",
  robots: { index: false },
};

export default async function PublicCodePage({
  params,
}: PageProps<"/Q/[code]">) {
  const target = await resolvePublicCode(
    createPublicSupabaseClient(),
    (await params).code,
  );
  if (!target) notFound();
  redirect(target as Route);
}
