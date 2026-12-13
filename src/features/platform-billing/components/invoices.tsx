"use client";

import { useState } from "react";

import { euros, longDate } from "@/features/platform-billing/model";
import type { ActionResult } from "@/lib/errors";

export type Invoice = {
  invoiceId: string;
  periodStart: string;
  periodEnd: string;
  status: "preparing" | "issued" | "unavailable";
  amountMinor: number | null;
  currency: string;
  /** Stripe's PDF (contract lot 6); null when simulated or Stripe made none. */
  pdfUrl?: string | null;
};

export type OpenPortal = () => Promise<ActionResult<{ url: string }>>;

const statusWord: Record<Invoice["status"], string> = {
  issued: "Payée",
  preparing: "En préparation",
  unavailable: "Indisponible",
};

/**
 * « Mes factures » and « Gérer mon paiement » (docs/PLATFORM_BILLING_CONTRACT.md:
 * listInvoicesAction, openBillingPortalAction). The portal changes her card on
 * Stripe's own page and comes back to /app/abonnement; it exists only once she
 * has paid, so without `openPortal` the button is not offered.
 */
export function Invoices({
  invoices,
  openPortal,
}: {
  invoices: Invoice[];
  openPortal?: OpenPortal;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function manage() {
    if (!openPortal || busy) return;
    setBusy(true);
    setError(null);
    const result = await openPortal();
    if (result.ok) {
      window.location.assign(result.data.url);
      return;
    }
    setError(result.error.message);
    setBusy(false);
  }

  if (!invoices.length && !openPortal) return null;

  return (
    <section aria-labelledby="invoices-title" className="mt-10">
      <h2
        id="invoices-title"
        className="text-[20px] font-semibold tracking-[-0.01em] text-[#141414]"
      >
        Mes factures
      </h2>
      {invoices.length ? (
        <ul className="mt-3 divide-y divide-black/[0.07] overflow-hidden rounded-[20px] bg-white">
          {invoices.map((invoice) => (
            <li
              key={invoice.invoiceId}
              className="flex items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[#141414]">
                  {longDate(invoice.periodStart)}
                </p>
                <p className="text-[13px] text-black/55">
                  Jusqu’au {longDate(invoice.periodEnd)} ·{" "}
                  {statusWord[invoice.status]}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-[15px] font-semibold text-[#141414] tabular-nums">
                  {invoice.amountMinor === null
                    ? "—"
                    : euros(invoice.amountMinor, invoice.currency)}
                </span>
                {invoice.pdfUrl?.startsWith("https://") ? (
                  <a
                    href={invoice.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Facture PDF du ${longDate(invoice.periodStart)}`}
                    className="flex h-11 items-center rounded-full border border-black/15 px-3.5 text-[13px] font-semibold text-[#141414] active:scale-[0.97]"
                  >
                    PDF
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] text-black/60">
          Aucune facture pour l’instant.
        </p>
      )}
      {openPortal ? (
        <>
          <button
            type="button"
            onClick={() => void manage()}
            disabled={busy}
            aria-busy={busy}
            className="mt-4 flex h-12 w-full items-center justify-center rounded-full border border-black/15 text-[15px] font-semibold text-[#141414] transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? "Ouverture…" : "Gérer mon paiement"}
          </button>
          <p className="mt-2 text-center text-[12.5px] text-black/45">
            Ta carte se change sur la page sécurisée de Stripe.
          </p>
          {error ? (
            <p
              role="alert"
              className="mt-2 text-center text-[14px] text-[#B3261E]"
            >
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
