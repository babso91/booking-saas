import type { Metadata } from "next";
import Link from "next/link";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import {
  getBillingSummaryAction,
  listOffersAction,
} from "@/features/platform-billing/actions";
import { PaymentReturn } from "@/features/platform-billing/components/payment-return";
import { PlanCheckout } from "@/features/platform-billing/components/plan-checkout";
import type { Offer, Summary } from "@/features/platform-billing/model";

export const metadata: Metadata = {
  title: "Mon abonnement",
};

// Her Higani subscription (docs/PLATFORM_BILLING_CONTRACT.md): choose,
// pay through Stripe, come back here (`?paiement=ok|annule`). The owner acts;
// the server's quote sets every amount.
export default async function SubscriptionPage({
  searchParams,
}: PageProps<"/app/abonnement">) {
  const { business } = await requireReadyBusiness();
  const { paiement } = await searchParams;
  const [offers, summary] = await Promise.all([
    listOffersAction(),
    getBillingSummaryAction(),
  ]);

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-[#F3F1EC] px-5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-[max(env(safe-area-inset-bottom),2rem)]">
      <header className="mx-auto flex h-14 w-full max-w-[440px] items-center">
        <Link
          href="/app"
          className="-ml-1 flex h-11 items-center gap-1.5 rounded-full bg-[#141414] pr-4 pl-3 text-[14px] font-semibold text-white transition-transform active:scale-[0.97]"
        >
          <span aria-hidden="true">←</span>Tableau de bord
        </Link>
      </header>
      <main className="flex flex-1 flex-col pt-6">
        {business.role !== "owner" ? (
          <p className="mx-auto max-w-[440px] text-[15px] text-black/65">
            Seule la propriétaire du compte peut choisir et payer l’offre.
          </p>
        ) : !offers.ok || !summary.ok ? (
          <p
            role="alert"
            className="mx-auto max-w-[440px] text-[15px] text-black/65"
          >
            Ton abonnement n’a pas pu être chargé. Réessaie dans un instant.
          </p>
        ) : paiement === "ok" ? (
          <PaymentReturn
            initial={summary.data as unknown as Summary}
            offers={(offers.data as unknown as { offers: Offer[] }).offers}
          />
        ) : (
          <PlanCheckout
            offers={(offers.data as unknown as { offers: Offer[] }).offers}
            summary={summary.data as unknown as Summary}
            // shortcut: no card yet means never paid, and no Stripe means the
            // change waits; once #179 merges, pass getPaymentCardAction() !==
            // null, startPaymentAction, and readCard to PaymentReturn.
            paidBefore={false}
            interrupted={paiement === "annule"}
          />
        )}
      </main>
    </div>
  );
}
