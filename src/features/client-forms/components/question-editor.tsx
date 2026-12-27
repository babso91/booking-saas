"use client";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextAreaField, TextField } from "@/components/ui/field";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";

import { conditionsOf, nextId } from "../engine";
import type { FormFieldDto, FormFieldType } from "../types";
import styles from "./forms.module.css";

export const kinds: { value: FormFieldType; label: string }[] = [
  { value: "short_text", label: "Texte libre" },
  { value: "single_choice", label: "Choix" },
  { value: "boolean", label: "Oui ou non" },
  { value: "attestation", label: "Phrase à cocher" },
];

/** One question, changed right where it stands on the sheet. */
export function QuestionEditor({
  field,
  before,
  first,
  last,
  only,
  error,
  onChange,
  onMove,
  onRemove,
  onDone,
}: {
  field: FormFieldDto;
  /** The questions asked earlier: this one may depend on an answer to them. */
  before: FormFieldDto[];
  first: boolean;
  last: boolean;
  only: boolean;
  error?: string;
  onChange: (change: Partial<FormFieldDto>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const options = field.options ?? [];
  const conditions = before.flatMap((source, index) =>
    source.label.trim()
      ? conditionsOf(source).map(({ equals, label }) => ({
          value: JSON.stringify({ field: source.id, equals }),
          label: `Si la réponse ${index + 1} est « ${label || "…"} »`,
        }))
      : [],
  );
  const aboutLabel = error?.includes("question") ? error : undefined;
  const other = aboutLabel ? undefined : error;

  return (
    <div className={styles.editor}>
      <TextAreaField
        id={`question-${field.id}`}
        label="Ta question"
        rows={1}
        className="min-h-14!"
        maxLength={200}
        value={field.label}
        error={aboutLabel}
        onChange={(event) => onChange({ label: event.target.value })}
      />
      <ChoiceChips
        legend="On y répond par"
        name={`kind-${field.id}`}
        value={field.type}
        options={kinds}
        onChange={(type) =>
          onChange({
            type,
            // Two answers to write at once: a choice needs at least two.
            ...(type === "single_choice" && options.length < 2
              ? {
                  options: [
                    { id: "c1", label: "" },
                    { id: "c2", label: "" },
                  ],
                }
              : {}),
          })
        }
      />
      {field.type === "single_choice" ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-[15px] font-medium text-ink">
            Les réponses possibles
          </legend>
          {options.map((option, index) => (
            <div key={option.id} className={styles.option}>
              <input
                aria-label={`Réponse ${index + 1}`}
                value={option.label}
                maxLength={200}
                placeholder={`Réponse ${index + 1}`}
                onChange={(event) =>
                  onChange({
                    options: options.map((item) =>
                      item.id === option.id
                        ? { ...item, label: event.target.value }
                        : item,
                    ),
                  })
                }
              />
              <button
                type="button"
                aria-label={`Retirer la réponse ${index + 1}`}
                disabled={options.length <= 2}
                onClick={() =>
                  onChange({
                    options: options.filter(({ id }) => id !== option.id),
                  })
                }
              >
                <CloseIcon size={16} />
              </button>
            </div>
          ))}
          {options.length < 20 ? (
            <button
              type="button"
              className={styles.quiet}
              onClick={() =>
                onChange({
                  options: [
                    ...options,
                    { id: nextId("c", options), label: "" },
                  ],
                })
              }
            >
              <PlusIcon size={16} /> Ajouter une réponse
            </button>
          ) : null}
        </fieldset>
      ) : null}
      {field.type === "attestation" ? (
        <TextAreaField
          label="La phrase à cocher"
          rows={2}
          className="min-h-20!"
          maxLength={2000}
          hint="Écris-la à la première personne : « Je préviendrai… »"
          value={field.attestationText ?? ""}
          onChange={(event) =>
            onChange({ attestationText: event.target.value })
          }
        />
      ) : null}
      {other ? (
        <p role="alert" className="text-[13.5px] text-danger">
          {other}
        </p>
      ) : null}
      <TextField
        label="Une précision sous la question"
        optional
        maxLength={500}
        value={field.help ?? ""}
        onChange={(event) => onChange({ help: event.target.value })}
      />
      {conditions.length ? (
        <SelectField
          label="Quand la poser"
          value={field.showIf ? JSON.stringify(field.showIf) : ""}
          onChange={(event) =>
            onChange({
              showIf: event.target.value
                ? JSON.parse(event.target.value)
                : null,
            })
          }
        >
          <option value="">Toujours</option>
          {conditions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      ) : null}
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[15px] text-ink">
        Réponse obligatoire
        <Switch
          checked={field.required}
          onChange={(event) => onChange({ required: event.target.checked })}
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button size="md" variant="secondary" onClick={onDone}>
          C’est bon
        </Button>
        <button
          type="button"
          className={styles.quiet}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          Monter
        </button>
        <button
          type="button"
          className={styles.quiet}
          disabled={last}
          onClick={() => onMove(1)}
        >
          Descendre
        </button>
        <button
          type="button"
          className={styles.quiet}
          disabled={only}
          onClick={onRemove}
        >
          Supprimer
        </button>
      </div>
    </div>
  );
}
