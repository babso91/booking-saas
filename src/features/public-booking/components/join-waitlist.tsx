"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import {
  createIdempotencyKey,
  waitlistPublicErrorMessage,
} from "@/features/autofill/request-id";
import { cn } from "@/lib/cn";

import { postWaitlistRequest, type WaitlistCommand } from "../client/api";
import { dayLabel, dayParts } from "../client/business-time";
import { canonicalContact, checkContact } from "../client/contact";
import { choiceIdsOf, type BookingFlow } from "../client/use-booking-flow";
import {
  MAX_DAYS,
  PERIODS,
  waitlistDays,
  windowsOf,
  type Period,
} from "../client/waitlist";
import { linkAction } from "./booking-parts";

const chip =
  "min-h-11 cursor-pointer rounded-xl border px-3 text-[14.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40";
const chipOn = "border-ink bg-ink text-paper-raised";
const chipOff = "border-line text-ink hover:border-line-strong";

/** No time suits: asked under the times, it unfolds where it was tapped. */
export function JoinWaitlist({
  flow,
  preview,
}: {
  flow: BookingFlow;
  /** Tried in the Studio: nothing is sent. */
  preview: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const id = useId();
  // Kept when the form folds: the same request sent again is counted once.
  const attemptRef = useRef({ content: "", id: "" });
  const box = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLDivElement>(null);
  useHeightTween(box, `${open}:${sentTo}`);
  // The button she pressed is gone: on to the answer.
  useEffect(() => {
    if (sentTo) done.current?.focus();
  }, [sentTo]);

  return (
    <div
      ref={box}
      className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised px-4 py-4"
    >
      {sentTo ? (
        <div
          ref={done}
          tabIndex={-1}
          className="flex flex-col items-start gap-3 outline-none"
        >
          <Notice tone="success" title="Plus qu’un geste">
            {preview
              ? "Aperçu : rien n’a été envoyé. Ici, votre clientèle est invitée à confirmer depuis son e-mail."
              : `Ouvrez l’e-mail envoyé à ${sentTo} et confirmez sous 24 h : sans cela, vous ne serez pas sur la liste.`}
          </Notice>
          <button
            type="button"
            className={linkAction}
            onClick={() => {
              setSentTo(null);
              setOpen(true);
            }}
          >
            Rien reçu ? Corriger ma demande
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-col items-start gap-1">
            <p className="text-[14.5px] text-ink-soft">
              Aucun horaire ne vous convient ?
            </p>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              className={cn(linkAction, "min-h-11 text-left")}
              onClick={() => setOpen(!open)}
            >
              Me prévenir si une place se libère
            </button>
          </div>
          <div id={id} hidden={!open}>
            {open ? (
              <RequestForm
                flow={flow}
                preview={preview}
                attemptRef={attemptRef}
                onSent={(email) => {
                  // Asked again after this one: a new request, a new e-mail.
                  attemptRef.current = { content: "", id: "" };
                  setSentTo(email);
                }}
              />
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function RequestForm({
  flow,
  preview,
  attemptRef,
  onSent,
}: {
  flow: BookingFlow;
  preview: boolean;
  attemptRef: RefObject<{ content: string; id: string }>;
  onSent: (email: string) => void;
}) {
  const { business, service, contact, date } = flow;
  const days = waitlistDays(flow.days);
  const last = days.at(-1)!;
  // The day she was looking at is the one she wanted.
  const [anyTime, setAnyTime] = useState(!days.includes(date));
  const [chosen, setChosen] = useState(days.includes(date) ? [date] : []);
  const [period, setPeriod] = useState<Period>("day");
  const [consent, setConsent] = useState(false);
  const [checked, setChecked] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const { firstName, email } = checkContact(contact);
  const errors = {
    days:
      !anyTime && chosen.length === 0
        ? "Choisissez au moins un jour."
        : !anyTime && windowsOf(chosen, period, business.timezone).length === 0
          ? "Ce moment est déjà passé aujourd’hui : choisissez-en un autre, ou un autre jour."
          : undefined,
    firstName,
    email,
    consent: consent
      ? undefined
      : "Cochez cette case pour que nous puissions vous écrire.",
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || !service) return;
    setChecked(true);
    setFailure(null);
    if (Object.values(errors).some(Boolean)) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>(
            "[data-missing] button, [aria-invalid='true']",
          )
          ?.focus(),
      );
      return;
    }
    const sent = canonicalContact(contact);
    if (preview) return onSent(sent.email);
    const command: WaitlistCommand = {
      businessSlug: business.slug,
      serviceId: service.id,
      optionChoiceIds: choiceIdsOf(service, flow.answers),
      windows: anyTime ? [] : windowsOf(chosen, period, business.timezone),
      anyTime,
      firstName: sent.firstName,
      email: sent.email,
      contactConsent: true,
    };
    const content = JSON.stringify(command);
    if (attemptRef.current.content !== content)
      attemptRef.current = { content, id: createIdempotencyKey() };
    setSending(true);
    const result = await postWaitlistRequest(command, attemptRef.current.id);
    setSending(false);
    if (result.ok) onSent(sent.email);
    else
      setFailure(
        result.error.code === "validation_error"
          ? "Vérifiez votre prénom, votre e-mail et les jours choisis."
          : waitlistPublicErrorMessage(result.error.code),
      );
  }

  const missing = (text: string | undefined) =>
    checked && text ? (
      <p role="alert" className="text-[13.5px] text-danger-strong">
        {text}
      </p>
    ) : null;

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-label="Liste d’attente"
      className="flex flex-col gap-5 [--line-strong:var(--ink-soft)] motion-safe:animate-message"
    >
      <fieldset
        className="flex min-w-0 flex-col gap-2"
        data-missing={(checked && errors.days) || undefined}
      >
        <legend className="mb-2 text-[15px] font-medium text-ink">
          Quels jours vous iraient ?
        </legend>
        <button
          type="button"
          aria-pressed={anyTime}
          onClick={() => setAnyTime(!anyTime)}
          className={cn(chip, "self-start", anyTime ? chipOn : chipOff)}
        >
          N’importe quand d’ici le {dayLabel(last)}
        </button>
        {anyTime ? null : (
          <>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {days.map((day) => {
                const parts = dayParts(day);
                const on = chosen.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && chosen.length >= MAX_DAYS}
                    onClick={() =>
                      setChosen(
                        on
                          ? chosen.filter((item) => item !== day)
                          : [...chosen, day],
                      )
                    }
                    className={cn(
                      chip,
                      "flex min-w-0 flex-col items-center gap-0.5 px-0.5 py-2 leading-none",
                      on ? chipOn : chipOff,
                    )}
                  >
                    <span className="text-[12px] font-medium capitalize opacity-80">
                      {parts.weekday}
                    </span>
                    <span className="text-[17px]">{parts.day}</span>
                    <span className="sr-only">, {dayLabel(day)}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[13.5px] text-ink-muted">
              Jusqu’à {MAX_DAYS} jours.
            </p>
            <div
              role="group"
              aria-label="Moment de la journée"
              className="flex flex-wrap gap-2"
            >
              {PERIODS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={period === id}
                  onClick={() => setPeriod(id)}
                  className={cn(chip, period === id ? chipOn : chipOff)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {missing(errors.days)}
      </fieldset>

      <TextField
        label="Prénom"
        autoComplete="given-name"
        enterKeyHint="next"
        maxLength={80}
        value={contact.firstName}
        error={checked ? errors.firstName : undefined}
        onChange={(event) =>
          flow.actions.changeContact("firstName", event.target.value)
        }
      />
      <TextField
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={254}
        value={contact.email}
        error={checked ? errors.email : undefined}
        onChange={(event) =>
          flow.actions.changeContact("email", event.target.value)
        }
      />

      <div className="flex flex-col gap-1.5">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14.5px] leading-relaxed text-ink">
          <input
            type="checkbox"
            checked={consent}
            aria-invalid={(checked && !consent) || undefined}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-[var(--ink)]"
          />
          J’accepte que {business.name} m’écrive si un créneau se libère. Ma
          demande s’arrête toute seule, au plus tard le {dayLabel(last)}.
        </label>
        {missing(errors.consent)}
      </div>

      <p className="text-[13.5px] leading-relaxed text-ink-muted">
        Rien n’est réservé : un créneau libéré revient à la première personne
        qui le prend.
      </p>
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      <Button
        type="submit"
        size="lg"
        fullWidth
        state={sending ? "loading" : "idle"}
        loadingLabel="Envoi…"
      >
        M’inscrire sur la liste
      </Button>
    </form>
  );
}
