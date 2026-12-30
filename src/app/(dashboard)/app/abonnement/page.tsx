import type { Metadata } from "next";
import Link from "next/link";

import { requireReadyBusiness } from "@/features/auth/data/guards";
import {
  getBillingSummaryAction,
  getPaymentCardAction,
  listInvoicesAction,
  listOffersAction,
  openBillingPortalAction,
  startPaymentAction,
} from "@/features/platform-billing/actions";
import {
  CancelSubscription,
  SubscriptionNotice,
} from "@/features/platform-billing/components/cancellation";
import {
  Invoices,
  type Invoice,
} from "@/features/platform-billing/components/invoices";
import {
  LeavingQuestion,
  TrialQuestion,
} from "@/features/platform-billing/components/feedback";
import { PaymentReturn } from "@/features/platform-billing/components/payment-return";
import { getStripeEnv } from "@/lib/env/server";
import {
  GivenSignature,
  PlanCheckout,
} from "@/features/platform-billing/components/plan-checkout";
import {
  signatureGiven,
  type Offer,
  type Summary,
} from "@/features/platform-billing/model";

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
  const owner = business.role === "owner";
  const [offers, summary, card, invoices] = await Promise.all([
    listOffersAction(),
    getBillingSummaryAction(),
    owner ? getPaymentCardAction() : null,
    owner ? listInvoicesAction() : null,
  ]);
  // A saved card means she has paid once: her plan can change, her portal exists.
  const paidBefore = Boolean(card?.ok && card.data);
  const said = summary.ok ? (summary.data as unknown as Summary) : null;
  const neverPaid = Boolean(
    card?.ok &&
    !card.data &&
    invoices?.ok &&
    !(invoices.data as unknown as Invoice[]).length,
  );
  // Leaving, she is asked why, not twice.
  const asked =
    said?.trialFeedbackDue && !said.cancellation ? <TrialQuestion /> : null;
  // Her page stopped: what opens it again comes first.
  const askedLast = Boolean(said?.bookingStopsAt);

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
        {!owner ? (
          <p className="mx-auto max-w-[440px] text-[15px] text-black/65">
            Seule la personne propriétaire du compte peut choisir et payer
            l’offre.
          </p>
        ) : !offers.ok || !summary.ok ? (
          <p
            role="alert"
            className="mx-auto max-w-[440px] text-[15px] text-black/65"
          >
            Ton abonnement n’a pas pu être chargé. Réessaie dans un instant.
          </p>
        ) : said && signatureGiven(said, neverPaid) ? (
          <GivenSignature />
        ) : paiement === "ok" ? (
          <PaymentReturn
            initial={summary.data as unknown as Summary}
            offers={(offers.data as unknown as { offers: Offer[] }).offers}
            readCard={getPaymentCardAction}
          />
        ) : (
          <>
            {paidBefore ? (
              <SubscriptionNotice
                summary={summary.data as unknown as Summary}
              />
            ) : null}
            <LeavingQuestion stopping={Boolean(said?.cancellation)} />
            {askedLast ? null : asked}
            <PlanCheckout
              offers={(offers.data as unknown as { offers: Offer[] }).offers}
              summary={summary.data as unknown as Summary}
              paidBefore={paidBefore}
              startPayment={getStripeEnv() ? startPaymentAction : undefined}
              interrupted={paiement === "annule"}
              footer={
                <>
                  {askedLast && asked ? (
                    <div className="mt-8">{asked}</div>
                  ) : null}
                  <Invoices
                    invoices={
                      invoices?.ok
                        ? (invoices.data as unknown as Invoice[])
                        : []
                    }
                    openPortal={
                      paidBefore ? openBillingPortalAction : undefined
                    }
                  />
                  {paidBefore ? (
                    <CancelSubscription
                      summary={summary.data as unknown as Summary}
                    />
                  ) : null}
                </>
              }
            />
          </>
        )}
      </main>
    </div>
  );
}
