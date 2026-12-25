"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ClockIcon,
  InfoIcon,
  PinIcon,
} from "@/components/ui/icons";
import { formatPrice } from "@/features/agenda/client/money";
import { serviceLinkPath } from "@/features/catalog/service-link";
import { directionsHref } from "@/features/experience/practical";
import { Notice } from "@/components/ui/notice";
import { AddToCalendar } from "@/features/public-booking/components/booking-confirmation";

import { fetchAppointment, fetchBalance } from "../client/api";
import {
  appointmentStatus,
  duration,
  longDay,
  relativeDay,
  timeOf,
} from "../client/format";
import { useHubRead } from "../client/session";
import type { ClientHubPracticalDto } from "../types";
import { DateTile, HubErrorNotice, Loading, Pill, Skeleton } from "./hub-parts";
import { HubPage, bookingHref, hubHref } from "./hub-shell";
import { AppointmentCancellation } from "./appointment-cancel";
import { AppointmentMove } from "./appointment-move";
import { AppointmentBalance } from "./balance";
import { VisitForms } from "./visit-forms";

export function HubAppointmentDetail({
  businessId,
  appointmentId,
  cardKey = null,
}: {
  businessId: string;
  appointmentId: string;
  /** Stripe's public key; none: nothing is paid online here. */
  cardKey?: string | null;
}) {
  return (
    // Standalone: reached from its email, the appointment may belong to a
    // business her space does not list; the API decides.
    <HubPage section="appointments" businessId={businessId} standalone>
      {({ business }) => (
        <Detail
          businessId={businessId}
          listed={business !== null}
          appointmentId={appointmentId}
          cardKey={cardKey}
        />
      )}
    </HubPage>
  );
}

