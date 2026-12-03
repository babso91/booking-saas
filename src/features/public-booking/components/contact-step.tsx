"use client";

import { useId, useRef, useState, type Ref } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useHeightTween } from "@/components/ui/motion";
import { cn } from "@/lib/cn";

import { dayLabel, wallDate, wallTime } from "../client/business-time";
import { CONTACT_LIMITS, type ContactField } from "../client/contact";
import type { BookingFlow } from "../client/use-booking-flow";
import { linkAction, StepHeading, whatsLeft } from "./booking-parts";

const ORDER: ContactField[] = ["firstName", "lastName", "email", "phone"];

/** Step 3: only what the booking needs (first name and email required). */
export function ContactStep({
  flow,
  headingRef,
}: {
  flow: BookingFlow;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const { contact, contactErrors: errors, slot, service } = flow;
  const formRef = useRef<HTMLFormElement>(null);
  // Higani point 66: her first name and email are enough. Her name and
  // phone stay one tap away, open by themselves once there is something
  // in them (her own, a draft taken back, a correction asked).
  const [more, setMore] = useState(false);
  const moreId = useId();
  const optionalShown =
    more ||
    Boolean(
      contact.lastName || contact.phone || errors.lastName || errors.phone,
    );
  // The optional fields unfold, pushing « Continuer » down smoothly.
  const optionalBox = useRef<HTMLDivElement>(null);
  useHeightTween(optionalBox, optionalShown);
  if (!slot || !service) return null;

  function next() {
    if (flow.actions.submitContact()) return;
    // Focus the first field to fix (after the errors render).
    requestAnimationFrame(() => {
      const fields = formRef.current?.querySelectorAll<HTMLInputElement>(
        "input[aria-invalid='true']",
      );
      fields?.[0]?.focus();
    });
  }

  const field = (name: ContactField) => ({
    value: contact[name],
    error: errors[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      flow.actions.changeContact(name, event.target.value),
    name,
  });

  return (
    <section aria-labelledby="booking-contact" className="flex flex-col gap-5">
      <div id="booking-contact">
        <StepHeading
          step={flow.stepNumber("contact")}
          total={flow.stepCount}
          left={whatsLeft(flow.stepsAfter("contact"))}
          headingRef={headingRef}
        >
          Vos coordonnées
        </StepHeading>
      </div>
      <div className="flex flex-col gap-1 rounded-2xl border border-line bg-paper-raised px-4 py-3">
        <p className="text-[15px] font-semibold wrap-anywhere text-ink">
          {service.name}
        </p>
        <p className="text-[14px] text-ink-soft first-letter:uppercase">
          {dayLabel(wallDate(slot.localStartsAt))} à{" "}
          {wallTime(slot.localStartsAt)}
        </p>
        {/* Higani point 70: chosen is not booked. */}
        <p className="text-[13px] text-ink-muted">
          Créneau choisi, pas encore réservé.
        </p>
        <button
          type="button"
          className={cn(linkAction, "mt-1 self-start")}
          onClick={() => flow.actions.goTo("slot")}
        >
          Changer de créneau
        </button>
      </div>

      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
        // Higani point 75: a phone's « Suivant » goes to the next field,
        // instead of sending the form and flagging fields not reached yet.
        onKeyDown={(event) => {
          const input = event.target;
          if (
            event.key !== "Enter" ||
            event.nativeEvent.isComposing ||
            !(input instanceof HTMLInputElement)
          )
            return;
          const inputs = [...event.currentTarget.querySelectorAll("input")];
          const after = inputs[inputs.indexOf(input) + 1];
          if (!after) return;
          event.preventDefault();
          after.focus();
        }}
        // Each field's edge and focus seen on any theme (Higani point 130).
        className="flex flex-col gap-4 [--line-strong:var(--ink-soft)] [--line:var(--ink-muted)] [&_div:has(>input):focus-within]:shadow-[0_0_0_2px_var(--ink)]"
      >
        <p className="text-[13.5px] text-ink-muted">
          Ces informations servent uniquement à l’établissement pour votre
          rendez-vous.
        </p>
        <TextField
          label="Prénom"
          autoComplete="given-name"
          enterKeyHint="next"
          maxLength={CONTACT_LIMITS.firstName}
          {...field("firstName")}
        />
        <TextField
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint={optionalShown ? "next" : "go"}
          maxLength={CONTACT_LIMITS.email}
          {...field("email")}
        />
        <div ref={optionalBox} className="flex flex-col">
          {optionalShown ? (
            <div
              id={moreId}
              className="flex flex-col gap-4 motion-safe:animate-rise"
            >
              <TextField
                label="Nom"
                optional
                autoComplete="family-name"
                enterKeyHint="next"
                maxLength={CONTACT_LIMITS.lastName}
                {...field("lastName")}
              />
              <TextField
                label="Téléphone"
                optional
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="go"
                maxLength={CONTACT_LIMITS.phone}
                hint="Pour que l’établissement puisse vous joindre si besoin."
                {...field("phone")}
              />
            </div>
          ) : (
            <button
              type="button"
              aria-expanded={false}
              aria-controls={moreId}
              className={cn(linkAction, "self-start")}
              onClick={() => {
                setMore(true);
                // On to the first field it shows.
                requestAnimationFrame(() =>
                  document
                    .getElementById(moreId)
                    ?.querySelector<HTMLInputElement>("input")
                    ?.focus(),
                );
              }}
            >
              Ajouter mon nom ou un téléphone (facultatif)
            </button>
          )}
        </div>
        <Button type="submit" size="lg" fullWidth>
          Continuer
        </Button>
      </form>
      <p className="sr-only" aria-live="polite">
        {ORDER.some((name) => errors[name])
          ? "Certaines informations sont à corriger."
          : ""}
      </p>
    </section>
  );
}
