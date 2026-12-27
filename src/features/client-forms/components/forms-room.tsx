"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CheckIcon, PlusIcon } from "@/components/ui/icons";
import { carryFrom, useCarryTo, useFlip } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import {
  fingerprintOf,
  requestKeyFor,
  type RequestKey,
} from "@/features/agenda/client/request-id";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { useClientWords } from "@/features/experience/studio/wording";
import room from "@/features/money/components/money.module.css";
import { cn } from "@/lib/cn";

import {
  cleanDraft,
  conditionsOf,
  draftProblems,
  missingAnswers,
  nextId,
  tidy,
  typeset,
  visibleFields,
  without,
  type Answers,
} from "../engine";
import { useFormsActions } from "../forms-actions";
import { blankForm, starts } from "../starts";
import type { FormDraft, FormFieldDto, FormTemplateDto } from "../types";
import styles from "./forms.module.css";
import { kinds, QuestionEditor } from "./question-editor";
import { focusQuestion, Questions } from "./questions";

// "Questionnaires": one sheet in large, written on directly, the others
// beside it. The one tapped comes up and takes its place. A sheet that serves
// is drawn in full; one nobody can be sent yet is only sketched.

type Desk = {
  /** null: not created yet. */
  templateId: string | null;
  draft: FormDraft;
  /** As the server holds it (or as it was started), to know what changed. */
  held: string;
  /** Saved, but the version in use is still the one before. */
  behind: boolean;
};
const deskOf = ({ templateId, draft }: FormTemplateDto): Desk => ({
  templateId,
  draft,
  held: JSON.stringify(draft),
  behind: false,
});
const startDesk = (draft: FormDraft): Desk => ({
  templateId: null,
  draft,
  held: JSON.stringify(draft),
  behind: false,
});
const inUse = (template?: FormTemplateDto) =>
  Boolean(template?.published.length);
const count = (fields: FormFieldDto[]) =>
  `${fields.length} question${fields.length > 1 ? "s" : ""}`;

