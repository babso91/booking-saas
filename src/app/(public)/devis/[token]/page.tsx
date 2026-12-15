import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicQuoteView } from "@/features/group-quotes/components/public-quote-view";
import { verifySignedQuoteToken } from "@/features/group-quotes/signing";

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
  const verified = verifySignedQuoteToken(token);
  if (!verified.ok) {
    notFound();
  }
  return (
    <PublicQuoteView payload={verified.payload} expired={verified.expired} />
  );
}
