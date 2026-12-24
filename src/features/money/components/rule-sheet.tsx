"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import type { PaymentRule } from "@/features/client-payments/contracts";
import { usePaymentSettings } from "@/features/client-payments/payment-settings-actions";
import type { ServiceRule } from "@/features/client-payments/settings";
import { useClientWords } from "@/features/experience/studio/wording";
import {
  amountOf,
  inTimeWords,
  lateWords,
} from "@/features/public-booking/client/payment-terms";
import { PaymentTerms } from "@/features/public-booking/components/payment-terms";
import {
  parsePriceCents,
  priceInput,
} from "@/features/services/client/service-form";

import { euros } from "../model";
import { Split } from "./split";

type Kind = "none" | "acompte" | "arrhes" | "total" | "card";

const usualShares = [20, 30, 50];
const usualDelays = [0, 1, 2, 7];
const withCurrent = (usual: number[], current: number) =>
  [...new Set([...usual, current])].sort((a, b) => a - b);

/** « Acompte · 18 € », in one glance. */
export function asks(rule: PaymentRule, priceCents: number, currency: string) {
  if (rule.mode === "none") return "Rien";
  const cents = amountOf({ ...rule, revision: "" }, priceCents);
  const name = { acompte: "Acompte", arrhes: "Arrhes", total: "Tout le prix" };
  return `${rule.mode === "card_hold" ? "Carte" : name[rule.label]} · ${cents === null ? "montant à revoir" : euros(cents, currency)}`;
}

