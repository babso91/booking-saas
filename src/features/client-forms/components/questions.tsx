"use client";

import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { TextAreaField } from "@/components/ui/field";
import { cn } from "@/lib/cn";

import { keptAnswers, typeset, visibleFields, type Answers } from "../engine";
import type { FormFieldDto } from "../types";
import styles from "./forms.module.css";

/** The questions as the client answers them: their number waits in the
    margin, and is ticked off once answered. */
export function Questions({
  fields,
  answers,
  errors,
  disabled,
  onAnswer,
}: {
  fields: FormFieldDto[];
  answers: Answers;
  errors: Record<string, string>;
  disabled?: boolean;
  onAnswer: (fieldId: string, value: string | boolean) => void;
}) {
  const done = keptAnswers(fields, answers);
  return (
    <ol className={styles.questions}>
      {visibleFields(fields, answers).map((field, index) => (
        <li key={field.id} data-field={field.id} className={styles.question}>
          <span
            aria-hidden="true"
            className={styles.number}
            data-done={field.id in done || undefined}
          >
            {field.id in done ? <CheckIcon size={16} /> : index + 1}
          </span>
          <Question
            field={field}
            value={answers[field.id]}
            error={errors[field.id]}
            disabled={disabled}
            onAnswer={(value) => onAnswer(field.id, value)}
          />
        </li>
      ))}
    </ol>
  );
}

function Question({
  field,
  value,
  error,
  disabled,
  onAnswer,
}: {
  field: FormFieldDto;
  value: string | boolean | undefined;
  error?: string;
  disabled?: boolean;
  onAnswer: (value: string | boolean) => void;
}) {
  const id = `fiche-${field.id}`;
  if (field.type === "short_text")
    return (
      <TextAreaField
        id={id}
        rows={1}
        label={typeset(field.label)}
        optional={!field.required}
        hint={field.help ? typeset(field.help) : undefined}
        error={error}
        maxLength={1000}
        autoComplete="off"
        className="min-h-14!"
        value={typeof value === "string" ? value : ""}
        readOnly={disabled}
        onChange={(event) => onAnswer(event.target.value)}
      />
    );

  const agrees = field.type === "attestation";
  const choices =
    field.type === "boolean"
      ? [
          { value: true, label: "Oui" },
          { value: false, label: "Non" },
        ]
      : (field.options ?? []).map((option) => ({
          value: option.id,
          label: option.label,
        }));
  return (
    <fieldset
      disabled={disabled}
      className="flex min-w-0 flex-col gap-2.5"
      aria-describedby={
        [error ? `${id}-error` : "", field.help ? `${id}-hint` : ""]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      <legend className="mb-2.5 text-[15px] font-medium text-ink">
        {typeset(field.label)}
        {field.required ? null : (
          <span className="ml-1.5 text-[13px] font-normal text-ink-muted">
            facultatif
          </span>
        )}
      </legend>
      {field.help ? (
        <p id={`${id}-hint`} className="-mt-3 text-[13.5px] text-ink-muted">
          {typeset(field.help)}
        </p>
      ) : null}
      {agrees ? (
        <label
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-2xl border bg-paper-raised px-4 py-3.5 text-[15px] leading-relaxed text-ink transition-colors",
            error ? "border-danger/70" : "border-line has-checked:border-ink",
          )}
        >
          <input
            type="checkbox"
            checked={value === true}
            aria-invalid={error ? true : undefined}
            onChange={(event) => onAnswer(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-[var(--ink)]"
          />
          {typeset(field.attestationText ?? "")}
        </label>
      ) : (
        <div className="flex flex-wrap gap-2">
          {choices.map((choice) => (
            <label
              key={String(choice.value)}
              className={cn(
                "relative flex min-h-11 cursor-pointer items-center rounded-3xl border px-4 py-2 text-[15px] leading-snug transition-[background-color,border-color,color,scale] duration-200 ease-soft select-none active:scale-[0.97]",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                value === choice.value
                  ? "border-ink bg-ink text-paper-raised"
                  : error
                    ? "border-danger/70 bg-paper-raised text-ink"
                    : "border-line bg-paper-raised text-ink-soft hover:border-line-strong hover:text-ink",
              )}
            >
              <input
                type="radio"
                name={id}
                checked={value === choice.value}
                onChange={() => onAnswer(choice.value)}
                className="sr-only"
              />
              {choice.label}
            </label>
          ))}
        </div>
      )}
      {error ? (
        <p
          id={`${id}-error`}
          className="flex animate-message items-start gap-1.5 text-[13.5px] leading-snug text-danger"
        >
          <AlertIcon size={16} className="mt-px shrink-0" /> {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Puts the first question to look at under her eyes and fingers. */
export const focusQuestion = (fieldId: string) =>
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(
        `[data-field="${fieldId}"] :is(input, textarea)`,
      )
      ?.focus(),
  );
