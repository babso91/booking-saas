import type { Metadata } from "next";

import { WaitlistConfirmClient } from "@/features/autofill/components/waitlist-confirm-client";

export const metadata: Metadata = {
  title: "Confirmer la liste d’attente",
  robots: { index: false, follow: false },
};

export default function WaitlistConfirmPage() {
  return <WaitlistConfirmClient />;
}