/** What one service asks to be booked, with the very words her clients read. */
export function RuleSheet({
  service,
  services,
  rule,
  currency,
  cancelLeadMinutes,
  businessName,
  onClose,
  onSaved,
}: {
  service: ServiceRule;
  /** All of hers: the same rule can go to every one at once. */
  services: ServiceRule[];
  rule: PaymentRule;
  currency: string;
  /** « À temps » : the cancellation delay, the same for every service. */
  cancelLeadMinutes: number;
  businessName: string;
  onClose: () => void;
  /** Saved for these ones; `skipped`: too cheap to carry it, unchanged. */
  onSaved: (
    rule: PaymentRule,
    on: ServiceRule[],
    skipped: ServiceRule[],
  ) => void;
}) {
  const actions = usePaymentSettings();
  const { feminine: she, yourClient } = useClientWords();
  const [kind, setKind] = useState<Kind>(
    rule.mode === "none"
      ? "none"
      : rule.mode === "card_hold"
        ? "card"
        : rule.label,
  );
  const set = rule.mode === "none" ? null : rule;
  const [share, setShare] = useState(
    set?.unit === "percent" && set.label !== "total" ? set.value : 30,
  );
  const [fixed, setFixed] = useState(set?.unit === "cents");
  const [amount, setAmount] = useState(
    set?.unit === "cents" ? priceInput(set.value) : "",
  );
  const [delay, setDelay] = useState(
    rule.mode === "card_hold" ? rule.delayDays : 1,
  );
  const [automatic, setAutomatic] = useState(
    rule.mode === "card_hold" && rule.automatic,
  );
  const [rest, setRest] = useState(
    rule.mode === "deposit" && rule.label !== "total" && !!rule.balanceOnline,
  );
  /** Never guessed: the whole price is a lot to keep. */
  const [keepLate, setKeepLate] = useState(
    rule.mode === "deposit" && rule.label === "total" ? rule.keepLate : null,
  );
  const [keepOnTime, setKeepOnTime] = useState(
    rule.mode === "deposit" && rule.label !== "total"
      ? (rule.keepOnTime ?? 100)
      : 100,
  );
  const lateBar = useRef<HTMLInputElement>(null);
  const [all, setAll] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | null>(null);

  const whole = kind === "total";
  const value = fixed ? (parsePriceCents(amount) ?? 0) : share;
  const how = {
    unit: fixed ? ("cents" as const) : ("percent" as const),
    value,
  };
  const next: PaymentRule =
    kind === "none"
      ? { mode: "none" }
      : kind === "card"
        ? {
            mode: "card_hold",
            label: "fee",
            delayDays: delay,
            automatic,
            ...how,
          }
        : kind === "total"
          ? {
              mode: "deposit",
              label: kind,
              unit: "percent",
              value: 100,
              keepLate: keepLate ?? 0,
            }
          : {
              mode: "deposit",
              label: kind,
              balanceOnline: rest,
              keepOnTime,
              ...how,
            };
  const policy =
    next.mode === "none" ? null : { ...next, cancelLeadMinutes, revision: "" };
  const unsaid = whole && keepLate === null;
  const cents = policy && amountOf(policy, service.priceCents);
  const carries = (item: ServiceRule) =>
    !policy || amountOf(policy, item.priceCents) !== null;
  const wrong =
    policy && !(all ? services.some(carries) : cents !== null)
      ? `Le montant doit être entre 0,50 € et le prix de la prestation (${formatPrice(service.priceCents, currency)}).`
      : undefined;

  async function save() {
    setTried(true);
    if (busy || wrong) return;
    if (unsaid) return lateBar.current?.focus();
    setBusy(true);
    setError(null);
    if (all) {
      const result = await callAction(() =>
        actions.savePaymentRuleForAllAction({ rule: next }),
      );
      setBusy(false);
      if (!result.ok) return setError(result.error);
      const left = new Set(result.data.skipped);
      return onSaved(
        next,
        services.filter((item) => !left.has(item.id)),
        services.filter((item) => left.has(item.id)),
      );
    }
    const result = await callAction(() =>
      actions.savePaymentRuleAction({ serviceId: service.id, rule: next }),
    );
    setBusy(false);
    if (result.ok) onSaved(result.data, [service], []);
    else setError(result.error);
  }

  const copy = error
    ? error.code === "booking_unavailable"
      ? {
          title: "Ton compte Stripe n’est pas prêt",
          message: "Vérifie son état, puis reviens ici. Rien n’a changé.",
        }
      : describeError(error)
    : null;
  const kinds: { value: Kind; title: string; text: string }[] = [
    {
      value: "none",
      title: "Rien",
      text: `${she ? "Elle" : "La personne"} réserve sans payer ni donner de carte.`,
    },
    {
      value: "acompte",
      title: "Un acompte",
      text: "Une partie du prix, payée tout de suite. Le rendez-vous engage les deux côtés.",
    },
    {
      value: "arrhes",
      title: "Des arrhes",
      text: "Payées tout de suite aussi. Si c’est toi qui annules, la loi te fait devoir le double : Higani rend la somme payée, tu règles l’autre moitié.",
    },
    {
      value: "total",
      title: "Tout le prix",
      text: `${she ? "Elle" : "La personne"} règle toute la prestation en réservant.`,
    },
    {
      value: "card",
      title: "Une carte enregistrée",
      text: "Rien n’est prélevé en réservant. Des frais sont possibles en cas d’absence ou d’annulation tardive.",
    },
  ];

  return (
    <Sheet
      open
      onClose={onClose}
      title={service.name}
      footer={
        <Button
          fullWidth
          state={busy ? "loading" : "idle"}
          loadingLabel="J’enregistre"
          onClick={() => void save()}
        >
          {all
            ? `Appliquer à ${services.filter(carries).length} prestation${services.filter(carries).length > 1 ? "s" : ""}`
            : "Enregistrer"}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-3 text-[15px] font-medium text-ink">
            Pour réserver, tu demandes
          </legend>
          {kinds.map((item) => (
            <label
              key={item.value}
              className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors has-checked:border-ink has-checked:bg-paper-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="payment-kind"
                checked={kind === item.value}
                onChange={() => setKind(item.value)}
                className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--ink)] outline-none"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-[16px] font-semibold text-ink">
                  {item.title}
                </span>
                <span className="text-[14px] leading-snug text-ink-soft">
                  {item.text}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {policy ? (
          <>
            {whole ? null : (
              <ChoiceChips
                legend={kind === "card" ? "Frais prévus" : "Combien"}
                name="payment-share"
                value={fixed ? 0 : share}
                options={[
                  ...withCurrent(usualShares, share).map((part) => ({
                    value: part,
                    label: `${part} %`,
                  })),
                  { value: 0, label: "Un montant" },
                ]}
                onChange={(part) => {
                  setFixed(part === 0);
                  if (part) setShare(part);
                }}
              />
            )}
            {fixed && !whole ? (
              <TextField
                label="Montant"
                inputMode="decimal"
                autoComplete="off"
                placeholder="20"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                error={tried ? wrong : undefined}
                trailing={<span className="pr-3 text-ink-muted">€</span>}
              />
            ) : wrong ? (
              <p className="text-[14px] text-danger-strong">{wrong}</p>
            ) : null}
            {kind === "acompte" || kind === "arrhes" ? (
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[15px] text-ink">
                <span>
                  Le reste peut se payer en ligne
                  <span className="block text-[13.5px] text-ink-muted">
                    {rest
                      ? `${she ? "Elle" : "La personne"} le règle depuis son espace dès que le rendez-vous a commencé, ou avec toi sur place.`
                      : "Il se règle avec toi, sur place."}
                  </span>
                </span>
                <Switch
                  checked={rest}
                  onChange={(event) => setRest(event.target.checked)}
                />
              </label>
            ) : null}
            {kind === "card" ? null : (
              <div className="flex flex-col gap-1">
                <Split
                  key={String(whole)}
                  inputRef={whole ? lateBar : undefined}
                  legend={
                    whole
                      ? "Annulation trop tard, ou absence"
                      : `${she ? "Elle" : "La personne"} annule à temps`
                  }
                  hint={
                    whole
                      ? `À temps, c’est ${inTimeWords(cancelLeadMinutes)} : tout est rendu. Après, tu choisis ce que tu gardes.`
                      : `À temps, c’est ${inTimeWords(cancelLeadMinutes)}. Trop tard ou en cas d’absence, tu gardes tout.`
                  }
                  percent={whole ? keepLate : keepOnTime}
                  cents={all ? null : cents}
                  currency={currency}
                  error={
                    tried && unsaid
                      ? "Glisse la barre pour dire ce que tu gardes."
                      : undefined
                  }
                  onChange={whole ? setKeepLate : setKeepOnTime}
                />
                <p className="mt-1 text-[13.5px] leading-snug text-ink-muted">
                  Si c’est toi qui annules, tout est rendu.{" "}
                  <Link
                    href="/app/settings/hours"
                    className="underline underline-offset-4"
                  >
                    Changer le délai
                  </Link>
                </p>
              </div>
            )}
            {kind === "card" ? (
              <>
                <ChoiceChips
                  legend="Dans quels cas ?"
                  name="payment-delay"
                  value={delay}
                  options={withCurrent(usualDelays, delay).map((days) => ({
                    value: days,
                    label: days
                      ? `Absence ou annulation ${lateWords(days)}`
                      : "Absence seulement",
                  }))}
                  onChange={setDelay}
                />
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[15px] text-ink">
                  <span>
                    Prélever sans me demander
                    <span className="block text-[13.5px] text-ink-muted">
                      {automatic
                        ? delay
                          ? "Les frais partent tout seuls. Si on te prévient par téléphone ou par message, c’est toujours toi qui décides."
                          : "Les frais partent dès que l’absence est notée."
                        : "C’est toi qui décides, à chaque fois, dans « Ton argent »."}
                    </span>
                  </span>
                  <Switch
                    checked={automatic}
                    onChange={(event) => setAutomatic(event.target.checked)}
                  />
                </label>
              </>
            ) : null}
          </>
        ) : null}
        {services.length > 1 ? (
          <ChoiceChips
            legend="Pour quelles prestations ?"
            name="payment-scope"
            value={all ? "all" : "one"}
            options={[
              { value: "one", label: "Celle-ci seulement" },
              { value: "all", label: `Mes ${services.length} prestations` },
            ]}
            onChange={(scope) => setAll(scope === "all")}
          />
        ) : null}
        {all && !wrong ? (
          <ul
            aria-label="Ce que chaque prestation demandera"
            className="flex animate-rise flex-col divide-y divide-line border-y border-line"
          >
            {services.map((item) => {
              const now =
                item.rule && asks(item.rule, item.priceCents, currency);
              const fits = carries(item);
              return (
                <li
                  key={item.id}
                  className="flex items-baseline justify-between gap-4 py-3 text-[15px]"
                >
                  <span className="min-w-0 font-medium wrap-anywhere text-ink">
                    {item.name}
                    <span className="block text-[13.5px] font-normal text-ink-muted">
                      {!fits
                        ? `Ne change pas : ${euros(item.priceCents, currency)}, trop peu pour cette règle`
                        : `Aujourd’hui : ${now ?? "illisible"}`}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap tabular-nums ${fits ? "font-semibold text-ink" : "text-ink-muted"}`}
                  >
                    {fits ? asks(next, item.priceCents, currency) : now}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        {policy && cents && !all && !unsaid ? (
          <div className="flex flex-col gap-3">
            <p className="text-[15px] font-medium text-ink">
              Ce que {yourClient} lit avant de réserver
            </p>
            {/* The real words of the booking, only shown. */}
            <div inert>
              <PaymentTerms
                policy={policy}
                amountCents={cents}
                quote={{ priceCents: service.priceCents, currency }}
                businessName={businessName}
                accepted={false}
                onAccept={() => {}}
                missing={false}
                disabled
              />
            </div>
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
