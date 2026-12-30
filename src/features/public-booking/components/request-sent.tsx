"use client";

import type { Ref } from "react";

import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { formatPrice } from "@/features/agenda/client/money";
import { durationLabel } from "@/features/services/client/service-form";
import { cn } from "@/lib/cn";

import { dayLabel, wallDate, wallTime } from "../client/business-time";
import type { Asked } from "../client/use-booking-flow";
import { Facts, StepHeading } from "./booking-parts";

/**
 * The end of a request: sent, held, not an appointment yet. Three stages,
 * so that nobody comes on the day without an answer.
 */
export function RequestSent({
  asked,
  timezone,
  travelFeeCents,
  email,
  simulated,
  onAnother,
  headingRef,
}: {
  asked: Asked;
  timezone: string;
  travelFeeCents: number;
  email: string;
  simulated: boolean;
  onAnother: () => void;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const waiting = asked.status === "pending";
  const until = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(asked.expiresAt));
  const stages = [
    { title: "Demande envoyée", text: "Votre créneau est gardé." },
    {
      title: `${asked.businessName} vous répond`,
      text: `Au plus tard ${until}. Sans réponse d’ici là, le créneau est libéré et vous n’avez pas de rendez-vous.`,
    },
    {
      title: "Rendez-vous confirmé",
      text: "Seulement si votre demande est acceptée.",
    },
  ];
  return (
    <section aria-labelledby="booking-asked" className="flex flex-col gap-5">
      <div id="booking-asked">
        <StepHeading headingRef={headingRef}>
          {simulated
            ? "Demande envoyée (simulation)"
            : waiting
              ? "Demande envoyée"
              : "Demande retrouvée"}
        </StepHeading>
      </div>

      {simulated ? (
        <Notice tone="info" title="Simulation : rien n’a été envoyé">
          Aucune demande, créneau gardé ni e-mail. Voici ce qui s’affiche après
          une vraie demande.
        </Notice>
      ) : null}
      {asked.photosLost ? (
        <Notice tone="warning" title="Vos photos ne sont pas parties">
          La page a été rechargée entre-temps. Votre demande est bien envoyée :
          transmettez vos photos directement à {asked.businessName}.
        </Notice>
      ) : null}

      {waiting ? (
        <>
          <p className="text-[16px] leading-relaxed text-ink">
            Ce n’est pas encore un rendez-vous.
          </p>
          <ol className="flex flex-col">
            {stages.map(({ title, text }, index) => (
              <li
                key={title}
                aria-current={index === 1 ? "step" : undefined}
                className="relative flex gap-4 pb-6 last:pb-0"
              >
                {index < stages.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-8 bottom-0 left-[15px] w-0 border-l-2",
                      index === 0
                        ? "border-ink"
                        : "border-dashed border-line-strong",
                    )}
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full border-2",
                    index === 0
                      ? "border-ink bg-ink text-paper motion-safe:animate-pop"
                      : index === 1
                        ? "border-ink"
                        : "border-dashed border-line-strong",
                  )}
                >
                  {index === 0 ? (
                    <CheckIcon size={16} strokeWidth={2.4} />
                  ) : index === 1 ? (
                    <span className="size-2.5 rounded-full bg-ink motion-safe:animate-pulse" />
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 pt-1">
                  <span
                    className={cn(
                      "text-[16px] leading-snug font-semibold wrap-anywhere",
                      index === 2 ? "text-ink-soft" : "text-ink",
                    )}
                  >
                    {title}
                  </span>
                  <span className="text-[14.5px] leading-snug text-ink-soft">
                    {text}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <Notice tone="warning" title="Cette demande n’attend plus de réponse">
          Elle avait bien été envoyée, et elle est close depuis. Regardez vos
          e-mails, ou contactez {asked.businessName}.
        </Notice>
      )}

      <Facts
        rows={[
          ["Prestation", asked.serviceName],
          [
            "Créneau demandé",
            <span key="when" className="first-letter:uppercase">
              {dayLabel(wallDate(asked.localStartsAt), true)} à{" "}
              {wallTime(asked.localStartsAt)}
            </span>,
          ],
          ["Durée", durationLabel(asked.requestedDurationMinutes)],
          ["Prix", formatPrice(asked.requestedPriceCents, asked.currency)],
          ...(travelFeeCents > 0
            ? [
                [
                  "Frais de déplacement",
                  `+ ${formatPrice(travelFeeCents, asked.currency)}`,
                ] as [string, string],
              ]
            : []),
        ]}
      />
      {waiting ? (
        <p className="text-[14px] leading-snug wrap-anywhere text-ink-soft">
          La réponse sera envoyée à {email}. Rien à payer en attendant.
        </p>
      ) : null}

      <Button variant="secondary" size="lg" fullWidth onClick={onAnother}>
        Voir les autres prestations
      </Button>
    </section>
  );
}
