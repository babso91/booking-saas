import type { FormDraft, FormFieldDto } from "./types";

// A form's own rules, the same on both sides: which questions are shown,
// which answers count, what is missing. PostgreSQL recomputes all of it when
// the answers arrive; the screens only use it to ask the right questions.

export type Answers = Record<string, string | boolean>;

/** The questions asked for these answers, in order. */
export function visibleFields(fields: FormFieldDto[], answers: Answers) {
  const shown = new Set<string>();
  return fields.filter(({ id, showIf }) => {
    const visible =
      !showIf ||
      (shown.has(showIf.field) && answers[showIf.field] === showIf.equals);
    if (visible) shown.add(id);
    return visible;
  });
}

const answered = (field: FormFieldDto, value: string | boolean | undefined) =>
  field.type === "attestation"
    ? value === true
    : typeof value === "string"
      ? value.trim() !== ""
      : value !== undefined;

/** Only real answers to questions asked: a hidden one is never kept. */
export function keptAnswers(fields: FormFieldDto[], answers: Answers): Answers {
  return Object.fromEntries(
    visibleFields(fields, answers)
      .filter((field) => answered(field, answers[field.id]))
      .map(({ id }) => [id, answers[id]!]),
  );
}

/** What is missing, by question. */
export function missingAnswers(fields: FormFieldDto[], answers: Answers) {
  return Object.fromEntries(
    visibleFields(fields, answers)
      .filter((field) => field.required && !answered(field, answers[field.id]))
      .map(({ id, type }) => [
        id,
        type === "attestation"
          ? "Merci de confirmer pour continuer."
          : type === "short_text"
            ? "Merci de répondre à cette question."
            : "Merci de choisir une réponse.",
      ]),
  );
}

/** Her words as shown: a « ? » never falls alone on the next line. The words
    themselves, sent back with an agreement, stay as she typed them. */
export const typeset = (text: string) =>
  text.replace(/ ([?!:;»])/g, "\u00a0$1").replaceAll("« ", "«\u00a0");

/** The other questions' messages, once this one is being answered. */
export const without = (errors: Record<string, string>, fieldId: string) =>
  Object.fromEntries(Object.entries(errors).filter(([id]) => id !== fieldId));

/** What was answered, in words. */
export function answerWords(field: FormFieldDto, value: string | boolean) {
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  return field.options?.find(({ id }) => id === value)?.label ?? value;
}

/** A question asked only after another: the answers it can depend on. */
export const conditionsOf = (field: FormFieldDto) =>
  field.type === "boolean"
    ? [
        { equals: true, label: "Oui" },
        { equals: false, label: "Non" },
      ]
    : (field.options ?? []).map(({ id, label }) => ({ equals: id, label }));

/** After a question moved, changed or left: a condition that no longer holds
    (its question must come before, with that very answer) is let go. */
export function tidy(fields: FormFieldDto[]): FormFieldDto[] {
  return fields.map((field, index) => {
    const { showIf } = field;
    if (!showIf) return field;
    const source = fields.slice(0, index).find(({ id }) => id === showIf.field);
    return source &&
      conditionsOf(source).some(({ equals }) => equals === showIf.equals)
      ? field
      : { ...field, showIf: null };
  });
}

/** What the form still lacks, by question ("title" for the form itself):
    the rules PostgreSQL applies (private.form_check_draft). */
export function draftProblems(draft: FormDraft): Record<string, string> {
  const found: Record<string, string> = {};
  if (!draft.title.trim()) found.title = "Donne un titre à ton questionnaire.";
  for (const { id, type, label, options, attestationText } of draft.fields) {
    const names = (options ?? []).map((o) => o.label.trim().toLowerCase());
    if (!label.trim()) found[id] = "Écris la question.";
    else if (type === "attestation" && !attestationText?.trim())
      found[id] = "Écris la phrase à confirmer.";
    else if (type === "single_choice" && names.filter(Boolean).length < 2)
      found[id] = "Il faut au moins deux réponses possibles.";
    else if (
      type === "single_choice" &&
      new Set(names.filter(Boolean)).size < names.filter(Boolean).length
    )
      found[id] = "Deux réponses sont identiques.";
  }
  return found;
}

/** What is written, as PostgreSQL wants it: no empty answer left over, and
    only the parts its kind of question has. */
export function cleanDraft(draft: FormDraft): FormDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    intro: draft.intro.trim(),
    fields: tidy(
      draft.fields.map(
        ({
          id,
          type,
          label,
          required,
          help,
          options,
          attestationText,
          showIf,
        }) => ({
          id,
          type,
          label: label.trim(),
          required,
          help: help?.trim() || null,
          showIf,
          ...(type === "single_choice"
            ? {
                options: (options ?? [])
                  .map((option) => ({ ...option, label: option.label.trim() }))
                  .filter((option) => option.label),
              }
            : {}),
          ...(type === "attestation"
            ? { attestationText: attestationText?.trim() }
            : {}),
        }),
      ),
    ),
  };
}

/** The next free id of a list ("q4", "c3"): an id never serves twice. */
export const nextId = (letter: "q" | "c", list: { id: string }[]) =>
  letter +
  (Math.max(
    0,
    ...list.map(({ id }) => Number(/^[qc](\d{1,6})$/.exec(id)?.[1] ?? 0)),
  ) +
    1);
