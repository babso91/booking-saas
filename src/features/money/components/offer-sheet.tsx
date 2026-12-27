"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { minutesOf } from "@/features/agenda/client/dates";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { useClientWords } from "@/features/experience/studio/wording";
import type { OfferDto, OffersBook } from "@/features/offers-server/data";
import type { OfferInput } from "@/features/offers-server/schemas";
import { parsePriceCents } from "@/features/services/client/service-form";

import { euros } from "../model";
import { reducedPrice, servicesOf, weekdays } from "../offers";
import { useOffersActions } from "../offers-actions";
import styles from "./money.module.css";

export type Draft = {
  kind: "offer" | "code";
  label: string;
  unit: "percent" | "cents";
  value: string;
  days: number[];
  from: string;
  to: string;
  code: string;
};
const blank: Draft = {
  kind: "offer",
  label: "",
  unit: "percent",
  value: "20",
  days: [],
  from: "",
  to: "",
  code: "",
};
/** Three ways to begin, for whatever trade: she changes what she wants. */
export const starts: Partial<Draft>[] = [
  { label: "Heures creuses", days: [2, 4], from: "09:00", to: "12:00" },
  {
    label: "Bienvenue",
    kind: "code",
    code: "BIENVENUE",
    unit: "cents",
    value: "10",
  },
  { label: "Cette semaine", value: "15" },
];

const minutes = (time: string) =>
  time ? minutesOf(`0000-00-00T${time}`) : null;

/** A new offer or code. Its rule never changes afterwards: she stops it and
    makes another, so what was promised to someone stays what it was. */
