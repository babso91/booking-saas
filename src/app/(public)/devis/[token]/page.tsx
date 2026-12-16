import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicQuoteView } from "@/features/group-quotes/components/public-quote-view";
import { getPublicGroupQuote } from "@/features/group-quotes/data";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Devis",
  robots: { index: false, follow: false },
};

export default async function PublicQuotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let quote;
  try {
    quote = await getPublicGroupQuote(
      createAdminSupabaseClient() as AppSupabaseClient,
      token,
    );
  } catch {
    notFound();
  }
  return <PublicQuoteView initialQuote={quote} token={token} />;
}
