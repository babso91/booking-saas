"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import {
  depositLegalSummary,
  formatQuoteDuration,
  formatQuoteEuros,
  type GroupQuoteDto,
} from "../model";
import { publicQuoteErrorMessage } from "../request-id";

export function PublicQuoteView({
  initialQuote,
  token,
}: {
  initialQuote: GroupQuoteDto;
  token: string;
}) {
  const [quote, setQuote] = useState<GroupQuoteDto>(initialQuote);
  const [acceptState, setAcceptState] = useState<ButtonState>("idle");
  const [error, setError] = useState<string | null>(null);

  const { draft, totals, businessName, businessSlug, issuedAt, expiresAt } =
    quote;

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));

  async function handleAccept() {
    setError(null);
    setAcceptState("loading");
    try {
      const response = await fetch(
        `/api/public/quotes/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
      const body = (await response.json().catch(() => null)) as {
        data?: GroupQuoteDto;
        error?: { code?: string };
      } | null;

      if (!response.ok || !body?.data) {
        setAcceptState("idle");
        setError(publicQuoteErrorMessage(body?.error?.code));
        return;
      }
      setQuote(body.data);
      setAcceptState("success");
    } catch {
      setAcceptState("idle");
      setError(publicQuoteErrorMessage());
    }
  }

  return (
    <main className="min-h-screen bg-paper px-4 py-8 text-ink sm:px-6">
      <article className="mx-auto flex max-w-2xl flex-col gap-6 rounded-3xl border border-line bg-paper-raised p-6 shadow-sm sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
              Devis · {businessName}
            </p>
            <h1 className="font-display mt-1 text-[26px] leading-tight text-ink sm:text-[30px]">
              {draft.title}
            </h1>
            {draft.clientName ? (
              <p className="mt-1 text-[14px] text-ink-soft">
                Préparé pour <strong>{draft.clientName}</strong>
              </p>
            ) : null}
          </div>
          <div className="text-right text-[12.5px] text-ink-muted">
            <p>Émis le {fmtDate(issuedAt)}</p>
            <p>Valable jusqu’au {fmtDate(expiresAt)}</p>
          </div>
        </header>

        {quote.status === "accepted" ? (
          <Notice tone="success" title="Devis accepté">
            Votre accord a bien été enregistré
            {quote.acceptedAt ? ` le ${fmtDate(quote.acceptedAt)}` : ""}. Vous
            pouvez maintenant convenir de votre créneau avec {businessName}.
          </Notice>
        ) : null}

        {quote.status === "revoked" ? (
          <Notice tone="warning" title="Devis retiré">
            Ce devis a été retiré par {businessName} et ne peut plus être
            accepté. Contactez l’établissement pour recevoir une nouvelle
            proposition.
          </Notice>
        ) : null}

        {quote.status === "expired" ? (
          <Notice tone="warning" title="Devis expiré">
            Ce devis a dépassé sa date de validité. Contactez {businessName}{" "}
            pour obtenir une version actualisée.
          </Notice>
        ) : null}

        {error ? <Notice tone="error">{error}</Notice> : null}

        {draft.eventDate || draft.locationNote ? (
          <div className="grid gap-3 rounded-2xl bg-sand p-4 text-[13.5px] sm:grid-cols-2">
            {draft.eventDate ? (
              <div>
                <span className="block text-[11.5px] font-semibold text-ink-muted uppercase">
                  Date souhaitée
                </span>
                <span className="font-medium text-ink">{draft.eventDate}</span>
              </div>
            ) : null}
            {draft.locationNote ? (
              <div>
                <span className="block text-[11.5px] font-semibold text-ink-muted uppercase">
                  Lieu
                </span>
                <span className="font-medium text-ink">
                  {draft.locationNote}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        <section aria-label="Détail des prestations">
          <ul className="divide-y divide-line rounded-2xl border border-line bg-paper">
            {draft.lines.map((line) => (
              <li
                key={line.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold text-ink">
                    {line.label}
                  </p>
                  <p className="text-[12.5px] text-ink-soft">
                    {line.quantity} ×{" "}
                    {formatQuoteEuros(line.unitPriceCents, draft.currency)} ·{" "}
                    {formatQuoteDuration(
                      line.quantity * line.unitDurationMinutes,
                    )}
                  </p>
                </div>
                <p className="text-[15px] font-bold text-ink tabular-nums">
                  {formatQuoteEuros(
                    line.quantity * line.unitPriceCents,
                    draft.currency,
                  )}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-2 rounded-2xl bg-sand p-4 text-[14px]">
          <div className="flex justify-between text-ink-soft">
            <span>Durée totale estimée</span>
            <span className="font-semibold text-ink tabular-nums">
              {formatQuoteDuration(totals.totalDurationMinutes)}
            </span>
          </div>
          {totals.discountCents > 0 ? (
            <div className="flex justify-between text-success-strong">
              <span>Remise ({draft.discountPercent} %)</span>
              <span className="tabular-nums">
                −{formatQuoteEuros(totals.discountCents, draft.currency)}
              </span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-line pt-2 text-[18px] font-bold text-ink">
            <span>Total</span>
            <span className="tabular-nums">
              {formatQuoteEuros(totals.totalCents, draft.currency)}
            </span>
          </div>
          {totals.depositCents > 0 ? (
            <div className="flex justify-between text-[14px] font-semibold text-accent-strong">
              <span>
                {draft.depositMode === "arrhes" ? "Arrhes" : "Acompte"} prévu(s)
                ({draft.depositPercent} %)
              </span>
              <span className="tabular-nums">
                {formatQuoteEuros(totals.depositCents, draft.currency)}
              </span>
            </div>
          ) : null}
        </section>

        <p className="text-[12.5px] leading-relaxed text-ink-soft">
          {depositLegalSummary(
            draft.depositMode,
            totals.depositCents,
            draft.currency,
          )}
        </p>

        {draft.notes ? (
          <p className="rounded-2xl border border-line bg-paper p-3.5 text-[13.5px] text-ink-soft">
            {draft.notes}
          </p>
        ) : null}

        <footer className="flex flex-wrap items-center justify-between gap-3 pt-2 print:hidden">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => window.print()}
          >
            Imprimer / Enregistrer en PDF
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {quote.status === "sent" ? (
              <Button
                type="button"
                variant="primary"
                size="md"
                state={acceptState}
                loadingLabel="Validation…"
                successLabel="Accepté"
                onClick={() => void handleAccept()}
              >
                Accepter ce devis
              </Button>
            ) : null}
            {quote.status === "accepted" ? (
              <Link
                href={`/b/${encodeURIComponent(businessSlug)}`}
                className="inline-flex h-11 items-center rounded-xl bg-signature px-5 text-[14px] font-semibold text-on-signature hover:opacity-95"
              >
                Voir les créneaux sur {businessName}
              </Link>
            ) : null}
          </div>
        </footer>
      </article>
    </main>
  );
}
