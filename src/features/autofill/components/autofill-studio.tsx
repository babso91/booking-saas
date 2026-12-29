"use client";

import { useState, useTransition } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { setWaitlistEnabledAction } from "@/features/booking-policy/actions";
import { useClientWords } from "@/features/experience/studio/wording";
import {
  estimateCampaignAction,
  scheduleCampaignAction,
} from "@/features/growth-server/actions";
import room from "@/features/money/components/money.module.css";
import { cn } from "@/lib/cn";

import { RETENTION_DELAYS, RETENTION_MESSAGE } from "../presets";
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

const accountActions = {
  setWaitlistEnabled: setWaitlistEnabledAction,
  estimateCampaign: estimateCampaignAction,
  scheduleCampaign: scheduleCampaignAction,
};

export function AutofillStudio({
  initialWaitlistEnabled,
  actions = accountActions,
}: {
  initialWaitlistEnabled: boolean;
  /** The preview brings its own: it must never write to an account. */
  actions?: typeof accountActions;
}) {
  const look = useDashboardStyle();
  const { client, clients } = useClientWords();

  const [waitlistEnabled, setWaitlistEnabled] = useState(
    initialWaitlistEnabled,
  );
  const [waitlistFeedback, setWaitlistFeedback] = useState<string | null>(null);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [waitlistPending, startWaitlistTransition] = useTransition();

  const [inactiveDays, setInactiveDays] = useState(42);
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [message, setMessage] = useState(RETENTION_MESSAGE);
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
      const res = await actions.setWaitlistEnabled({ enabled: next });
      if (!res.ok) {
        setWaitlistError(autofillErrorMessage(res.error.code));
        return;
      }
      setWaitlistEnabled(next);
      setWaitlistFeedback(
        next ? "Liste d’attente activée." : "Liste d’attente en pause.",
      );
    });
  }

  async function handleEstimate() {
    setCampaignError(null);
    setCampaignFeedback(null);
    setEstimateState("loading");
    try {
      const res = await actions.estimateCampaign({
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
      const res = await actions.scheduleCampaign({
        estimateId: activeEstimate.estimateId,
        maxUnits: Math.max(1, activeEstimate.estimatedUnits),
        requestId: activeEstimate.requestId,
      });
      if (!res.ok) {
        setCampaignError(autofillErrorMessage(res.error.code));
        // Too old to be used: she counts again. Other failures keep their requestId.
        if (res.error.code === "estimate_stale") setActiveEstimate(null);
        setScheduleState("idle");
        return;
      }
      setScheduleState("success");
      setCampaignFeedback("Essai lancé. Aucun message n’a été envoyé.");
      setActiveEstimate(null);
      window.setTimeout(() => setScheduleState("idle"), 1200);
    } catch {
      setCampaignError(autofillErrorMessage());
      setScheduleState("idle");
    }
  }

  return (
    <div data-look={look} className={room.room}>
      <div
        className={room.scroll}
        tabIndex={0}
        role="region"
        aria-label="Liste d’attente"
      >
        <div className={cn(room.page, "flex! max-w-3xl! flex-col gap-9!")}>
          <header className={room.head}>
            <h1>Liste d’attente</h1>
          </header>

          <section
            aria-labelledby="waitlist-title"
            className="flex flex-col gap-4"
          >
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
              <span
                id="waitlist-title"
                className="text-[19px] leading-snug font-semibold text-ink"
              >
                Proposer les créneaux qui se libèrent
              </span>
              <Switch
                aria-labelledby="waitlist-title"
                checked={waitlistEnabled}
                disabled={waitlistPending}
                onChange={(e) => handleToggleWaitlist(e.target.checked)}
              />
            </label>
            <p className="max-w-[60ch] text-[15px] text-ink-soft">
              Quand un rendez-vous s’annule, la première personne inscrite à qui
              l’horaire convient reçoit un e-mail. Sans réponse en 20 minutes,
              c’est au tour de la suivante. Le créneau reste ouvert à tout le
              monde pendant ce temps.
            </p>
            <p className="max-w-[60ch] text-[15px] text-ink-soft">
              Le bouton « Me prévenir si une place se libère » apparaît sous tes
              horaires, sur ta page de réservation. Pas encore pour les
              prestations à domicile ou à payer en ligne.
            </p>
            {waitlistError ? (
              <Notice tone="error">{waitlistError}</Notice>
            ) : null}
            {waitlistFeedback ? (
              <Notice tone="success">{waitlistFeedback}</Notice>
            ) : null}
          </section>

          <section
            aria-labelledby="reminder-title"
            className="flex flex-col gap-5 border-t border-line pt-8"
          >
            <div className="flex flex-col gap-2">
              <h2
                id="reminder-title"
                className="text-[19px] leading-snug font-semibold text-ink"
              >
                Faire revenir tes {clients}
              </h2>
              <p className="max-w-[60ch] text-[15px] text-ink-soft">
                Seulement les personnes qui ont accepté tes messages, sans
                rendez-vous à venir et pas contactées depuis 14 jours.
              </p>
            </div>
            <Notice>
              Les messages ne partent pas encore : pour l’instant, c’est un
              essai et personne ne reçoit rien.
            </Notice>

            <ChoiceChips
              legend="Dernier rendez-vous il y a plus de"
              name="autofill-days"
              value={inactiveDays}
              options={RETENTION_DELAYS}
              onChange={(days) => {
                setInactiveDays(days);
                setActiveEstimate(null);
              }}
            />
            <ChoiceChips
              legend="Envoyer par"
              name="autofill-channel"
              value={channel}
              options={[
                { value: "email", label: "E-mail" },
                { value: "sms", label: "SMS" },
              ]}
              onChange={(next) => {
                setChannel(next);
                setActiveEstimate(null);
              }}
            />
            <label className="flex flex-col gap-2 text-[15px] font-medium text-ink">
              Ton message
              <textarea
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setActiveEstimate(null);
                }}
                className="rounded-2xl border border-line bg-paper-raised p-3.5 text-[16px] font-normal text-ink"
              />
            </label>

            {campaignError ? (
              <Notice tone="error">{campaignError}</Notice>
            ) : null}
            {campaignFeedback ? (
              <Notice tone="success">{campaignFeedback}</Notice>
            ) : null}

            {activeEstimate ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p
                  role="status"
                  className="text-[19px] font-semibold text-ink tabular-nums"
                >
                  {activeEstimate.eligibleCount === 0
                    ? "Personne pour l’instant"
                    : `${activeEstimate.eligibleCount} ${
                        activeEstimate.eligibleCount > 1 ? clients : client
                      }`}
                </p>
                <Button
                  size="md"
                  state={scheduleState}
                  loadingLabel="Essai en cours…"
                  successLabel="Essai lancé"
                  disabled={activeEstimate.eligibleCount === 0}
                  onClick={() => void handleSchedule()}
                >
                  Lancer l’essai
                </Button>
              </div>
            ) : (
              <Button
                size="md"
                state={estimateState}
                loadingLabel="Je compte…"
                successLabel="Compté"
                onClick={() => void handleEstimate()}
                className="self-start max-sm:w-full"
              >
                Voir combien de {clients}
              </Button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
