import {
  FarewellPreview,
  PlanPreview,
  TrialFeedbackPreview,
} from "@/features/platform-billing/fixtures/plan-preview";

export const metadata = { title: "Abonnement · Aperçu" };

// ?jours=9 (free days left, 0: the page stopped), ?retour=1 (card given),
// ?depart=1 (just cancelled, the question asked on leaving),
// ?avis=1 (the trial is over, « alors, t’as kiffé ? »).
export default async function PlanPreviewPage({
  searchParams,
}: PageProps<"/apercu/abonnement">) {
  const { jours, retour, depart, avis } = await searchParams;
  return (
    <main className="min-h-dvh bg-[#F3F1EC] px-5 py-8">
      {depart ? (
        <FarewellPreview />
      ) : avis ? (
        <TrialFeedbackPreview />
      ) : (
        <PlanPreview
          key={String(jours)}
          daysLeft={Number(jours ?? 9)}
          paid={retour === "1"}
        />
      )}
    </main>
  );
}
