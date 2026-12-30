import {
  sampleCatalog,
  sampleSite,
} from "@/features/experience/fixtures/sample-sites";
import { PaymentPreview } from "@/features/experience/fixtures/payment-preview";
import { siteFontClasses } from "@/features/experience/fonts";
import { publicView } from "@/features/experience/published";
import type { PaymentPolicy } from "@/features/public-booking/client/api";
import { businessToday } from "@/features/public-booking/client/business-time";
import { livingWorld, livingWorldIds } from "@/features/sites/living";
import type { UniverseId } from "@/features/sites/universes";

export const metadata = { title: "Paiement · Aperçu" };

// Paying to book, on a fictional site: nothing is sent, no card is read.
// ?regle=acompte|arrhes|total|empreinte|aucune (none: with the waiting list)
// |demande (approved first, photos welcome), ?univers=mila|alma|nail-lab (none: the
// plain booking page), ?vivant=nuee (a living universe over it), ?pause=1.
const revision = "50000000-0000-4000-8000-000000000001";
const RULES: Record<string, PaymentPolicy> = {
  acompte: {
    mode: "deposit",
    label: "acompte",
    unit: "percent",
    value: 30,
    keepOnTime: 50,
    keepLate: 100,
    cancelLeadMinutes: 1440,
    revision,
  },
  arrhes: {
    mode: "deposit",
    label: "arrhes",
    unit: "cents",
    value: 2000,
    keepOnTime: 100,
    keepLate: 100,
    cancelLeadMinutes: 1440,
    revision,
  },
  total: {
    mode: "deposit",
    label: "total",
    unit: "percent",
    value: 100,
    balanceOnline: false,
    keepOnTime: 0,
    keepLate: 30,
    cancelLeadMinutes: 2880,
    revision,
  },
  empreinte: {
    mode: "card_hold",
    label: "fee",
    unit: "cents",
    value: 2000,
    delayDays: 2,
    automatic: false,
    revision,
  },
};
const UNIVERSES: UniverseId[] = ["mila", "alma", "nail-lab"];

export default async function PaymentPreviewPage({
  searchParams,
}: PageProps<"/apercu/paiement">) {
  const { regle, univers, vivant, pause } = await searchParams;
  const universe = UNIVERSES.find((id) => id === univers);
  const world = livingWorldIds.find((id) => id === vivant);
  const config = universe
    ? publicView({
        versionId: "apercu",
        number: 1,
        publishedAt: "2026-11-05T10:00:00.000Z",
        plan: "signature",
        schemaVersion: 1,
        config: {
          ...sampleSite(universe),
          ...(world
            ? {
                living: {
                  world,
                  tint: livingWorld(world).tints({})[0]![1],
                  options: {},
                },
              }
            : {}),
        },
        unavailableAssets: [],
      })
    : null;
  return (
    <PaymentPreview
      policy={
        regle === "aucune" || regle === "demande"
          ? { mode: "none" }
          : (RULES[String(regle)] ?? RULES.acompte!)
      }
      business={{
        slug: "apercu-paiement",
        name: config?.brand.name || "Studio Mila",
        description: null,
        location: "Lyon",
        logoPath: null,
        timezone: "Europe/Paris",
        cancellationPolicy: null,
        currency: "EUR",
        slotIntervalMinutes: 15,
        minimumBookingNoticeMinutes: 0,
        today: businessToday("Europe/Paris"),
        maximumBookingAdvanceDays: 30,
        waitlistEnabled: regle === "aucune",
        clientTerm: "client",
        requireClientPhone: false,
      }}
      catalog={
        regle === "demande"
          ? {
              ...sampleCatalog,
              groups: sampleCatalog.groups.map((group) => ({
                ...group,
                services: group.services.map((service, index) =>
                  index === 0
                    ? {
                        ...service,
                        requiresApproval: true,
                        photoPrompt:
                          "Une photo de près et une de loin, à la lumière du jour.",
                      }
                    : service,
                ),
              })),
            }
          : sampleCatalog
      }
      config={config}
      fontClasses={siteFontClasses}
      paused={pause === "1"}
    />
  );
}
