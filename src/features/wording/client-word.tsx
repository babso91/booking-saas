"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { useClientTerm } from "@/features/experience/studio/wording";

import {
  CLIENT,
  CLIENTE,
  clientTermSchema,
  clientWords,
  pluralOf,
  TERM_MAX,
  type ClientTerm,
} from "./model";

type Choice = "client" | "cliente" | "other";
const ready = { client: CLIENT, cliente: CLIENTE };
const choiceOf = ({ one }: ClientTerm): Choice =>
  one === "client" || one === "cliente" ? one : "other";

/**
 * How she names the people who book: « clients », « clientes », or her own
 * word. Opened from the very title it renames.
 */
export function ClientWord() {
  const { term } = useClientTerm();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 w-fit cursor-pointer items-center text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
      >
        Changer ce mot
      </button>
      {open ? <WordSheet term={term} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function WordSheet({
  term,
  onClose,
}: {
  term: ClientTerm;
  onClose: () => void;
}) {
  const { save } = useClientTerm();
  const [choice, setChoice] = useState<Choice>(() => choiceOf(term));
  const mine = choice === "other" && choiceOf(term) === "other";
  const [one, setOne] = useState(mine ? term.one : "");
  /** null: still the plural we propose. */
  const [many, setMany] = useState<string | null>(
    mine && term.many !== pluralOf(term.one) ? term.many : null,
  );
  const [feminine, setFeminine] = useState(mine && term.feminine);
  const [state, setState] = useState<"idle" | "loading">("idle");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const typed = clientTermSchema.safeParse({
    one,
    many: many ?? pluralOf(one.trim()),
    feminine,
  });
  const next =
    choice === "other" ? (typed.success ? typed.data : null) : ready[choice];
  const wrong = (key: "one" | "many") =>
    tried && typed.error?.issues.some((issue) => issue.path[0] === key)
      ? `Des lettres seulement, de 2 à ${TERM_MAX}.`
      : undefined;
  const words = clientWords(next ?? CLIENT);

  async function submit() {
    setTried(true);
    if (state === "loading") return;
    if (!next) return field.current?.focus();
    setState("loading");
    setError(null);
    const result = await callAction(() => save({ clientTerm: next }));
    if (result.ok) return onClose();
    setState("idle");
    setError(result.error);
  }

  return (
    <Sheet
      open
      onClose={() => (state === "loading" ? undefined : onClose())}
      title="Comment tu les appelles ?"
      description="Ce mot s’écrit partout dans ton espace, et sur ton site dans le titre des avis."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="ghost"
            size="md"
            onClick={onClose}
            disabled={state === "loading"}
          >
            Annuler
          </Button>
          <Button
            type="submit"
            form="client-word"
            size="md"
            state={state}
            loadingLabel="Enregistrement…"
          >
            Garder ce mot
          </Button>
        </div>
      }
    >
      <form
        id="client-word"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-6 pt-1"
      >
        {/* The word as it will be read, changing under her thumb. */}
        <div
          aria-live="polite"
          className="flex flex-col gap-1 border-b border-line pb-5"
        >
          <p className="font-display text-[clamp(28px,9vw,44px)] leading-none wrap-anywhere text-ink">
            {next ? words.Clients : "…"}
          </p>
          <p className="text-[14.5px] text-ink-muted">
            {next
              ? `Ajouter ${words.aClient} · Avis des ${words.clients}`
              : "Écris ton mot juste en dessous."}
          </p>
        </div>

        <ChoiceChips
          legend="Ton mot"
          name="client-word"
          value={choice}
          options={[
            { value: "client", label: "Clients" },
            { value: "cliente", label: "Clientes" },
            { value: "other", label: "Un autre mot" },
          ]}
          onChange={(value) => {
            setChoice(value);
            setTried(false);
            if (value === "other")
              requestAnimationFrame(() => field.current?.focus());
          }}
        />

        {choice === "other" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                ref={field}
                label="Une personne"
                placeholder="élève"
                value={one}
                maxLength={TERM_MAX}
                autoCapitalize="none"
                autoComplete="off"
                error={wrong("one")}
                onChange={(event) => setOne(event.target.value)}
              />
              <TextField
                label="Plusieurs"
                placeholder="élèves"
                value={many ?? pluralOf(one.trim())}
                maxLength={TERM_MAX}
                autoCapitalize="none"
                autoComplete="off"
                error={one.trim() ? wrong("many") : undefined}
                onChange={(event) => setMany(event.target.value)}
              />
            </div>
            <ChoiceChips
              legend="On dit"
              name="client-word-gender"
              value={feminine ? "une" : "un"}
              options={[
                { value: "un", label: `un ${one.trim() || "élève"}` },
                { value: "une", label: `une ${one.trim() || "élève"}` },
              ]}
              onChange={(value) => setFeminine(value === "une")}
            />
          </>
        ) : null}

        {error ? (
          <Notice tone="error">{describeError(error).message}</Notice>
        ) : null}
      </form>
    </Sheet>
  );
}