function Detail({
  businessId: id,
  listed,
  appointmentId,
  cardKey,
}: {
  businessId: string;
  /** Her space lists the business (else: reached from the email only). */
  listed: boolean;
  appointmentId: string;
  cardKey: string | null;
}) {
  const [openedAt] = useState(() => Date.now());
  const [moved, setMoved] = useState(false);
  const read = useHubRead(`${id}:${appointmentId}`, (signal) =>
    fetchAppointment(id, appointmentId, signal),
  );
  // What was paid online: the rest once it has begun, and what comes back if
  // it is cancelled.
  const balance = useHubRead(
    cardKey ? `${id}:${appointmentId}:balance` : null,
    (signal) => fetchBalance(id, appointmentId, signal),
  );
  const back = (
    <Link
      href={listed ? hubHref.appointments(id) : hubHref.home}
      className="-ml-1 flex w-fit items-center gap-1 rounded-lg px-1 py-1 text-[14px] text-ink-soft hover:text-ink"
    >
      <ChevronLeftIcon size={16} /> {listed ? "Mes rendez-vous" : "Mon espace"}
    </Link>
  );

  if (read.status === "loading") {
    return (
      <>
        {back}
        <Loading label="Chargement du rendez-vous…">
          <Skeleton className="h-10 w-2/3 rounded-2xl" />
          <Skeleton className="h-[220px] w-full rounded-[30px]" />
          <Skeleton className="h-28 w-full rounded-[26px]" />
        </Loading>
      </>
    );
  }
  if (read.status === "error") {
    return (
      <>
        {back}
        {read.error.code === "client_hub_not_found" ? (
          <div className="flex flex-col items-start gap-3 rounded-[28px] border border-line bg-paper-raised px-6 py-8">
            <h1 className="font-display text-[30px] leading-tight text-ink">
              Rendez-vous introuvable
            </h1>
            <p className="max-w-prose text-[15px] leading-relaxed text-ink-soft">
              Ce rendez-vous n’existe pas ou n’est pas accessible depuis votre
              espace.
            </p>
          </div>
        ) : (
          <HubErrorNotice error={read.error} onRetry={read.reload}>
            Ce rendez-vous n’a pas pu être chargé.
          </HubErrorNotice>
        )}
      </>
    );
  }

  const appointment = read.data;
  // The appointment's own business record (its name, place and policy as
  // they are now), read with it.
  const place = appointment.business;
  const zone = place.timezone;
  const status = appointmentStatus[appointment.status];
  const when =
    appointment.status === "confirmed"
      ? relativeDay(appointment.startsAt, zone)
      : null;
  const past = Date.parse(appointment.endsAt) <= openedAt;
  const upcoming = appointment.status === "confirmed" && !past;
  const practical = upcoming ? appointment.practical : undefined;
  // Her precise address, below, says it better than her general location.
  const preciseAddress =
    practical?.status === "available" && practical.address !== null;
  const reviewable =
    past && ["confirmed", "completed"].includes(appointment.status);

  return (
    <>
      {back}
      <article
        className="flex flex-col gap-5"
        aria-labelledby="appointment-title"
      >
        {moved && upcoming ? (
          <Notice tone="success" title="Rendez-vous déplacé">
            C’est maintenant {longDay(appointment.startsAt, zone)} à{" "}
            {timeOf(appointment.startsAt, zone)}. Si vous aviez ajouté l’ancien
            à votre agenda, pensez à le remplacer.
          </Notice>
        ) : null}
        <div className="grain relative isolate flex animate-rise flex-col gap-6 overflow-hidden rounded-[32px] border border-line bg-[linear-gradient(150deg,#fffcf8_0%,#f6ebe1_100%)] p-5 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -right-24 -z-10 size-80 rounded-full bg-[radial-gradient(circle_at_center,rgba(151,73,58,0.16),transparent_62%)]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={status.tone}>{status.label}</Pill>
            {when ? <Pill tone="accent">{when}</Pill> : null}
          </div>
          <div className="flex items-start gap-4 sm:gap-6">
            <DateTile
              iso={appointment.startsAt}
              timeZone={zone}
              size="lg"
              muted={!upcoming && appointment.status !== "completed"}
            />
            <div className="flex min-w-0 flex-col gap-2">
              <h1
                id="appointment-title"
                className="font-display text-[34px] leading-[1.02] tracking-[-0.015em] wrap-anywhere text-ink sm:text-[44px]"
              >
                {appointment.serviceName}
              </h1>
              <p className="text-[15px] text-ink-soft first-letter:uppercase">
                {longDay(appointment.startsAt, zone)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] border border-line bg-line sm:grid-cols-3">
            <Fact label="Horaire">
              {timeOf(appointment.startsAt, zone)} –{" "}
              {timeOf(appointment.endsAt, zone)}
            </Fact>
            <Fact label="Durée">{duration(appointment.durationMinutes)}</Fact>
            <Fact label="Prix" wide>
              {formatPrice(appointment.priceCents, appointment.currency)}
            </Fact>
          </dl>
          {/* In her own calendar (Higani point 79). */}
          {upcoming ? (
            <AddToCalendar
              event={{
                id: appointment.id,
                title: `${appointment.serviceName} · ${place.name}`,
                startsAt: appointment.startsAt,
                endsAt: appointment.endsAt,
                location:
                  (practical?.status === "available" && practical.address) ||
                  place.location,
              }}
            />
          ) : null}
        </div>

        {/* Never due before the visit has begun: until then, a failed read
            is said where it matters, before cancelling. */}
        {cardKey &&
        (balance.status === "ready" ||
          Date.parse(appointment.startsAt) <= openedAt ||
          appointment.status !== "confirmed") ? (
          <AppointmentBalance
            businessId={id}
            appointment={appointment}
            cardKey={cardKey}
            read={balance}
          />
        ) : null}

        {/* Only a business that opened her space can ask her something. */}
        {listed && upcoming ? (
          <VisitForms businessId={id} appointmentId={appointment.id} />
        ) : null}

        {practical ? (
          <BeforeComing practical={practical} onRetry={read.reload} />
        ) : null}

        <section
          aria-label="Établissement"
          className="flex flex-col gap-4 rounded-[28px] border border-line bg-paper-raised p-5 sm:p-6"
        >
          <div className="flex flex-col gap-1">
            <p className="text-[12.5px] font-semibold tracking-[0.14em] text-ink-muted uppercase">
              Établissement
            </p>
            <p className="font-display text-[26px] leading-tight wrap-anywhere text-ink">
              {place.name}
            </p>
            {place.location && !preciseAddress ? (
              <p className="flex items-start gap-1.5 text-[14.5px] wrap-anywhere text-ink-soft">
                <PinIcon size={16} className="mt-0.5 shrink-0" />{" "}
                {place.location}
              </p>
            ) : null}
          </div>
          <AppointmentMove
            key={`move:${appointment.id}:${appointment.actions?.version ?? "none"}`}
            businessId={id}
            appointment={appointment}
            paidOnline={
              balance.status === "ready" && balance.data.ifCancelled !== null
            }
            cardKept={
              balance.status === "ready" && balance.data.feeIfCancelled !== null
            }
            onMoved={() => {
              setMoved(true);
              read.reload();
              balance.reload();
            }}
            onStale={read.reload}
          />
          <AppointmentCancellation
            key={`${appointment.id}:${appointment.actions?.version ?? "none"}`}
            businessId={id}
            appointment={appointment}
            money={cardKey ? balance : null}
            onChanged={() => {
              read.reload();
              balance.reload();
            }}
          />
          <p className="flex items-start gap-2 rounded-2xl bg-sand/60 px-4 py-3 text-[14px] leading-relaxed text-ink-soft">
            <InfoIcon size={17} className="mt-0.5 shrink-0" />
            Pour toute autre demande, contactez directement {place.name}.
          </p>
          {place.cancellationPolicy ? (
            <div className="flex flex-col gap-1.5">
              <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                <ClockIcon size={16} /> Conditions d’annulation
              </p>
              <p className="text-[14px] leading-relaxed wrap-anywhere whitespace-pre-line text-ink-soft">
                {place.cancellationPolicy}
              </p>
            </div>
          ) : null}
          {/* Done: the same service again (Higani point 81), found by its
              name on her page; gone or renamed, her page itself. */}
          <Link
            href={
              upcoming
                ? bookingHref(place.slug)
                : (serviceLinkPath(place.slug, {
                    name: appointment.serviceName,
                  }) as Route)
            }
            className="inline-flex h-11 w-fit items-center gap-2 rounded-full border border-line px-5 text-[14.5px] font-medium text-ink transition-colors hover:border-line-strong"
          >
            {upcoming
              ? "Réserver un autre créneau"
              : "Reprendre cette prestation"}{" "}
            <ArrowRightIcon size={16} />
          </Link>
          {reviewable ? (
            <Link
              href={`${bookingHref(place.slug)}#avis` as Route}
              className="inline-flex min-h-11 w-fit items-center text-[14.5px] font-medium text-ink underline underline-offset-4"
            >
              Laisser un avis
            </Link>
          ) : null}
        </section>

        <p className="text-[12.5px] text-ink-muted">
          Heures de {place.name} ({zone}).
        </p>
      </article>
    </>
  );
}

