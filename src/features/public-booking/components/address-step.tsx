"use client";

import type { Ref } from "react";

import { Button } from "@/components/ui/button";
import { formatPrice } from "@/features/agenda/client/money";
import { AddressAutocompleteField } from "@/features/travel-zones/components/address-autocomplete-field";
import {
  evaluatePostalCodeForWeekday,
  formatArrivalWindow,
} from "@/features/travel-zones/lib/travel-matching";
import { cn } from "@/lib/cn";

import { dayLabel, wallDate, wallTime } from "../client/business-time";
import {
  weekdayOfLocalDate,
  type BookingFlow,
} from "../client/use-booking-flow";
import { linkAction, StepHeading, whatsLeft } from "./booking-parts";

/**
 * Home-visit address step (shown only for services marked `is_mobile` when the
 * professional has activated travel mode).
 */
export function AddressStep({
  flow,
  headingRef,
}: {
  flow: BookingFlow;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const {
    slot,
    service,
    slotQuote,
    travelConfig,
    travelAddress,
    travelErrors,
  } = flow;

  if (!slot || !service || !travelConfig) return null;

  const localDate = wallDate(slot.localStartsAt);
  const selectedWeekday = weekdayOfLocalDate(localDate);
  const startTime = wallTime(slot.localStartsAt);
  const timeLabel =
    travelConfig.arrivalWindowMinutes > 0
      ? formatArrivalWindow(startTime, travelConfig.arrivalWindowMinutes)
      : startTime;

  const zoneEval =
    travelAddress.postalCode && /^[0-9]{5}$/.test(travelAddress.postalCode)
      ? evaluatePostalCodeForWeekday(
          travelAddress.postalCode,
          selectedWeekday,
          travelConfig.zones,
        )
      : null;
  const outOfZone = Boolean(zoneEval && !zoneEval.allowed);
  const currency = slotQuote?.currency ?? service.currency;

  return (
    <section aria-labelledby="booking-address" className="flex flex-col gap-5">
      <div id="booking-address">
        <StepHeading
          step={flow.stepNumber("address")}
          total={flow.stepCount}
          left={whatsLeft(flow.stepsAfter("address"))}
          headingRef={headingRef}
        >
          Votre adresse
        </StepHeading>
      </div>

      <div className="flex flex-col gap-1 rounded-2xl border border-line bg-paper-raised px-4 py-3">
        <p className="text-[15px] font-semibold wrap-anywhere text-ink">
          {service.name}
        </p>
        <p className="text-[14px] text-ink-soft first-letter:uppercase">
          {dayLabel(localDate)} · {timeLabel}
        </p>
        {travelConfig.travelFeeCents > 0 ? (
          <p className="text-[13.5px] font-medium text-ink-soft tabular-nums">
            + {formatPrice(travelConfig.travelFeeCents, currency)} de
            déplacement
          </p>
        ) : null}
        <button
          type="button"
          className={cn(linkAction, "mt-1 self-start")}
          onClick={() => flow.actions.goTo("slot")}
        >
          Changer de créneau
        </button>
      </div>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          flow.actions.submitAddress();
        }}
        className="flex flex-col gap-4 [--line-strong:var(--ink-soft)] [--line:var(--ink-muted)] [&_div:has(>input):focus-within]:shadow-[0_0_0_2px_var(--ink)]"
      >
        <p className="text-[13.5px] text-ink-muted">
          Cette prestation se déroule à votre domicile. Saisissez votre adresse
          pour vérifier que le secteur correspond au jour choisi.
        </p>

        <AddressAutocompleteField
          value={travelAddress}
          onChange={flow.actions.changeTravelAddress}
          travelConfig={travelConfig}
          selectedWeekday={selectedWeekday}
          error={travelErrors.address}
          accessNotesError={travelErrors.accessNotes}
        />

        {outOfZone ? (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            onClick={() => flow.actions.goTo("slot")}
          >
            Choisir un autre jour
          </Button>
        ) : null}

        <Button type="submit" size="lg" fullWidth disabled={outOfZone}>
          Continuer
        </Button>
      </form>
    </section>
  );
}
