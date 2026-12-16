"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

import {
  buildSmsReminderPreview,
  canCustomizeSender,
  SMS_PLAN_LABELS,
  smsSenderSchema,
  smsUsageSchema,
  suggestSmsSender,
  usagePercent,
  type SmsUsageDto,
} from "../model";

export function SmsUsagePanel({
  businessName,
  initialUsage,
  endpoint = "/api/pro/sms/usage",
}: {
  businessName: string;
  /** Optional preloaded state (useful for SSR or unit tests). */
  initialUsage?: SmsUsageDto | null;
  endpoint?: string;
}) {
  const [usage, setUsage] = useState<SmsUsageDto | null>(initialUsage ?? null);
  const [loading, setLoading] = useState(initialUsage === undefined);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [senderInput, setSenderInput] = useState(
    initialUsage?.sender ?? "HIGANI",
  );
  const [senderError, setSenderError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialUsage !== undefined) return;
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(endpoint, { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) {
            setLoadError(
              res.status === 404
                ? "Le module SMS serveur n’est pas encore activé sur cet environnement."
                : "Impossible de charger votre consommation SMS pour le moment.",
            );
          }
          return;
        }
        const json = (await res.json()) as { data?: unknown };
        const parsed = smsUsageSchema.safeParse(json.data);
        if (!parsed.success) {
          if (!cancelled) {
            setLoadError("Réponse SMS inattendue du serveur.");
          }
          return;
        }
        if (!cancelled) {
          setUsage(parsed.data);
          setSenderInput(parsed.data.sender);
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            "Connexion interrompue lors du chargement des quotas SMS.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [endpoint, initialUsage]);

  async function saveSender(nextSender: string | null) {
    setSenderError(null);
    setSavedMessage(null);

    if (nextSender !== null) {
      const check = smsSenderSchema.safeParse(nextSender);
      if (!check.success) {
        setSenderError(
          check.error.issues[0]?.message ?? "Nom d’expéditeur invalide.",
        );
        return;
      }
      nextSender = check.data;
    }

    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: nextSender }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        data?: unknown;
        error?: { message?: string };
      };

      if (!res.ok) {
        setSenderError(
          json.error?.message ||
            "Impossible de mettre à jour le nom d’expéditeur.",
        );
        return;
      }

      const parsed = smsUsageSchema.safeParse(json.data);
      if (parsed.success) {
        setUsage(parsed.data);
        setSenderInput(parsed.data.sender);
        setSavedMessage(
          nextSender === null
            ? "Expéditeur réinitialisé sur HIGANI."
            : `Expéditeur enregistré : ${parsed.data.sender}.`,
        );
      }
    } catch {
      setSenderError("Erreur réseau lors de l’enregistrement.");
    } finally {
      setSaving(false);
    }
  }

  const pct = usage ? usagePercent(usage.includedUsed, usage.included) : 0;
  const customizable = usage ? canCustomizeSender(usage) : false;
  const previewSender = (senderInput.trim() || usage?.sender || "HIGANI").slice(
    0,
    11,
  );
  const previewText = buildSmsReminderPreview({ businessName });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Réglages · Notifications clients
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Rappels SMS & quotas
        </h1>
        <p className="text-[15px] text-ink-soft">
          Un rappel SMS est envoyé automatiquement la veille à 18 h sur les
          mobiles français (sans action de votre part). Les e-mails de
          confirmation et la pièce jointe calendrier <code>.ics</code> (alarmes
          J−1 et H−1) restent toujours inclus gratuitement.
        </p>
      </header>

      {loading ? (
        <div className="rounded-2xl border border-line bg-paper-raised p-6 text-[14.5px] text-ink-muted">
          Chargement de votre consommation SMS…
        </div>
      ) : null}

      {loadError ? <Notice tone="info">{loadError}</Notice> : null}

      {usage ? (
        <>
          <section className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-ink-muted uppercase">
                  Formule active
                </p>
                <p className="text-[20px] font-semibold text-ink">
                  {SMS_PLAN_LABELS[usage.plan]}
                </p>
                <p className="text-[13.5px] text-ink-muted">
                  Période en cours : {usage.periodStart} → {usage.periodEnd}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-paper px-4 py-2.5 text-right">
                <p className="text-[12.5px] text-ink-muted">Solde disponible</p>
                <p className="text-[24px] font-semibold tabular-nums text-ink">
                  {usage.remaining} SMS
                </p>
              </div>
            </div>

            {usage.included > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-[14px]">
                  <span className="text-ink-soft">Inclus utilisés ce mois</span>
                  <span className="font-medium tabular-nums text-ink">
                    {usage.includedUsed} / {usage.included} ({pct} %)
                  </span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full bg-sand"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-ink transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            ) : (
              <Notice tone="info" title="Rappels SMS inactifs sur cette offre">
                Les rappels SMS automatiques s’activent dès l’abonnement{" "}
                <strong>Core (50 SMS/mois)</strong> ou{" "}
                <strong>Signature (150 SMS/mois)</strong>. En attendant, vos
                clients reçoivent toujours l’e-mail de confirmation avec le
                fichier calendrier <code>.ics</code> et le rappel e-mail J−1.
              </Notice>
            )}

            <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-[14px] sm:grid-cols-3">
              <div>
                <p className="text-ink-muted">Envoyés ce mois</p>
                <p className="font-semibold tabular-nums text-ink">
                  {usage.usedThisPeriod}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Crédits bonus</p>
                <p className="font-semibold tabular-nums text-ink">
                  {usage.bonusRemaining}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Expéditeur actif</p>
                <p className="font-semibold text-ink">{usage.sender}</p>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                Nom d’expéditeur SMS
              </h2>
              <p className="text-[14px] text-ink-soft">
                Sur <strong>Core</strong>, vos rappels partent sous le nom{" "}
                <strong>HIGANI</strong>. Sur <strong>Signature</strong>, vous
                pouvez afficher le nom de votre établissement (1 à 11 caractères
                ASCII sans espace).
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <TextField
                  label="Expéditeur personnalisé"
                  value={senderInput}
                  disabled={!customizable || saving}
                  maxLength={11}
                  placeholder={suggestSmsSender(businessName)}
                  error={senderError ?? undefined}
                  hint="Ex. MaisonAlma (lettres/chiffres ASCII uniquement, 11 car. max)."
                  onChange={(e) => {
                    setSenderInput(e.target.value);
                    setSenderError(null);
                    setSavedMessage(null);
                  }}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  size="md"
                  disabled={!customizable}
                  state={saving ? "loading" : "idle"}
                  loadingLabel="Enregistrement…"
                  onClick={() => void saveSender(senderInput)}
                >
                  Enregistrer
                </Button>
                {customizable && usage.sender !== "HIGANI" ? (
                  <Button
                    variant="ghost"
                    size="md"
                    disabled={saving}
                    onClick={() => void saveSender(null)}
                  >
                    Revenir à HIGANI
                  </Button>
                ) : null}
              </div>
            </div>

            {savedMessage ? (
              <Notice tone="success">{savedMessage}</Notice>
            ) : null}

            <div className="rounded-2xl border border-line bg-paper p-4">
              <p className="mb-2 text-[12px] font-medium tracking-wide text-ink-muted uppercase">
                Aperçu du SMS reçu par votre client la veille à 18 h
              </p>
              <div className="max-w-md rounded-2xl bg-sand/70 px-4 py-3 text-[14px] text-ink">
                <p className="mb-1 text-[12px] font-semibold text-ink-soft">
                  {previewSender}
                </p>
                <p className="leading-snug">{previewText}</p>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
