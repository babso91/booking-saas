import { DashboardMediaProvider } from "@/features/appearance/components/dashboard-media-provider";
import {
  defaultAppearance,
  parseAppearance,
} from "@/features/appearance/appearance";
import { AppearanceProvider } from "@/features/appearance/components/appearance-provider";
import { defaultFinish, finishOptions } from "@/features/appearance/finish";
import { DashboardPreview } from "@/features/dashboard/fixtures/dashboard-preview";

export const metadata = { title: "Higani · Aperçu du dashboard" };

export default async function Preview({
  searchParams,
}: PageProps<"/apercu/dashboard">) {
  const query = await searchParams;
  const initial =
    typeof query.apparence === "string"
      ? parseAppearance(query.apparence)
      : {
          ...defaultAppearance,
          style: "studio" as const,
          mode: "glass" as const,
        };
  return (
    <DashboardMediaProvider>
      <AppearanceProvider
        initial={initial}
        initialFinish={{
          ...defaultFinish,
          opening:
            finishOptions.shape.opening.safeParse(query.ouverture).data ??
            defaultFinish.opening,
          tabs:
            finishOptions.shape.tabs.safeParse(query.onglets).data ?? "orbit",
          lighting:
            finishOptions.shape.lighting.safeParse(query.lumiere).data ??
            defaultFinish.lighting,
          backdrop:
            finishOptions.shape.backdrop.safeParse(query.fond).data ?? "plain",
        }}
      >
        <DashboardPreview />
      </AppearanceProvider>
    </DashboardMediaProvider>
  );
}
