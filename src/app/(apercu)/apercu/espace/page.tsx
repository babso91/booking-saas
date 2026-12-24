import {
  HubPreview,
  type HubPreviewState,
} from "@/features/client-hub/fixtures/hub-preview";

export const metadata = { title: "Espace client · Aperçu" };

// One past visit of a fictional customer: nothing is sent, no card is read.
// ?etat=reste|domicile|regle|rendu|lent (lent: no answer ever comes).
const STATES: HubPreviewState[] = [
  "reste",
  "domicile",
  "regle",
  "rendu",
  "lent",
];

export default async function HubPreviewPage({
  searchParams,
}: PageProps<"/apercu/espace">) {
  const { etat } = await searchParams;
  return <HubPreview state={STATES.find((id) => id === etat) ?? "reste"} />;
}
