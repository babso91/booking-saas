"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";

import {
  computeRuleAmountCents,
  describePaymentRuleForClient,
  paymentRuleSchema,
  type PaymentRule,
  type ServicePaymentOption,
} from "../model";

type ModeChoice = "none" | "card_hold" | "acompte" | "arrhes";

export function ClientPaymentsSettings({
  services,
  connectEndpoint = "/api/client-payments/connect",
}: {
  services: ServicePaymentOption[];
  connectEndpoint?: string;
}) {
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectUrl, setConnectUrl] = useState<string | null>(null);

  const [selectedServiceId, setSelectedServiceId] = useState(
    services[0]?.id ?? "",
  );
  const [modeChoice, setModeChoice] = useState<ModeChoice>("card_hold");
  const [unit, setUnit] = useState<"percent" | "cents">("percent");
  const [valueInput, setValueInput] = useState("30");
  const [delayDays, setDelayDays] = useState("1");
  const [automaticCapture, setAutomaticCapture] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);

  const selectedService = services.find((s) => s.id === selectedServiceId) ??
    services[0] ?? {
      id: "sample",
      name: "Prestation exemple",
      priceCents: 6000,
      durationMinutes: 60,
      currency: "EUR",
    };

  function buildRule(): PaymentRule | null {
    if (modeChoice === "none") return { mode: "none" };

    const rawNum = Number.parseFloat(valueInput.replace(",", "."));
    if (Number.isNaN(rawNum)) return null;

    const amountObj =
      unit === "percent"
        ? { unit: "percent" as const, value: Math.round(rawNum) }
        : { unit: "cents" as const, value: Math.round(rawNum * 100) };

    const candidate =
      modeChoice === "card_hold"
        ? {
            mode: "card_hold" as const,
            label: "fee" as const,
            delayDays: Number.parseInt(delayDays, 10) || 0,
            automatic: automaticCapture,
            ...amountObj,
          }
        : {
            mode: "deposit" as const,
            label: modeChoice,
            ...amountObj,
          };

    const parsed = paymentRuleSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  }

  const liveRule = buildRule();
  const computedCents = liveRule
    ? computeRuleAmountCents(selectedService.priceCents, liveRule)
    : 0;
  const previewCopy = liveRule
    ? describePaymentRuleForClient(selectedService.priceCents, liveRule)
    : "Ajustez un montant valide (minimum 0,50 € ou 1 % à 100 %).";

  async function handleConnectStripe() {
    setConnectError(null);
    setConnecting(true);
    try {
      const res = await fetch(connectEndpoint, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { url?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data?.url) {
        setConnectError(
          res.status === 404
            ? "Le module Stripe Connect backend (PR #196) n’est pas encore activé sur cet environnement."
            : json.error?.message ||
                "Impossible de démarrer la connexion Stripe Connect.",
        );
        return;
      }
      setConnectUrl(json.data.url);
    } catch {
      setConnectError("Erreur réseau lors de la connexion Stripe Connect.");
    } finally {
      setConnecting(false);
    }
  }

  function handleValidateRule(event: React.FormEvent) {
    event.preventDefault();
    setRuleError(null);
    setSavedNotice(null);

    if (!liveRule) {
      setRuleError(
        "Montant invalide : indiquez un pourcentage entre 1 et 100 %, ou un montant d’au moins 0,50 €.",
      );
      return;
    }

    if (liveRule.mode !== "none" && computedCents < 50) {
      setRuleError(
        "Le montant calculé sur cette prestation est inférieur au minimum Stripe de 0,50 €.",
      );
      return;
    }

    setSavedNotice(
      `Règle vérifiée pour « ${selectedService.name} » — prête pour l’enregistrement serveur.`,
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Réglages · Protection anti-lapin
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Empreinte CB, acomptes & arrhes
        </h1>
        <p className="text-[15px] text-ink-soft">
          Sécurisez vos créneaux sans aucun abonnement fixe supplémentaire :
          Higani prend <strong>0 % de commission</strong> sur vos encaissements
          clients (les fonds arrivent directement sur votre compte Stripe).
        </p>
      </header>

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              1. Connecter votre compte Stripe
            </h2>
            <p className="text-[14px] text-ink-soft">
              Nécessaire pour prendre des empreintes bancaires (0 € débité si le
              client vient) ou des acomptes/arrhes en ligne.
            </p>
          </div>
          <Button
            size="md"
            state={connecting ? "loading" : "idle"}
            loadingLabel="Connexion…"
            onClick={() => void handleConnectStripe()}
          >
            Connecter mon compte Stripe
          </Button>
        </div>

        {connectError ? <Notice tone="info">{connectError}</Notice> : null}
        {connectUrl ? (
          <Notice tone="success" title="Lien Stripe Connect prêt">
            <a
              href={connectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              Ouvrir l’onboarding sécurisé Stripe →
            </a>
          </Notice>
        ) : null}
      </section>

      <form
        onSubmit={handleValidateRule}
        className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6"
      >
        <div>
          <h2 className="text-[18px] font-semibold text-ink">
            2. Configurer votre règle par prestation
          </h2>
          <p className="text-[14px] text-ink-soft">
            Choisissez l’empreinte CB (0 € prélevé si le client vient) ou
            l’acompte / les arrhes encaissés dès la réservation.
          </p>
        </div>

        {services.length > 0 ? (
          <SelectField
            label="Prestation"
            value={selectedServiceId}
            onChange={(e) => {
              setSelectedServiceId(e.target.value);
              setSavedNotice(null);
            }}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({(s.priceCents / 100).toFixed(0)} € ·{" "}
                {s.durationMinutes} min)
              </option>
            ))}
          </SelectField>
        ) : null}

        <SelectField
          label="Type de protection"
          value={modeChoice}
          onChange={(e) => {
            setModeChoice(e.target.value as ModeChoice);
            setSavedNotice(null);
          }}
        >
          <option value="none">Aucune protection (règlement sur place)</option>
          <option value="card_hold">
            Empreinte bancaire (0 € débité si présent, frais si no-show)
          </option>
          <option value="acompte">Acompte encaissé à la réservation</option>
          <option value="arrhes">
            Arrhes encaissées à la réservation (ex. tatouage, mariage)
          </option>
        </SelectField>

        {modeChoice !== "none" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              label="Mode de calcul"
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value as "percent" | "cents");
                setValueInput(e.target.value === "percent" ? "30" : "25");
                setSavedNotice(null);
              }}
            >
              <option value="percent">Pourcentage du tarif (%)</option>
              <option value="cents">Montant fixe (€)</option>
            </SelectField>

            <TextField
              label={unit === "percent" ? "Pourcentage (%)" : "Montant (€)"}
              type="text"
              inputMode="decimal"
              value={valueInput}
              onChange={(e) => {
                setValueInput(e.target.value);
                setSavedNotice(null);
              }}
            />

            {modeChoice === "card_hold" ? (
              <>
                <TextField
                  label="Délai d’annulation gratuite (jours)"
                  type="number"
                  min={0}
                  max={30}
                  value={delayDays}
                  onChange={(e) => {
                    setDelayDays(e.target.value);
                    setSavedNotice(null);
                  }}
                  hint="0 = frais uniquement en cas d’absence ; 1 = 24 h avant."
                />
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3">
                  <div>
                    <p className="text-[14px] font-medium text-ink">
                      Prélèvement automatique
                    </p>
                    <p className="text-[12.5px] text-ink-muted">
                      Sinon vous validez chaque débit manuellement.
                    </p>
                  </div>
                  <Switch
                    aria-label="Activer le prélèvement automatique"
                    checked={automaticCapture}
                    onChange={(e) => setAutomaticCapture(e.target.checked)}
                  />
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="mb-1 text-[12px] font-medium tracking-wide text-ink-muted uppercase">
            Mention exacte affichée au client avant confirmation
          </p>
          <p className="text-[14.5px] leading-snug text-ink">{previewCopy}</p>
        </div>

        {ruleError ? <Notice tone="error">{ruleError}</Notice> : null}
        {savedNotice ? <Notice tone="success">{savedNotice}</Notice> : null}

        <div className="flex justify-end">
          <Button type="submit" size="md">
            Valider cette règle
          </Button>
        </div>
      </form>
    </div>
  );
}
