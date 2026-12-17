import type { Metadata } from "next";

import { WaitlistOfferClient } from "@/features/autofill/components/waitlist-offer-client";

export const metadata: Metadata = {
  title: "Créneau libéré · Liste d’attente",
  robots: { index: false, follow: false },
};

export default async function WaitlistOfferPage({
  params,
}: {
  params: Promise<{ offerId: string }>;
}) {
  const { offerId } = await params;
  return <WaitlistOfferClient offerId={offerId} />;
}
