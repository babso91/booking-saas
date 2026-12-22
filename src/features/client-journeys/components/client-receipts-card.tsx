"use client";

import {
  formatEuroCents,
  isSafeHubReceiptPath,
  type ClientReceiptItem,
} from "../model";

export type ClientReceiptsCardProps = {
  receipts: ClientReceiptItem[];
};

const KIND_LABELS: Record<ClientReceiptItem["kind"], string> = {
  invoice: "Facture",
  deposit_receipt: "Reçu d’avance",
  attestation: "Attestation",
};

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Client Hub card listing private invoices / deposit receipts (#198).
 * Only renders a download link when the path is a safe relative /api/client-hub/receipts URL.
 */
export function ClientReceiptsCard({ receipts }: ClientReceiptsCardProps) {
  if (receipts.length === 0) return null;

  return (
    <section
      aria-label="Mes factures et reçus"
      className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[20px] leading-tight text-ink">
          Mes factures et reçus
        </h2>
        <span className="inline-flex h-6 items-center rounded-full bg-sand px-2.5 text-[12px] font-semibold text-ink-soft">
          {receipts.length} {receipts.length > 1 ? "documents" : "document"}
        </span>
      </div>

      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-paper">
        {receipts.map((item) => {
          const safeLink = isSafeHubReceiptPath(item.downloadPath);
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-5 items-center rounded-full bg-accent-soft px-2 text-[11.5px] font-semibold text-accent-strong">
                    {KIND_LABELS[item.kind]}
                  </span>
                  <span className="font-mono text-[12.5px] text-ink-muted">
                    {item.number}
                  </span>
                </div>
                <p className="mt-1 truncate text-[14.5px] font-medium text-ink">
                  {item.serviceName}
                </p>
                <p className="text-[12.5px] text-ink-muted">
                  {formatShortDate(item.issuedAt)}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[14.5px] font-semibold text-ink">
                  {formatEuroCents(item.amountCents, item.currency)}
                </span>
                {safeLink ? (
                  <a
                    href={item.downloadPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center rounded-xl border border-line-strong bg-paper-raised px-3 text-[13px] font-semibold text-ink transition-colors hover:bg-sand"
                  >
                    PDF
                  </a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