export function OfferSheet({
  book,
  start,
  onClose,
  onCreated,
}: {
  book: OffersBook;
  start: Partial<Draft>;
  onClose: () => void;
  onCreated: (offer: OfferDto) => void;
}) {
  const actions = useOffersActions();
  const { clients } = useClientWords();
  const services = book.services.filter(({ active }) => active);
  const [draft, setDraft] = useState<Draft>({ ...blank, ...start });
  const set = (change: Partial<Draft>) =>
    setDraft((before) => ({ ...before, ...change }));
  const [picked, setPicked] = useState<string[] | null>(null);
  const [anyTime, setAnyTime] = useState(!draft.days.length);
  const [lastDay, setLastDay] = useState("");
  const [quota, setQuota] = useState("");
  const [tried, setTried] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const when = useRef<HTMLDivElement>(null);
  useHeightTween(when, anyTime);

  const code = draft.kind === "code";
  const percent = draft.unit === "percent";
  const amount = percent
    ? /^\d{1,3}$/.test(draft.value.trim())
      ? Number(draft.value)
      : null
    : parsePriceCents(draft.value);
  const [from, to] = anyTime
    ? [null, null]
    : [draft.from, draft.to].map(minutes);
  const wrong = {
    code:
      code && !/^[A-Z0-9_-]{3,32}$/.test(draft.code)
        ? "Entre 3 et 32 caractères : lettres sans accent, chiffres, tiret."
        : undefined,
    value:
      !amount || amount > (percent ? 100 : 1_000_000)
        ? percent
          ? "Entre 1 et 100 %."
          : "Écris un montant, par exemple 10."
        : undefined,
    label: draft.label.trim()
      ? undefined
      : `Donne-lui un nom : tes ${clients} le lisent.`,
    services:
      picked && !picked.length ? "Choisis au moins une prestation." : undefined,
    when:
      anyTime || draft.days.length
        ? from != null && to != null && from >= to
          ? "L’heure de fin vient après l’heure de début."
          : undefined
        : "Choisis au moins un jour.",
    lastDay:
      lastDay && lastDay < book.today
        ? "Cette date est déjà passée."
        : undefined,
    quota:
      quota && !/^[1-9]\d{0,6}$/.test(quota)
        ? "Un nombre entier, ou rien."
        : undefined,
  };
  const reduction = {
    percentOff: percent ? amount : null,
    amountOffCents: percent ? null : amount,
  };
  const concerned = wrong.value
    ? []
    : servicesOf({ serviceIds: picked }, services);

  async function save() {
    if (busy) return;
    if (Object.values(wrong).some(Boolean)) {
      setTried((times) => times + 1);
      // The first thing to put right, once its message is there.
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>(
            "[aria-invalid=true], [data-wrong] input",
          )
          ?.focus(),
      );
      return;
    }
    setBusy(true);
    setError(null);
    const result = await callAction(() =>
      actions.createOfferAction({
        kind: draft.kind,
        ...(code ? { code: draft.code } : {}),
        label: draft.label.trim(),
        ...(percent ? { percentOff: amount! } : { amountOffCents: amount! }),
        serviceIds: picked,
        weekdays: anyTime || draft.days.length === 7 ? null : draft.days,
        localStartMinute: from ?? null,
        localEndMinute: to ?? null,
        quotaLimit: quota ? Number(quota) : null,
        ...(lastDay ? { lastDay } : {}),
      } satisfies OfferInput),
    );
    setBusy(false);
    if (result.ok) onCreated(result.data);
    else setError(result.error);
  }

  const copy = error ? describeError(error) : null;
  const shown = (message?: string) => (tried ? message : undefined);
  const toggle = <T,>(items: T[], item: T) =>
    items.includes(item)
      ? items.filter((one) => one !== item)
      : [...items, item];

  return (
    <Sheet
      open
      onClose={onClose}
      title="Nouvelle offre"
      footer={
        <Button
          fullWidth
          state={busy ? "loading" : "idle"}
          loadingLabel="J’enregistre"
          onClick={() => void save()}
        >
          {code ? "Activer ce code" : "Lancer l’offre"}
        </Button>
      }
    >
      <div ref={form} className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-3 text-[15px] font-medium text-ink">
            Le prix baisse
          </legend>
          {(
            [
              [
                "offer",
                "Tout seul",
                `Pour toutes les réservations concernées. Tes ${clients} voient le prix barré avant de confirmer.`,
              ],
              [
                "code",
                "Avec un code",
                "Pour qui tape le code, ou ouvre le lien que tu partages.",
              ],
            ] as const
          ).map(([kind, title, text]) => (
            <label
              key={kind}
              className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors has-checked:border-ink has-checked:bg-paper-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="offer-kind"
                checked={draft.kind === kind}
                onChange={() => set({ kind })}
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--ink)] outline-none"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-[16px] font-semibold text-ink">
                  {title}
                </span>
                <span className="text-[14px] leading-snug text-ink-soft">
                  {text}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {code ? (
          <TextField
            label="Le code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={32}
            placeholder="BIENVENUE"
            value={draft.code}
            onChange={(event) =>
              set({ code: event.target.value.toUpperCase().replace(/\s/g, "") })
            }
            error={shown(wrong.code)}
            shakeKey={tried}
          />
        ) : null}

        <div className="flex flex-col gap-3">
          <ChoiceChips
            legend="De combien ?"
            name="offer-unit"
            value={draft.unit}
            options={[
              { value: "percent", label: "En pourcentage" },
              { value: "cents", label: "En euros" },
            ]}
            onChange={(unit) =>
              set({ unit, value: unit === "percent" ? "20" : "10" })
            }
          />
          <TextField
            label={percent ? "Pourcentage" : "Montant"}
            inputMode={percent ? "numeric" : "decimal"}
            autoComplete="off"
            value={draft.value}
            onChange={(event) => set({ value: event.target.value })}
            error={shown(wrong.value)}
            shakeKey={tried}
            trailing={
              <span className="pr-3 text-ink-muted">{percent ? "%" : "€"}</span>
            }
          />
        </div>

        <TextField
          label="Son nom"
          maxLength={80}
          autoComplete="off"
          placeholder="Rentrée, heures creuses, bienvenue…"
          hint={`Tes ${clients} le lisent à côté de la remise.`}
          value={draft.label}
          onChange={(event) => set({ label: event.target.value })}
          error={shown(wrong.label)}
          shakeKey={tried}
        />

        {services.length > 1 ? (
          <div className="flex flex-col gap-3">
            <ChoiceChips
              legend="Sur quoi ?"
              name="offer-scope"
              value={picked ? "some" : "all"}
              options={[
                { value: "all", label: "Toutes mes prestations" },
                { value: "some", label: "Certaines" },
              ]}
              onChange={(scope) => setPicked(scope === "all" ? null : [])}
            />
            {picked ? (
              <Toggles
                legend="Lesquelles"
                items={services.map(({ id, name }) => [id, name] as const)}
                on={picked}
                onToggle={(id) => setPicked(toggle(picked, id))}
                error={shown(wrong.services)}
              />
            ) : null}
          </div>
        ) : null}

        <div ref={when} className="flex flex-col gap-3">
          <ChoiceChips
            legend="Pour quels rendez-vous ?"
            name="offer-when"
            value={anyTime ? "any" : "some"}
            options={[
              { value: "any", label: "Tous" },
              { value: "some", label: "Certains jours" },
            ]}
            onChange={(choice) => setAnyTime(choice === "any")}
          />
          {anyTime ? null : (
            <>
              <Toggles
                legend="Les jours"
                items={weekdays.map((day, index) => [index + 1, day] as const)}
                on={draft.days}
                onToggle={(day) =>
                  set({ days: toggle(draft.days, day).sort((a, b) => a - b) })
                }
                error={shown(wrong.when)}
              />
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="À partir de"
                  optional
                  type="time"
                  value={draft.from}
                  onChange={(event) => set({ from: event.target.value })}
                />
                <TextField
                  label="Avant"
                  optional
                  type="time"
                  value={draft.to}
                  onChange={(event) => set({ to: event.target.value })}
                />
              </div>
            </>
          )}
        </div>

        <TextField
          label="Dernier jour pour réserver"
          optional
          type="date"
          min={book.today}
          value={lastDay}
          onChange={(event) => setLastDay(event.target.value)}
          hint={
            code || lastDay
              ? undefined
              : "Sans date, pense à l’arrêter : un prix toujours barré n’étonne plus personne."
          }
          error={shown(wrong.lastDay)}
        />
        <TextField
          label="Nombre d’utilisations"
          optional
          inputMode="numeric"
          autoComplete="off"
          placeholder="Sans limite"
          value={quota}
          onChange={(event) => setQuota(event.target.value.trim())}
          error={shown(wrong.quota)}
        />

        {concerned.length ? (
          <div className="flex flex-col gap-3">
            <p className="text-[15px] font-medium text-ink">Ce que ça donne</p>
            <ul className="flex flex-col divide-y divide-line border-y border-line">
              {concerned.slice(0, 4).map(({ id, name, priceCents }) => (
                <li
                  key={id}
                  className="flex items-baseline justify-between gap-4 py-3 text-[15px] text-ink"
                >
                  <span className="min-w-0 wrap-anywhere">{name}</span>
                  <Cut
                    full={priceCents}
                    left={reducedPrice(reduction, priceCents)}
                    currency={book.currency}
                  />
                </li>
              ))}
            </ul>
            {concerned.length > 4 ? (
              <p className="text-[13.5px] text-ink-muted">
                Et {concerned.length - 4} autre
                {concerned.length > 5 ? "s" : ""}.
              </p>
            ) : null}
          </div>
        ) : null}
        {copy ? (
          <Notice
            tone={error?.code === "network" ? "offline" : "error"}
            title={copy.title}
          >
            {copy.message}
          </Notice>
        ) : null}
      </div>
    </Sheet>
  );
}

/** The usual price struck out, then what is left to pay. */
export function Cut({
  full,
  left,
  currency,
}: {
  full: number;
  left: number;
  currency: string;
}) {
  return (
    <span className="shrink-0 whitespace-nowrap tabular-nums">
      <span className="sr-only">Prix habituel : </span>
      <s className="opacity-70">{euros(full, currency)}</s>{" "}
      <span className="sr-only">Avec l’offre : </span>
      <b className="font-semibold">{euros(left, currency)}</b>
    </span>
  );
}

function Toggles<T extends string | number>({
  legend,
  items,
  on,
  onToggle,
  error,
}: {
  legend: string;
  items: (readonly [T, string])[];
  on: T[];
  onToggle: (item: T) => void;
  error?: string;
}) {
  return (
    <fieldset className={styles.days} data-wrong={error ? "" : undefined}>
      <legend className="sr-only">{legend}</legend>
      {items.map(([value, label]) => (
        <label key={value}>
          <input
            type="checkbox"
            checked={on.includes(value)}
            onChange={() => onToggle(value)}
          />
          {label}
        </label>
      ))}
      {error ? <p role="alert">{error}</p> : null}
    </fieldset>
  );
}
