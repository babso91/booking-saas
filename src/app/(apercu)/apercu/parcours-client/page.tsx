import type { Metadata } from "next";

import { ClientJourneysUniversesPreview } from "@/features/client-journeys/components/universes-preview";

export const metadata: Metadata = {
  title: "Aperçu multi-univers — Parcours client",
  robots: { index: false },
};

export default function ClientJourneysPreviewPage() {
  return <ClientJourneysUniversesPreview />;
}
