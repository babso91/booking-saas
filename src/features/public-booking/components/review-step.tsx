"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { formatPrice } from "@/features/agenda/client/money";
import { durationLabel } from "@/features/services/client/service-form";
import { formatArrivalWindow } from "@/features/travel-zones/lib/travel-matching";

import {
  dayLabel,
  wallDate,
  wallTime,
  zoneCity,
} from "../client/business-time";
import { canonicalContact } from "../client/contact";
import type { BookingFlow } from "../client/use-booking-flow";
import {
  answerRows,
  conditionRows,
  ConditionsList,
  Facts,
  linkAction,
  placeLine,
  StepHeading,
  type BookingPlace,
  whatsLeft,
} from "./booking-parts";
import { OfferCode, ReducedPrice } from "./offer-code";
import { PaymentTerms } from "./payment-terms";

/** Step 4: everything that will be booked, then the confirmation. */
export function ReviewStep({
  flow,
  headingRef,
  preview = false,
  place,
}: {
  preview?: boolean;
  /** Her published place, when booking from her site. */
  place?: BookingPlace;
  flow: BookingFlow;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const {
    business,
    service,
    slot,
    slotQuote: quote,
    contact,
    isMobileService,
    travelConfig,
    travelAddress,
    submit,
    isSending,
    pending,
    notice,
    toApprove,
  } = flow;
  const consent = useRef<HTMLInputElement>(null);
  const [unread, setUnread] = useState(false);
  if (!service || !slot || !quote) return null;
  const asked = flow.policy && flow.amountCents !== null ? flow.policy : null;
  const refusedTerms = unread && !flow.accepted;
  function confirm() {
    if (asked && !pending && !flow.accepted) {
      setUnread(true);
      consent.current?.focus();
      return;
    }
    flow.actions.confirm();
  }
  const details = canonicalContact(contact);
  const homeAddress = isMobileService ? travelAddress.address?.trim() : null;
  const lieu = homeAddress
    ? `À votre domicile · ${homeAddress}`
    : placeLine(place, business.location);
  const arrivalWindowMinutes =
    isMobileService && travelConfig ? travelConfig.arrivalWindowMinutes : 0;
  const travelFeeCents =
    isMobileService && travelConfig ? travelConfig.travelFeeCents : 0;
  const startWall = wallTime(slot.localStartsAt);
  const timeText =
    arrivalWindowMinutes > 0
      ? formatArrivalWindow(startWall, arrivalWindowMinutes)
      : startWall;
  const conditions = conditionRows(business.cancellationPolicy, place);
  const failure = submit.status === "failed" ? submit.error : null;

  return (
    <section aria-labelledby="booking-review" className="flex flex-col gap-5">
      <div id="booking-review">
        <StepHeading
          step={flow.stepNumber("review")}
          total={flow.stepCount}
          left={whatsLeft(flow.stepsAfter("review"))}
          headingRef={headingRef}
        >
          {toApprove ? "Vérifiez et envoyez" : "Vérifiez et confirmez"}
        </StepHeading>
      </div>

      {notice === "quote_changed" ? (
        <Notice tone="warning" title="Le prix ou la durée a changé">
          L’établissement vient de modifier cette prestation : rien n’a été
          réservé. Voici le prix et la durée à jour ; confirmez à nouveau si
          cela vous convient.
        </Notice>
      ) : null}

      {notice === "promotion_exhausted" ? (
        <Notice tone="warning" title="Cette offre est épuisée">
          La dernière place à ce prix vient de partir : rien n’a été réservé.
          Voici votre prix à jour ; confirmez à nouveau s’il vous convient.
        </Notice>
      ) : null}

      {notice === "payment_required" ? (
        <Notice tone="warning" title="Une étape de plus pour réserver">
          L’établissement vient de modifier ses conditions : rien n’a été
          réservé ni débité. Lisez-les ci-dessous, puis confirmez à nouveau si
          elles vous conviennent.
        </Notice>
      ) : null}

      {notice === "approval_changed" ? (
        <Notice tone="info" title="Plus besoin d’attendre une réponse">
          Rien n’a encore été réservé : cette prestation se confirme maintenant
          tout de suite.
        </Notice>
      ) : null}

      {notice === "photos_closed" ? (
        <Notice tone="info" title="Les photos ne sont plus demandées">
          Rien n’a encore été envoyé : votre demande peut partir sans elles.
        </Notice>
      ) : null}

      <Facts
        rows={[
          ["Établissement", business.name],
          // Where, before she commits (Higani 56, 69).
          ...(lieu ? [["Lieu", lieu] as [string, string]] : []),
          ...(homeAddress && travelAddress.accessNotes?.trim()
            ? [
                ["Consignes d’accès", travelAddress.accessNotes.trim()] as [
                  string,
                  string,
                ],
              ]
            : []),
          ["Prestation", quote.serviceName],
          ...answerRows(quote.options, quote.currency),
          [
            "Date",
            <span key="date" className="first-letter:uppercase">
              {dayLabel(wallDate(slot.localStartsAt), true)}
            </span>,
          ],
          ["Heure", `${timeText} (heure de ${zoneCity(business.timezone)})`],
          // The server's quote: what is booked, and sent as expected.
          ["Durée", durationLabel(quote.durationMinutes)],
          [
            "Prix",
            flow.offer.reduced ? (
              <ReducedPrice
                key="price"
                offer={flow.offer}
                currency={quote.currency}
              />
            ) : (
              formatPrice(quote.priceCents, quote.currency)
            ),
          ],
          ...(flow.offer.reduced
            ? [
                [
                  "Offre",
                  `${flow.offer.reduced.discountLabel} : ${formatPrice(flow.offer.reduced.discountCents, quote.currency)} de moins`,
                ] as [string, string],
              ]
            : []),
          ...(travelFeeCents > 0
            ? [
                [
                  "Frais de déplacement",
                  `+ ${formatPrice(travelFeeCents, quote.currency)} de déplacement`,
                ] as [string, string],
              ]
            : []),
          ...(toApprove && flow.brief.trim()
            ? [
                [
                  "Votre demande",
                  <span
                    key="brief"
                    className="line-clamp-4 wrap-anywhere whitespace-pre-line"
                  >
                    {flow.brief.trim()}
                  </span>,
                ] as [string, ReactNode],
              ]
            : []),
          ...(flow.photos.length > 0
            ? [
                [
                  "Photos",
                  <span key="photos" className="flex gap-1.5">
                    {flow.photos.map((photo, index) => (
                      // eslint-disable-next-line @next/next/no-img-element -- this page's memory
                      <img
                        key={photo.id}
                        src={photo.url}
                        alt={`Photo ${index + 1}`}
                        className="size-11 rounded-lg object-cover"
                      />
                    ))}
                  </span>,
                ] as [string, ReactNode],
              ]
            : []),
          [
            "Vos coordonnées",
            [
              [details.firstName, details.lastName].filter(Boolean).join(" "),
              details.email,
              details.phone,
            ]
              .filter(Boolean)
              .join(" · "),
          ],
        ]}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {service.options.length > 0 ? (
          <button
            type="button"
            className={linkAction}
            disabled={isSending}
            onClick={() => flow.actions.goTo("options")}
          >
            Changer les options
          </button>
        ) : null}
        <button
          type="button"
          className={linkAction}
          disabled={isSending}
          onClick={() => flow.actions.goTo("slot")}
        >
          Changer de créneau
        </button>
        {isMobileService ? (
          <button
            type="button"
            className={linkAction}
            disabled={isSending}
            onClick={() => flow.actions.goTo("address")}
          >
            Modifier l’adresse
          </button>
        ) : null}
        {toApprove ? (
          <button
            type="button"
            className={linkAction}
            disabled={isSending}
            onClick={() => flow.actions.goTo("brief")}
          >
            Modifier ma demande
          </button>
        ) : null}
        <button
          type="button"
          className={linkAction}
          disabled={isSending}
          onClick={() => flow.actions.goTo("contact")}
        >
          Modifier mes coordonnées
        </button>
      </div>

      {preview || toApprove ? null : <OfferCode flow={flow} />}

      {conditions.length ? (
        <section
          aria-labelledby="booking-conditions"
          className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised px-4 py-4"
        >
          <h3
            id="booking-conditions"
            className="text-[15px] font-semibold text-ink"
          >
            {toApprove
              ? "À savoir avant d’envoyer"
              : "À savoir avant de confirmer"}
          </h3>
          <ConditionsList conditions={conditions} />
        </section>
      ) : null}

      {asked && flow.amountCents !== null ? (
        <PaymentTerms
          policy={asked}
          amountCents={flow.amountCents}
          quote={quote}
          businessName={business.name}
          accepted={flow.accepted}
          onAccept={flow.actions.accept}
          missing={refusedTerms}
          disabled={isSending}
          inputRef={consent}
        />
      ) : null}

      {failure && !pending ? <Failure flow={flow} code={failure.code} /> : null}
      {/* Higani point 70: chosen, being sent, booked: never confused. */}
      {preview ? null : (
        <p
          role="status"
          className={
            isSending
              ? "text-[14px] font-medium text-ink"
              : "text-[14px] text-ink-soft"
          }
        >
          {isSending
            ? asked
              ? "Nous gardons votre créneau…"
              : toApprove
                ? `Envoi de votre demande${flow.photos.length ? " et de vos photos" : ""}… Restez sur cette page.`
                : "Envoi de votre réservation… Restez sur cette page, la réponse arrive."
            : asked
              ? asked.mode === "deposit"
                ? "Rien n’est encore débité ni réservé : votre carte est demandée à l’étape suivante."
                : "Ce créneau n’est pas encore réservé : il le sera une fois votre carte enregistrée."
              : toApprove
                ? `Votre créneau sera gardé 24 h au plus, le temps que ${business.name} vous réponde.`
                : "Ce créneau n’est pas encore réservé : il le sera quand vous confirmerez."}
        </p>
      )}

      <Button
        size="lg"
        fullWidth
        state={isSending ? "loading" : "idle"}
        loadingLabel={
          asked
            ? "Un instant…"
            : toApprove
              ? "Envoi en cours…"
              : "Réservation en cours…"
        }
        disabled={
          flow.blockedByPending || flow.offer.reading || flow.offer.applying
        }
        onClick={confirm}
      >
        {preview
          ? toApprove
            ? "Simuler l’envoi"
            : "Simuler la confirmation"
          : asked
            ? asked.mode === "deposit"
              ? "Continuer vers le paiement"
              : "Continuer vers ma carte"
            : toApprove
              ? "Envoyer ma demande"
              : "Confirmer la réservation"}
      </Button>
    </section>
  );
}

function Failure({ flow, code }: { flow: BookingFlow; code: string }) {
  const { toApprove, business } = flow;
  if (toApprove && code === "rate_limited")
    return (
      <Notice tone="warning" title="Trop de demandes en attente">
        Votre demande n’est pas partie. Attendez une réponse à celles déjà
        envoyées, ou contactez directement {business.name}.
      </Notice>
    );
  switch (code) {
    case "rate_limited":
      return (
        <Notice tone="warning" title="Trop de demandes pour le moment">
          Votre réservation n’a pas été enregistrée. Merci de réessayer un peu
          plus tard ; vos informations sont conservées.
        </Notice>
      );
    case "idempotency_conflict":
      return (
        <Notice
          tone="warning"
          title="Demande déjà utilisée"
          action={
            <button
              type="button"
              className={linkAction}
              onClick={flow.actions.sendAsNew}
            >
              Envoyer comme nouvelle demande
            </button>
          }
        >
          Cette demande avait déjà servi pour une autre réservation : rien n’a
          été réservé avec ces informations. Vous pouvez l’envoyer comme une
          nouvelle demande.
        </Notice>
      );
    case "validation_error":
      return (
        <Notice
          tone="error"
          title="Réservation impossible"
          action={
            <button
              type="button"
              className={linkAction}
              onClick={() => flow.actions.goTo("slot")}
            >
              Choisir à nouveau le créneau
            </button>
          }
        >
          Certaines informations ont été refusées. Choisissez à nouveau votre
          créneau.
        </Notice>
      );
    default:
      return (
        <Notice
          tone="error"
          title={toApprove ? "Demande non envoyée" : "Réservation impossible"}
        >
          Elle n’a pas pu être enregistrée. Réessayez dans un instant.
        </Notice>
      );
  }
}