export function FormsRoom({ initial }: { initial: FormTemplateDto[] }) {
  const look = useDashboardStyle();
  const actions = useFormsActions();
  const { clients } = useClientWords();
  const [templates, setTemplates] = useState(initial);
  const [desk, setDesk] = useState<Desk | null>(() => {
    const first = initial.find(inUse) ?? initial[0];
    return first ? deskOf(first) : null;
  });
  const [open, setOpen] = useState<string | null>(null);
  const [trying, setTrying] = useState<Answers | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);
  const [leaving, setLeaving] = useState<Desk | null>(null);
  const [busy, setBusy] = useState<"use" | "keep" | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const saving = useRef<RequestKey | null>(null);
  const publishing = useRef<RequestKey | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);

  const current = templates.find(
    ({ templateId }) => templateId === desk?.templateId,
  );
  const fields = desk?.draft.fields ?? [];
  const changed = desk !== null && JSON.stringify(desk.draft) !== desk.held;
  const used = inUse(current);
  const toUse = desk !== null && (!used || changed || desk.behind);

  useCarryTo(`form:${desk?.templateId}`, paper);
  useFlip(list, fields.map(({ id }) => id).join());
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  function show(next: Desk) {
    setDesk(next);
    setOpen(null);
    setTrying(null);
    setErrors({});
    setError(null);
    setSaid(null);
    setStarting(false);
    setLeaving(null);
    saving.current = publishing.current = null;
    scroll.current?.scrollTo?.({ top: 0 });
  }
  const go = (next: Desk) => (changed ? setLeaving(next) : show(next));

  function write(change: Partial<FormDraft>) {
    setSaid(null);
    setDesk((now) => now && { ...now, draft: { ...now.draft, ...change } });
  }
  const setFields = (next: FormFieldDto[]) => write({ fields: tidy(next) });
  function changeField(id: string, change: Partial<FormFieldDto>) {
    setErrors((all) => without(all, id));
    setFields(
      fields.map((field) =>
        field.id === id ? { ...field, ...change } : field,
      ),
    );
  }
  function add() {
    const id = nextId("q", fields);
    setFields([
      ...fields,
      {
        id,
        type: "short_text",
        label: "",
        required: false,
        help: null,
        showIf: null,
      },
    ]);
    setOpen(id);
    focusQuestion(id);
  }
  function move(index: number, by: -1 | 1) {
    const next = [...fields];
    next.splice(index + by, 0, ...next.splice(index, 1));
    setFields(next);
  }

  async function save(use: boolean) {
    if (!desk || busy) return;
    const problems = draftProblems(desk.draft);
    setErrors(problems);
    setError(null);
    setSaid(null);
    const wrong = problems.title
      ? "title"
      : fields.find(({ id }) => id in problems)?.id;
    if (wrong) {
      setTrying(null);
      setOpen(wrong);
      focusQuestion(wrong);
      return;
    }
    setBusy(use ? "use" : "keep");
    const draft = cleanDraft(desk.draft);
    let template = current;
    if (!template || changed) {
      const input = template
        ? {
            templateId: template.templateId,
            expectedDraftVersion: template.draftVersion,
            draft,
          }
        : { draft };
      saving.current = requestKeyFor(saving.current, fingerprintOf(input));
      const sent = { ...input, requestId: saving.current.id };
      const result = await callAction(() =>
        template
          ? actions.saveFormDraftAction(sent)
          : actions.createFormTemplateAction(sent),
      );
      if (!result.ok) return failed(result.error, template?.templateId);
      saving.current = null;
      template = hold(result.data, use);
    }
    if (use) {
      const input = {
        templateId: template.templateId,
        expectedDraftVersion: template.draftVersion,
      };
      publishing.current = requestKeyFor(
        publishing.current,
        fingerprintOf(input),
      );
      const requestId = publishing.current.id;
      const result = await callAction(() =>
        actions.publishFormTemplateAction({ ...input, requestId }),
      );
      if (!result.ok) return failed(result.error, template.templateId);
      publishing.current = null;
      hold(result.data, false);
    }
    setBusy(null);
    setOpen(null);
    setSaid(
      !use
        ? "Gardé de côté. Personne ne le voit."
        : used
          ? "C’est à jour. Ceux déjà envoyés gardent leurs questions."
          : "Il est prêt : envoie-le depuis un rendez-vous à venir.",
    );
  }

  /** What the server now holds becomes the sheet, wherever she was. */
  function hold(template: FormTemplateDto, behind: boolean) {
    setTemplates((all) =>
      all.some(({ templateId }) => templateId === template.templateId)
        ? all.map((item) =>
            item.templateId === template.templateId ? template : item,
          )
        : [template, ...all],
    );
    setDesk({ ...deskOf(template), behind: behind && inUse(template) });
    return template;
  }

  async function failed(reason: UiError, templateId?: string) {
    if (reason.code === "version_conflict" && templateId) {
      // Changed from another device: her words stay, over the fresh version.
      const fresh = await callAction(() =>
        actions.readFormTemplateAction({ templateId }),
      );
      if (fresh.ok)
        setTemplates((all) =>
          all.map((item) =>
            item.templateId === templateId ? fresh.data : item,
          ),
        );
    }
    setError(reason);
    setBusy(null);
  }

  const copy = error && describeError(error);
  const clash = error?.code === "version_conflict";
  const asked = trying ? visibleFields(fields, trying) : [];

  return (
    <div data-look={look} className={room.room}>
      <div
        ref={scroll}
        className={room.scroll}
        tabIndex={0}
        role="region"
        aria-label="Questionnaires"
      >
        <div className={cn(room.page, desk && styles.desk)}>
          <header className={room.head}>
            <h1>Questionnaires</h1>
            {desk ? (
              <Button
                size="md"
                icon={<PlusIcon size={20} />}
                onClick={() => setStarting(true)}
                className="max-sm:size-12 max-sm:gap-0 max-sm:rounded-full max-sm:px-0"
              >
                <span className="max-sm:sr-only">Nouveau questionnaire</span>
              </Button>
            ) : null}
          </header>

          {desk ? (
            <section
              ref={paper}
              aria-labelledby="form-title"
              className={styles.sheet}
              data-sketch={used ? undefined : ""}
            >
              <div className={styles.sheetHead}>
                <p id="form-state" className={styles.state}>
                  {trying
                    ? `Comme tes ${clients} le verront`
                    : !used
                      ? "Brouillon : pas encore utilisable"
                      : changed || desk.behind
                        ? "Changements pas encore enregistrés"
                        : "Prêt à envoyer"}
                </p>
                {trying ? (
                  <>
                    <h2 id="form-title">{desk.draft.title || "Sans titre"}</h2>
                    {desk.draft.intro ? <p>{desk.draft.intro}</p> : null}
                  </>
                ) : (
                  <>
                    <h2 id="form-title" className="sr-only">
                      {desk.draft.title || "Questionnaire sans titre"}
                    </h2>
                    <div data-field="title" className="grid gap-1">
                      <textarea
                        aria-label="Titre du questionnaire"
                        aria-invalid={errors.title ? true : undefined}
                        aria-describedby={
                          errors.title ? "form-title-error" : undefined
                        }
                        rows={1}
                        maxLength={120}
                        placeholder="Un titre"
                        className={cn(styles.title, styles.write)}
                        value={desk.draft.title}
                        onChange={(event) => {
                          setErrors((all) => without(all, "title"));
                          write({
                            title: event.target.value.replaceAll("\n", " "),
                          });
                        }}
                      />
                      {errors.title ? (
                        <p
                          id="form-title-error"
                          role="alert"
                          className="text-[13.5px] text-danger"
                        >
                          {errors.title}
                        </p>
                      ) : null}
                    </div>
                    <textarea
                      aria-label="Un mot avant les questions"
                      rows={1}
                      maxLength={2000}
                      placeholder="Un mot avant les questions (facultatif)"
                      className={styles.write}
                      value={desk.draft.intro}
                      onChange={(event) => write({ intro: event.target.value })}
                    />
                  </>
                )}
              </div>

              {trying ? (
                <Questions
                  fields={fields}
                  answers={trying}
                  errors={errors}
                  onAnswer={(id, value) => {
                    setSaid(null);
                    setErrors((all) => without(all, id));
                    setTrying({ ...trying, [id]: value });
                  }}
                />
              ) : (
                <ol ref={list} className={styles.questions}>
                  {fields.map((field, index) => (
                    <li
                      key={field.id}
                      data-field={field.id}
                      data-flip={field.id}
                      className={styles.question}
                    >
                      <span aria-hidden="true" className={styles.number}>
                        {index + 1}
                      </span>
                      {open === field.id ? (
                        <QuestionEditor
                          field={field}
                          before={fields.slice(0, index)}
                          first={index === 0}
                          last={index === fields.length - 1}
                          only={fields.length === 1}
                          error={errors[field.id]}
                          onChange={(change) => changeField(field.id, change)}
                          onMove={(by) => move(index, by)}
                          onRemove={() => {
                            setOpen(null);
                            setFields(
                              fields.filter(({ id }) => id !== field.id),
                            );
                          }}
                          onDone={() => setOpen(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          className={styles.written}
                          aria-expanded={false}
                          onClick={() => {
                            setOpen(field.id);
                            focusQuestion(field.id);
                          }}
                        >
                          <Written field={field} fields={fields} />
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <div className={styles.sheetFoot}>
                {trying ? (
                  <>
                    <Button
                      size="lg"
                      variant="secondary"
                      fullWidth
                      onClick={() => {
                        const missing = missingAnswers(fields, trying);
                        setErrors(missing);
                        const first = asked.find(({ id }) => id in missing);
                        if (first) focusQuestion(first.id);
                        else setSaid("Tout est rempli. Rien n’a été envoyé.");
                      }}
                    >
                      Essayer l’envoi
                    </Button>
                    <button
                      type="button"
                      className={styles.quiet}
                      onClick={() => {
                        setErrors({});
                        setTrying(null);
                      }}
                    >
                      Revenir à l’écriture
                    </button>
                  </>
                ) : (
                  <>
                    {fields.length < 50 ? (
                      <button
                        type="button"
                        className={styles.quiet}
                        onClick={add}
                      >
                        <PlusIcon size={18} /> Ajouter une question
                      </button>
                    ) : null}
                    {toUse ? (
                      <Button
                        size="lg"
                        fullWidth
                        state={busy === "use" ? "loading" : "idle"}
                        disabled={busy === "keep"}
                        loadingLabel="J’enregistre"
                        onClick={() => void save(true)}
                      >
                        {used ? "Enregistrer" : "Utiliser ce questionnaire"}
                      </Button>
                    ) : null}
                    <div className="flex flex-wrap gap-x-5">
                      <button
                        type="button"
                        className={styles.quiet}
                        onClick={() => {
                          setOpen(null);
                          setErrors({});
                          setSaid(null);
                          setTrying({});
                        }}
                      >
                        L’essayer
                      </button>
                      {!used && (changed || !current) ? (
                        <button
                          type="button"
                          className={styles.quiet}
                          disabled={busy !== null}
                          onClick={() => void save(false)}
                        >
                          Garder en brouillon
                        </button>
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            </section>
          ) : null}

          <div className={cn(room.lists, styles.side)}>
            <div aria-live="polite" className="empty:hidden">
              {said ? (
                <p className={room.said}>
                  <CheckIcon size={18} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">{said}</span>
                </p>
              ) : null}
            </div>
            {copy ? (
              <Notice
                tone={error.code === "network" ? "offline" : "error"}
                title={copy.title}
              >
                {clash
                  ? "Il a été changé depuis un autre appareil. Tes mots sont toujours là : enregistre de nouveau pour les garder."
                  : copy.message}
              </Notice>
            ) : null}

            {desk ? (
              templates.length > 1 || (templates.length && !current) ? (
                <section aria-labelledby="form-list" className={room.list}>
                  <h2 id="form-list">Tes questionnaires</h2>
                  <ul>
                    {templates.map((template) => (
                      <li key={template.templateId}>
                        <button
                          type="button"
                          className={room.line}
                          aria-pressed={template === current}
                          onClick={(event) => {
                            if (template === current) return;
                            if (!changed)
                              carryFrom(
                                `form:${template.templateId}`,
                                event.currentTarget,
                              );
                            go(deskOf(template));
                          }}
                        >
                          <span className={room.who}>
                            <b>{template.draft.title}</b>
                            {count(template.draft.fields)}
                          </span>
                          <span className={styles.tag}>
                            {inUse(template) ? "Prêt" : "Brouillon"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null
            ) : (
              <section aria-labelledby="form-starts" className={room.list}>
                <h2 id="form-starts">Pour commencer</h2>
                <p className={room.empty}>
                  Pose tes questions avant le rendez-vous, et arrive en sachant
                  déjà tout. Prends un modèle et change ce que tu veux.
                </p>
                <Starts onPick={(draft) => show(startDesk(draft))} />
              </section>
            )}

            {desk ? (
              <section aria-labelledby="form-how" className={room.list}>
                <h2 id="form-how">L’envoyer</h2>
                <p className={room.empty}>
                  Ouvre un rendez-vous à venir et touche « Envoyer ». Tes{" "}
                  {clients} répondent depuis leur espace en ligne, et tu lis les
                  réponses au même endroit.
                </p>
              </section>
            ) : null}
            <p className={room.legal}>
              Ne demande pas d’informations de santé ici (allergies,
              traitements, grossesse) : elles demandent une protection
              particulière. Fais plutôt cocher une phrase comme « Je préviendrai
              de vive voix ».
            </p>
          </div>
        </div>
      </div>

      <Sheet
        open={starting}
        onClose={() => setStarting(false)}
        title="Nouveau questionnaire"
        description="Prends un modèle, tu changeras ce que tu veux."
      >
        <div data-look={look} className={room.room}>
          <div className={cn(room.list, "flex-1")}>
            <Starts
              onPick={(draft) => {
                setStarting(false);
                go(startDesk(draft));
              }}
            />
          </div>
        </div>
      </Sheet>
      <ConfirmDialog
        open={leaving !== null}
        title="Laisser tes changements ?"
        description="Ils ne sont pas enregistrés, ils seront perdus."
        confirmLabel="Laisser tomber"
        cancelLabel="Continuer d’écrire"
        tone="danger"
        onConfirm={() => leaving && show(leaving)}
        onCancel={() => setLeaving(null)}
      />
    </div>
  );
}

function Starts({ onPick }: { onPick: (draft: FormDraft) => void }) {
  return (
    <ul>
      <li>
        <button
          type="button"
          className={room.line}
          onClick={() => onPick(blankForm)}
        >
          <span className={room.who}>
            <b>Page blanche</b>
            Tu écris tout
          </span>
          <PlusIcon size={18} />
        </button>
      </li>
      {starts.map(({ trade, draft }) => (
        <li key={trade}>
          <button
            type="button"
            className={room.line}
            onClick={() => onPick(draft)}
          >
            <span className={room.who}>
              <b>{draft.title}</b>
              {trade}
            </span>
            <span className={styles.tag}>{count(draft.fields)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A question at rest: its words, then how it is answered. */
function Written({
  field,
  fields,
}: {
  field: FormFieldDto;
  fields: FormFieldDto[];
}) {
  const source = fields.findIndex(({ id }) => id === field.showIf?.field);
  const when =
    source >= 0 &&
    conditionsOf(fields[source]!).find(
      ({ equals }) => equals === field.showIf!.equals,
    );
  return (
    <>
      <b>{typeset(field.label) || "Question à écrire"}</b>
      {field.help ? <span>{typeset(field.help)}</span> : null}
      {field.type === "attestation" ? (
        <span>{typeset(`« ${field.attestationText || "…"} »`)}</span>
      ) : field.type === "single_choice" || field.type === "boolean" ? (
        <span className={styles.chips}>
          {(field.type === "boolean"
            ? ["Oui", "Non"]
            : (field.options ?? []).map(({ label }) => label || "…")
          ).map((label, index) => (
            <i key={index}>{label}</i>
          ))}
        </span>
      ) : (
        <span className={styles.rule} />
      )}
      <small>
        {[
          kinds.find(({ value }) => value === field.type)!.label,
          field.required ? "obligatoire" : "facultatif",
          when
            ? typeset(`si la réponse ${source + 1} est « ${when.label} »`)
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </>
  );
}