/**
 * Her published "Infos pratiques" (Higani point 83), read again with the
 * appointment: a failed read is said, never taken for nothing to say.
 */
function BeforeComing({
  practical,
  onRetry,
}: {
  practical: ClientHubPracticalDto;
  onRetry: () => void;
}) {
  if (practical.status === "none") return null;
  return (
    <section
      aria-labelledby="before-coming"
      className="flex flex-col gap-4 rounded-[28px] border border-line bg-paper-raised p-5 sm:p-6"
    >
      <h2
        id="before-coming"
        className="font-display text-[26px] leading-tight text-ink"
      >
        Avant votre venue
      </h2>
      {practical.status === "unavailable" ? (
        <div className="flex flex-col items-start gap-1">
          <p className="text-[14.5px] leading-relaxed text-ink-soft">
            Les infos pratiques n’ont pas pu être chargées. Votre rendez-vous
            n’est pas en cause.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center text-[14.5px] font-medium text-ink underline underline-offset-4"
          >
            Réessayer
          </button>
        </div>
      ) : (
        <dl className="flex flex-col gap-4">
          {practical.address ? (
            <Info label="Adresse">
              <p>{practical.address}</p>
              <a
                href={directionsHref(practical.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 w-fit items-center gap-1.5 font-medium text-ink underline underline-offset-4"
              >
                <PinIcon size={16} className="shrink-0" /> Itinéraire
                <span className="sr-only"> (nouvel onglet)</span>
              </a>
            </Info>
          ) : null}
          {practical.items.map(({ label, lines }) => (
            <Info key={label} label={label}>
              {lines.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </Info>
          ))}
        </dl>
      )}
    </section>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-[14px] font-semibold text-ink">{label}</dt>
      <dd className="flex flex-col gap-1 text-[14.5px] leading-relaxed wrap-anywhere text-ink-soft">
        {children}
      </dd>
    </div>
  );
}

function Fact({
  label,
  children,
  wide,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={
        wide
          ? "col-span-2 bg-paper-raised px-4 py-3.5 sm:col-span-1"
          : "bg-paper-raised px-4 py-3.5"
      }
    >
      <dt className="text-[12.5px] text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-[16px] font-semibold text-ink tabular-nums">
        {children}
      </dd>
    </div>
  );
}
