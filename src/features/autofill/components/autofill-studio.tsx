"use client";

import { useMemo, useState, useTransition } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { setWaitlistEnabledAction } from "@/features/booking-policy/actions";
import { useClientWords } from "@/features/experience/studio/wording";
import {
  estimateCampaignAction,
  scheduleCampaignAction,
} from "@/features/growth-server/actions";

import {
  RETENTION_PRESETS,
  estimateAutofillMonthlyRoi,
  type RetentionPreset,
} from "../presets";
import { autofillErrorMessage, createIdempotencyKey } from "../request-id";

type EstimateResult = {
  estimateId?: string;
  eligibleCount?: number;
  estimatedUnits?: number;
  simulated?: boolean;
};

type ActiveEstimate = {
  estimateId: string;
  eligibleCount: number;
  estimatedUnits: number;
  requestId: string;
};

export function AutofillStudio({
  businessName,
  initialWaitlistEnabled,
}: {
  businessName: string;
  initialWaitlistEnabled: boolean;
}) {
  const { client, clients, Clients } = useClientWords();

  const [waitlistEnabled, setWaitlistEnabled] = useState(
    initialWaitlistEnabled,
  );
  const [waitlistFeedback, setWaitlistFeedback] = useState<string | null>(null);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [waitlistPending, startWaitlistTransition] = useTransition();

  const [slotsPerMonth, setSlotsPerMonth] = useState(3);
  const [avgTicket, setAvgTicket] = useState(65);
  const roi = useMemo(
    () =>
      estimateAutofillMonthlyRoi({
        recoveredSlotsPerMonth: slotsPerMonth,
        averageTicketEuros: avgTicket,
        planPriceEuros: 29,
      }),
    [slotsPerMonth, avgTicket],
  );

  const [selectedPreset, setSelectedPreset] = useState<RetentionPreset>(
    RETENTION_PRESETS[0]!,
  );
  const [inactiveDays, setInactiveDays] = useState(
    RETENTION_PRESETS[0]!.inactiveDays,
  );
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [message, setMessage] = useState(RETENTION_PRESETS[0]!.message);
  const [activeEstimate, setActiveEstimate] = useState<ActiveEstimate | null>(
    null,
  );
  const [campaignFeedback, setCampaignFeedback] = useState<string | null>(null);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [estimateState, setEstimateState] = useState<ButtonState>("idle");
  const [scheduleState, setScheduleState] = useState<ButtonState>("idle");

  function handleToggleWaitlist(next: boolean) {
    setWaitlistError(null);
    setWaitlistFeedback(null);
    startWaitlistTransition(async () => {
      const res = await setWaitlistEnabledAction({ enabled: next });
      if (!res.ok) {
        setWaitlistError(autofillErrorMessage(res.error.code));
        return;
      }
      setWaitlistEnabled(next);
      setWaitlistFeedback(
        next
          ? `Liste d’attente activée : tes ${clients} peuvent s’inscrire dès que ton agenda est complet.`
          : "Liste d’attente mise en pause.",
      );
    });
  }

  function applyPreset(preset: RetentionPreset) {
    setSelectedPreset(preset);
    setInactiveDays(preset.inactiveDays);
    setMessage(preset.message);
    setActiveEstimate(null);
    setCampaignFeedback(null);
    setCampaignError(null);
    setEstimateState("idle");
    setScheduleState("idle");
  }

  async function handleEstimate() {
    setCampaignError(null);
    setCampaignFeedback(null);
    setEstimateState("loading");
    try {
      const res = await estimateCampaignAction({
        criteria: { kind: "reactivation", inactiveDays },
        channel,
        message,
      });
      if (!res.ok) {
        setCampaignError(autofillErrorMessage(res.error.code));
        setEstimateState("idle");
        return;
      }
      const data = res.data as EstimateResult;
      if (!data.estimateId) {
        setCampaignError(autofillErrorMessage());
        setEstimateState("idle");
        return;
      }
      // Generate ONE stable requestId bound to this estimate so retries stay idempotent.
      setActiveEstimate({
        estimateId: data.estimateId,
        eligibleCount: data.eligibleCount ?? 0,
        estimatedUnits: data.estimatedUnits ?? 0,
        requestId: createIdempotencyKey(),
      });
      setEstimateState("success");
      window.setTimeout(() => setEstimateState("idle"), 900);
    } catch {
      setCampaignError(autofillErrorMessage());
      setEstimateState("idle");
    }
  }

  async function handleSchedule() {
    if (!activeEstimate) return;
    setCampaignError(null);
    setCampaignFeedback(null);
    setScheduleState("loading");
    try {
      const res = await scheduleCampaignAction({
        estimateId: activeEstimate.estimateId,
        maxUnits: Math.max(1, activeEstimate.estimatedUnits),
        requestId: activeEstimate.requestId,
      });
      if (!res.ok) {
        setCampaignError(autofillErrorMessage(res.error.code));
        setScheduleState("idle");
        return;
      }
      setScheduleState("success");
      setCampaignFeedback(
        "Relance douce planifiée (envois en mode simulation sans frais tant que le canal marketing réel n’est pas activé).",
      );
      setActiveEstimate(null);
      window.setTimeout(() => setScheduleState("idle"), 1200);
    } catch {
      setCampaignError(autofillErrorMessage());
      setScheduleState("idle");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Remplissage automatique · {businessName}
        </p>
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">
          Comble les annulations & fais revenir tes {clients}
        </h1>
        <p className="max-w-2xl text-[14.5px] text-ink-soft">
          Chaque créneau annulé est automatiquement proposé au premier {client}{" "}
          inscrit en liste d’attente, et tes relances douces rappellent tes{" "}
          {clients} réguliers au bon rythme.
        </p>
      </header>

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-ink">
                1. Liste d’attente automatique sur annulation
              </h2>
              <p className="mt-0.5 text-[13.5px] text-ink-soft">
                Ordre d’arrivée équitable · Lien prioritaire 20 min · Zéro
                risque de double réservation.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-3 text-[14px] font-semibold text-ink">
              <span>
                {waitlistEnabled ? "Activée" : "Activer la liste d’attente"}
              </span>
              <Switch
                aria-label="Activer la liste d’attente"
                checked={waitlistEnabled}
                disabled={waitlistPending}
                onChange={(e) => handleToggleWaitlist(e.target.checked)}
              />
            </label>
          </div>

          <ul className="grid gap-2.5 text-[13px] text-ink-soft sm:grid-cols-3">
            <li className="rounded-xl bg-paper p-3">
              <strong className="block text-ink">1. Inscription simple</strong>
              Quand ton planning est plein, chaque {client} choisit ses créneaux
              souhaités depuis ta page.
            </li>
            <li className="rounded-xl bg-paper p-3">
              <strong className="block text-ink">2. Alerte automatique</strong>
              Dès qu’un rendez-vous s’annule ou se décale, le premier {
                client
              }{" "}
              compatible reçoit un lien en 1 clic.
            </li>
            <li className="rounded-xl bg-paper p-3">
              <strong className="block text-ink">3. Créneau rempli</strong>
              Sans réservation sous 20 min, le créneau passe automatiquement au
              suivant.
            </li>
          </ul>

          {waitlistError ? <Notice tone="error">{waitlistError}</Notice> : null}
          {waitlistFeedback ? (
            <Notice tone="success">{waitlistFeedback}</Notice>
          ) : null}
        </div>

        <aside className="liquid-card flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-5">
          <p className="text-[12px] font-semibold tracking-[0.12em] text-accent uppercase">
            Revenus récupérés / mois
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
              Trous remplis / mois
              <input
                type="number"
                min={1}
                max={30}
                value={slotsPerMonth}
                onChange={(e) =>
                  setSlotsPerMonth(Math.max(1, Number(e.target.value) || 1))
                }
                className="h-10 rounded-xl border border-line bg-paper px-2.5 text-[14px] font-semibold text-ink tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
              Panier moyen (€)
              <input
                type="number"
                min={10}
                max={500}
                value={avgTicket}
                onChange={(e) =>
                  setAvgTicket(Math.max(10, Number(e.target.value) || 10))
                }
                className="h-10 rounded-xl border border-line bg-paper px-2.5 text-[14px] font-semibold text-ink tabular-nums"
              />
            </label>
          </div>
          <div className="rounded-xl bg-sand p-3.5">
            <p className="text-[24px] font-bold text-ink tabular-nums">
              +{roi.monthlyRevenueEuros} € / mois
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-soft">
              Soit <strong>{roi.paybackMultiplier}×</strong> ton abonnement
              Higani (29 €) rentabilisé automatiquement.
            </p>
          </div>
        </aside>
      </section>

      <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">
            2. Relances douces & {clients} qui n’ont pas repris rendez-vous
          </h2>
          <p className="mt-0.5 text-[13.5px] text-ink-soft">
            Exclut automatiquement les {clients} ayant déjà un rendez-vous à
            venir, les visites annulées, les personnes sans accord commercial et
            celles contactées depuis moins de 14 jours.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {RETENTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`rounded-xl px-3.5 py-2 text-left text-[13px] font-medium transition-colors ${
                selectedPreset.id === preset.id
                  ? "bg-accent-soft text-accent-strong"
                  : "border border-line bg-paper text-ink hover:bg-sand"
              }`}
            >
              <span className="block text-[11px] font-semibold uppercase opacity-80">
                {preset.craft}
              </span>
              {preset.label.replace("Clients", Clients)}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-[15px] font-medium text-ink">
            Sans rendez-vous depuis au moins (jours)
            <input
              type="number"
              min={7}
              max={365}
              value={inactiveDays}
              onChange={(e) => {
                setInactiveDays(Math.max(7, Number(e.target.value) || 21));
                setActiveEstimate(null);
              }}
              className="h-14 rounded-2xl border border-line bg-paper-raised px-4 text-[16px] text-ink tabular-nums"
            />
          </label>
          <SelectField
            label="Canal d’envoi"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as "email" | "sms");
              setActiveEstimate(null);
            }}
          >
            <option value="email">E-mail (avec lien de désinscription)</option>
            <option value="sms">SMS court</option>
          </SelectField>
          <label className="flex flex-col gap-2 text-[15px] font-medium text-ink sm:col-span-2">
            Message de relance
            <textarea
              rows={3}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setActiveEstimate(null);
              }}
              className="rounded-2xl border border-line bg-paper p-3.5 text-[15px] text-ink"
            />
          </label>
        </div>

        {campaignError ? <Notice tone="error">{campaignError}</Notice> : null}
        {campaignFeedback ? (
          <Notice tone="success">{campaignFeedback}</Notice>
        ) : null}

        {activeEstimate ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-4">
            <div className="text-[13.5px]">
              <p className="font-semibold text-ink">
                {activeEstimate.eligibleCount}{" "}
                {activeEstimate.eligibleCount > 1 ? clients : client} éligible
                {activeEstimate.eligibleCount > 1 ? "s" : ""} ·{" "}
                {activeEstimate.estimatedUnits} envoi(s) estimé(s)
              </p>
              <p className="text-[12.5px] text-ink-soft">
                Estimation valable 15 minutes · Envois en mode simulation sans
                frais tant que le canal marketing réel n’est pas activé.
              </p>
            </div>
            <Button
              size="md"
              state={scheduleState}
              loadingLabel="Planification…"
              successLabel="Planifiée"
              disabled={activeEstimate.eligibleCount === 0}
              onClick={() => void handleSchedule()}
            >
              Planifier la relance
            </Button>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button
            size="md"
            state={estimateState}
            loadingLabel="Calcul en cours…"
            successLabel="Calculé"
            onClick={() => void handleEstimate()}
          >
            Voir combien de {clients} sont éligibles
          </Button>
        </div>
      </section>
    </div>
  );
}
