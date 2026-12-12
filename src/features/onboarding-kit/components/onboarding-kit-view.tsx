"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import {
  buildOnboardingChecklist,
  buildShareTemplates,
  type OnboardingSnapshot,
} from "../lib/checklist";

export function OnboardingKitView({
  businessName,
  bookingUrl,
  snapshot,
}: {
  businessName: string;
  bookingUrl: string;
  snapshot: OnboardingSnapshot;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const checklist = buildOnboardingChecklist(snapshot);
  const templates = buildShareTemplates({ businessName, bookingUrl });

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2200);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Démarrage rapide · Kit partage
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Lancez votre page en 10 minutes
        </h1>
        <p className="text-[15px] text-ink-soft">
          Suivez ces étapes simples pour ouvrir vos réservations en ligne sans
          compte client, puis copiez vos messages prêts à l’emploi.
        </p>
      </header>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[17px] font-semibold text-ink">
              Progression : {checklist.completedCount} / {checklist.totalCount}{" "}
              étapes ({checklist.percent} %)
            </p>
            <p className="text-[13.5px] text-ink-muted">
              {checklist.remainingMinutes > 0
                ? `Environ ${checklist.remainingMinutes} min restantes pour tout finaliser.`
                : "Tout est prêt ! Partagez votre lien à vos clients."}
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
                    step.done
                      ? "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-paper-raised"
                      : "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[12px] text-ink-muted"
                  }
                >
                  {step.done ? "✓" : "·"}
                </span>
                <div>
                  <p className="text-[15px] font-medium text-ink">
                    {step.title}
                    <span className="ml-2 text-[12.5px] font-normal text-ink-muted">
                      ~{step.estimatedMinutes} min
                    </span>
                  </p>
                  <p className="text-[13.5px] text-ink-soft">
                    {step.description}
                  </p>
                </div>
              </div>
              <Link href={step.href as never}>
                <Button variant={step.done ? "ghost" : "secondary"} size="md">
                  {step.done ? "Modifier" : step.ctaLabel}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
        <div>
          <h2 className="text-[18px] font-semibold text-ink">
            Messages prêts à copier (bio, Google Maps, WhatsApp)
          </h2>
          <p className="text-[14px] text-ink-soft">
            Votre lien direct :{" "}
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

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              Carte comptoir / carte de visite
            </h2>
            <p className="text-[14px] text-ink-soft">
              Modèle sobre à imprimer ou à reprendre chez votre imprimeur.
            </p>
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={() => window.print()}
          >
            Imprimer cette carte
          </Button>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border border-line-strong bg-paper px-6 py-8 text-center">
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

        <Notice tone="info">
          Votre adresse directe utilise votre lien actuel{" "}
          <code>/b/…</code>. Vos clients n’ont aucune application à installer.
        </Notice>
      </section>
    </div>
  );
}
