"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import styles from "@/features/client-forms/components/forms.module.css";
import {
  focusQuestion,
  Questions,
} from "@/features/client-forms/components/questions";
import {
  keptAnswers,
  missingAnswers,
  typeset,
  visibleFields,
  without,
  type Answers,
} from "@/features/client-forms/engine";
import type { ClientFormDto } from "@/features/client-forms/types";

import { fetchForms, submitForm } from "../client/api";
import { useHubRead } from "../client/session";
import { useAppointmentChange } from "../client/use-appointment-change";

/**
 * What the business asks before this visit (docs/CLIENT_FORMS_CONTRACT.md),
 * answered right here. Her answers live on this page until she sends them,
 * never in the browser's storage: the server's receipt is the only proof.
 */
export function VisitForms({
  businessId,
  appointmentId,
}: {
  businessId: string;
  appointmentId: string;
}) {
  const read = useHubRead(`forms:${businessId}`, (signal) =>
    fetchForms(businessId, signal),
  );
  if (read.status === "loading") return null;
  if (read.status === "error")
    return (
      <p className="px-1 text-[14px] text-ink-soft">
        Les questions à remplir avant ce rendez-vous n’ont pas pu être chargées.{" "}
        <button
          type="button"
          onClick={read.reload}
          className="min-h-11 font-medium text-ink underline underline-offset-4"
        >
          Recharger les questions
        </button>
      </p>
    );
  return read.data
    .filter(
      (form) =>
        form.appointmentId === appointmentId &&
        (form.canSubmit || form.receipt),
    )
    .map((form) => (
      <VisitForm
        key={form.assignmentId}
        businessId={businessId}
        form={form}
        onStale={read.reload}
      />
    ));
}

function VisitForm({
  businessId,
  form,
  onStale,
}: {
  businessId: string;
  form: ClientFormDto;
  onStale: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(form.receipt !== null);
  const change = useAppointmentChange();
  const box = useRef<HTMLElement>(null);
  const done = useRef<HTMLParagraphElement>(null);
  useHeightTween(box, `${open}:${sent}`);
  const title = `fiche-${form.assignmentId}`;

  // Leaving with unsent answers asks first; they are kept nowhere else.
  const dirty = !sent && Object.keys(answers).length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function submit() {
    if (change.pending) return;
    const kept = keptAnswers(form.fields, answers);
    const missing = missingAnswers(form.fields, kept);
    setErrors(missing);
    const first = visibleFields(form.fields, kept).find(
      ({ id }) => id in missing,
    );
    if (first) {
      focusQuestion(first.id);
      return;
    }
    const body = form.fields
      .filter(({ id }) => id in kept)
      .map(({ id, attestationText }) => ({
        fieldId: id,
        value: kept[id]!,
        // The very text she was shown goes with her agreement.
        ...(attestationText ? { attestedText: attestationText } : {}),
      }));
    const outcome = await change.send(
      `form:${form.assignmentId}:${JSON.stringify(body)}`,
      (requestId, signal) =>
        submitForm(
          businessId,
          form.assignmentId,
          {
            requestId,
            templateVersionId: form.templateVersionId,
            answers: body,
          },
          signal,
        ),
    );
    if (outcome === "done") {
      setSent(true);
      requestAnimationFrame(() => done.current?.focus());
    } else if (outcome?.code === "field_required") {
      const id = Object.keys(outcome.fieldErrors ?? {})[0];
      if (id) {
        setErrors({ [id]: "Merci de répondre à cette question." });
        focusQuestion(id);
      }
    } else if (
      outcome &&
      [
        "form_already_submitted",
        "form_revoked",
        "form_expired",
        "stale_form",
      ].includes(outcome.code)
    )
      onStale();
  }

  const count = visibleFields(form.fields, answers).length;
  return (
    <section ref={box} aria-labelledby={title} className={styles.sheet}>
      <div className={styles.sheetHead}>
        <p className="text-[13.5px] font-medium text-accent">
          {sent ? "C’est envoyé" : "À remplir avant votre venue"}
        </p>
        <h2 id={title} className="font-display text-ink">
          {typeset(form.title)}
        </h2>
        {sent ? (
          <p
            ref={done}
            tabIndex={-1}
            className="flex items-start gap-2 text-[15px] leading-relaxed text-ink-soft outline-none"
          >
            <CheckIcon size={18} className="mt-1 shrink-0 text-ink" />
            {form.businessName} a vos réponses. Vous n’avez rien d’autre à
            faire.
          </p>
        ) : (
          <>
            {form.intro ? (
              <p className="text-[15px] leading-relaxed text-ink-soft">
                {typeset(form.intro)}
              </p>
            ) : null}
            {open ? null : (
              <Button
                size="lg"
                className="mt-2 w-fit max-sm:w-full"
                onClick={() => {
                  setOpen(true);
                  if (form.fields[0]) focusQuestion(form.fields[0].id);
                }}
              >
                {count > 1 ? `Répondre aux ${count} questions` : "Répondre"}
              </Button>
            )}
          </>
        )}
      </div>
      {open && !sent ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Questions
            fields={form.fields}
            answers={answers}
            errors={errors}
            disabled={change.pending}
            onAnswer={(id, value) => {
              change.clearError();
              setAnswers((before) => ({ ...before, [id]: value }));
              setErrors((all) => without(all, id));
            }}
          />
          <div className={styles.sheetFoot}>
            {change.error && change.error.code !== "field_required" ? (
              <Notice
                tone={change.error.code === "network" ? "offline" : "error"}
                title="Vos réponses ne sont pas parties"
              >
                {change.error.code === "network"
                  ? "Elles sont toujours là. Vérifiez votre connexion et envoyez-les de nouveau : elles ne compteront qu’une fois."
                  : "Elles sont toujours là. Réessayez dans un instant."}
              </Notice>
            ) : null}
            <Button
              type="submit"
              size="lg"
              fullWidth
              state={change.pending ? "loading" : "idle"}
              loadingLabel="Envoi…"
            >
              Envoyer mes réponses
            </Button>
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Seul l’établissement les lit. Une fois envoyées, elles ne se
              modifient plus.
            </p>
          </div>
        </form>
      ) : null}
    </section>
  );
}
