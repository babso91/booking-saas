"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useClientWords } from "@/features/experience/studio/wording";

import {
  buildOnboardingChecklist,
  buildShareTemplates,
  type OnboardingSnapshot,
} from "../lib/checklist";

const PRINT_CARD_STYLES = `
@media print {
  body * {
    visibility: hidden !important;
  }
  [data-print-card="true"],
  [data-print-card="true"] * {
    visibility: visible !important;
  }
  [data-print-card="true"] {
    position: fixed !important;
    top: 24mm;
    left: 50%;
    transform: translateX(-50%);
    width: 100%;
    max-width: 110mm;
    box-shadow: none !important;
  }
}
`;

export function OnboardingKitView({
  businessName,
  bookingUrl,
  snapshot,
}: {
  businessName: string;
  bookingUrl: string;
  snapshot: OnboardingSnapshot;
}) {
  const words = useClientWords();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const checklist = buildOnboardingChecklist(snapshot, words.clients);
  const templates = buildShareTemplates({
    businessName,
    bookingUrl,
    clientsWord: words.clients,
  });

  async function copyText(id: string, text: string) {
    setCopyError(null);
    try {
      if (
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        throw new Error("clipboard_unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2200);
    } catch {
      setCopiedId(null);
      setCopyError(
        "Impossible de copier automatiquement sur ce navigateur. Sélectionne le texte et copie-le manuellement.",
      );
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <style>{PRINT_CARD_STYLES}</style>
      <header className="flex flex-col gap-2 print:hidden">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Démarrage rapide · Kit partage
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Lance ta page en 10 minutes
        </h1>
        <p className="text-[15px] text-ink-soft">
          Suis ces étapes simples pour ouvrir tes réservations en ligne sans
          compte à créer, puis copie tes messages prêts à l’emploi.
        </p>
      </header>

      {copyError ? (
        <div className="print:hidden">
          <Notice tone="error" title="Copie impossible">
            {copyError}
          </Notice>
        </div>
      ) : null}

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[17px] font-semibold text-ink">
              Progression : {checklist.completedCount} / {checklist.totalCount}{" "}
              étapes ({checklist.percent} %)
            </p>
            <p className="text-[13.5px] text-ink-muted">
              {checklist.unknownCount > 0
                ? `${checklist.unknownCount} étape(s) n’ont pas pu être vérifiées pour le moment.`
                : checklist.remainingMinutes > 0
                  ? `Environ ${checklist.remainingMinutes} min restantes pour tout finaliser.`
                  : `Tout est prêt ! Partage ton lien à tes ${words.clients}.`}
            </p>
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={() => void copyText("direct-link", bookingUrl)}
          >
            {copiedId === "direct-link"
              ? "Lien copié !"
              : "Copier mon lien de réservation"}
          </Button>
        </div>

        {checklist.unknownCount > 0 ? (
          <Notice
            tone="warning"
            title="Certains états n’ont pas pu être vérifiés"
          >
            Une lecture serveur a échoué temporairement. Les étapes marquées «
            État indisponible » ne sont pas forcément à refaire : recharge la
            page dans un instant.
          </Notice>
        ) : null}

        <div
          className="h-2.5 w-full overflow-hidden rounded-full bg-sand"
          role="progressbar"
          aria-valuenow={checklist.percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-ink transition-[width] duration-300"
            style={{ width: `${checklist.percent}%` }}
          />
        </div>

        <div className="flex flex-col divide-y divide-line">
          {checklist.steps.map((step) => (
            <div
              key={step.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={
                    step.status === "done"
                      ? "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-paper-raised"
                      : step.status === "unknown"
                        ? "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-warning-strong text-[12px] font-semibold text-warning-strong"
                        : "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[12px] text-ink-muted"
                  }
                >
                  {step.status === "done"
                    ? "✓"
                    : step.status === "unknown"
                      ? "?"
                      : "·"}
                </span>
                <div>
                  <p className="text-[15px] font-medium text-ink">
                    {step.title}
                    {step.status === "unknown" ? (
                      <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-[11.5px] font-semibold text-warning-strong">
                        État indisponible
                      </span>
                    ) : (
                      <span className="ml-2 whitespace-nowrap text-[12.5px] font-normal text-ink-muted">
                        ~{step.estimatedMinutes} min
                      </span>
                    )}
                  </p>
                  <p className="text-[13.5px] text-ink-soft">
                    {step.description}
                  </p>
                </div>
              </div>
              <Link href={step.href as never}>
                <Button
                  variant={step.status === "done" ? "ghost" : "secondary"}
                  size="md"
                >
                  {step.status === "done"
                    ? "Modifier"
                    : step.status === "unknown"
                      ? "Vérifier"
                      : step.ctaLabel}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6 print:hidden">
        <div>
          <h2 className="text-[18px] font-semibold text-ink">
            Messages prêts à copier (bio, Google Maps, WhatsApp)
          </h2>
          <p className="text-[14px] text-ink-soft">
            Ton lien direct :{" "}
            <span className="font-mono text-[13.5px] text-ink">
              {bookingUrl}
            </span>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-paper p-4"
            >
              <div className="flex flex-col gap-1.5">
                <p className="text-[12px] font-medium tracking-wide text-ink-muted uppercase">
                  {tpl.channel}
                </p>
                <p className="text-[15px] font-semibold text-ink">
                  {tpl.title}
                </p>
                <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-soft">
                  {tpl.body}
                </p>
              </div>
              <Button
                variant="secondary"
                size="md"
                onClick={() => void copyText(tpl.id, tpl.body)}
              >
                {copiedId === tpl.id ? "Copié !" : "Copier ce texte"}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-6 print:border-0 print:bg-transparent print:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              Carte comptoir / carte de visite
            </h2>
            <p className="text-[14px] text-ink-soft">
              Modèle sobre à imprimer ou à reprendre chez ton imprimeur.
            </p>
          </div>
          <Button variant="secondary" size="md" onClick={() => window.print()}>
            Imprimer cette carte
          </Button>
        </div>

        <div
          data-print-card="true"
          className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border border-line-strong bg-paper px-6 py-8 text-center"
        >
          <p className="text-[12px] font-medium tracking-widest text-ink-muted uppercase">
            Réservation en ligne
          </p>
          <p className="font-display text-[28px] leading-tight text-ink">
            {businessName}
          </p>
          <p className="text-[14px] text-ink-soft">
            Prenez rendez-vous en 2 minutes · 24h/24 · Sans compte à créer
          </p>
          <p className="mt-2 rounded-xl border border-line bg-paper-raised px-4 py-2 font-mono text-[13.5px] font-medium text-ink">
            {bookingUrl}
          </p>
        </div>

        <div className="print:hidden">
          <Notice tone="info">
            Ton adresse directe utilise ton lien actuel <code>/b/…</code>. Tes{" "}
            {words.clients} n’ont aucune application à installer.
          </Notice>
        </div>
      </section>
    </div>
  );
}
