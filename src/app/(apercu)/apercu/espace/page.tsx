// The faces a loyalty card can be printed in.
import "@/features/experience/fonts";
import {
  HubPreview,
  type HubPreviewState,
} from "@/features/client-hub/fixtures/hub-preview";

export const metadata = { title: "Espace client · Aperçu" };

// One visit of a fictional customer: nothing is sent, no card is read.
// ?etat=reste|domicile|regle|rendu|lent (lent: no answer ever comes), or an
// upcoming one to cancel: annuler|garde; annule: cancelled and given back; remis: by
// hand; questions: something to answer before coming; niveaux: her loyalty
// page, with a level and a link to share; accueil: her home.
// ?carte=Bonbon (or another starting point): the card her pro made.
const STATES: HubPreviewState[] = [
  "reste",
  "domicile",
  "regle",
  "rendu",
  "lent",
  "annuler",
  "garde",
  "carte",
  "annule",
  "remis",
  "questions",
  "niveaux",
  "accueil",
];

export default async function HubPreviewPage({
  searchParams,
}: PageProps<"/apercu/espace">) {
  const { etat } = await searchParams;
  return <HubPreview state={STATES.find((id) => id === etat) ?? "reste"} />;
}
