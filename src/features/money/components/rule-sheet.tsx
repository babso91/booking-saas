"use client";

import { useState } from "react";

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
  lateWords,
} from "@/features/public-booking/client/payment-terms";
import { PaymentTerms } from "@/features/public-booking/components/payment-terms";
import {
  parsePriceCents,
  priceInput,
} from "@/features/services/client/service-form";

type Kind = "none" | "acompte" | "arrhes" | "total" | "card";

const usualShares = [20, 30, 50];
const usualDelays = [0, 1, 2, 7];
const withCurrent = (usual: number[], current: number) =>
  [...new Set([...usual, current])].sort((a, b) => a - b);

/** What one service asks to be booked, with the very words her clients read. */
export function RuleSheet({
  service,
  rule,
  currency,
  businessName,
  onClose,
  onSaved,
}: {
  service: ServiceRule;
  rule: PaymentRule;
  currency: string;
  businessName: string;
  onClose: () => void;
  onSaved: (rule: PaymentRule) => void;
}) {
  const actions = usePaymentSettings();
  const { client } = useClientWords();
  const she = client === "cliente";
  const [kind, setKind] = useState<Kind>(
    rule.mode === "none"
      ? "none"
      : rule.mode === "card_hold"
        ? "card"
        : rule.label,
  );
  const set = rule.mode === "none" ? null : rule;
  const [share, setShare] = useState(set?.unit === "percent" ? set.value : 30);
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
          ? { mode: "deposit", label: kind, unit: "percent", value: 100 }
          : { mode: "deposit", label: kind, balanceOnline: rest, ...how };
  const policy = next.mode === "none" ? null : { ...next, revision: "" };
  const cents = policy && amountOf(policy, service.priceCents);
  const wrong =
    policy && cents === null
      ? `Le montant doit être entre 0,50 € et le prix de la prestation (${formatPrice(service.priceCents, currency)}).`
      : undefined;

  async function save() {
    setTried(true);
    if (busy || wrong) return;
    setBusy(true);
    setError(null);
    const result = await callAction(() =>
      actions.savePaymentRuleAction({ serviceId: service.id, rule: next }),
    );
    setBusy(false);
    if (result.ok) onSaved(result.data);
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
      text: `Payées tout de suite aussi. ${she ? "Elle" : "Ton client"} peut annuler en te les laissant ; si c’est toi qui annules, tu lui dois le double.`,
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
          Enregistrer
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
                    Depuis son espace, dès que le rendez-vous a commencé.
                  </span>
                </span>
                <Switch
                  checked={rest}
                  onChange={(event) => setRest(event.target.checked)}
                />
              </label>
            ) : null}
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
                        ? "Les frais partent dès que le cas se présente."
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
            {cents ? (
              <div className="flex flex-col gap-3">
                <p className="text-[15px] font-medium text-ink">
                  Ce que ta {she ? "cliente" : "clientèle"} lit avant de
                  réserver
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
          </>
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
