"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { callAction, type UiError } from "@/features/auth/client/call-action";

import { revokeIcalFeedAction, rotateIcalFeedAction } from "../actions/ical";
import type { IcalFeedStatusDto } from "../data/ical";
import { toWebcalUrl } from "../lib/ical-builder";

export function IcalFeedPanel({
  initialStatus,
  baseUrl,
}: {
  initialStatus: IcalFeedStatusDto;
  baseUrl: string;
}) {
  const [status, setStatus] = useState<IcalFeedStatusDto>(initialStatus);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | null>(null);

  const feedUrl = freshToken
    ? `${baseUrl.replace(/\/$/, "")}/api/calendar/ical/${freshToken}.ics`
    : null;
  const webcalUrl = feedUrl ? toWebcalUrl(feedUrl) : null;

  async function handleRotate() {
    setError(null);
    setCopied(false);
    setBusy(true);
    const res = await callAction(() => rotateIcalFeedAction());
    setBusy(false);

    if (res.ok) {
      setFreshToken(res.data.rawToken);
      setStatus({
        enabled: true,
        rotatedAt: res.data.rotatedAt,
        lastFetchedAt: null,
      });
    } else {
      setError(res.error);
    }
  }

  async function handleRevoke() {
    setError(null);
    setCopied(false);
    setBusy(true);
    const res = await callAction(() => revokeIcalFeedAction());
    setBusy(false);

    if (res.ok) {
      setFreshToken(null);
      setStatus({ enabled: false, rotatedAt: null, lastFetchedAt: null });
    } else {
      setError(res.error);
    }
  }

  async function copyFeedUrl() {
    if (!feedUrl) return;
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Réglages · Multi-calendriers
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Apple Calendrier & Outlook (iCal)
        </h1>
        <p className="text-[15px] text-ink-soft">
          En plus de la synchro Google Agenda, abonnez votre iPhone, Mac ou
          Outlook à votre agenda Higani via un lien privé révocable à tout
          moment. Aucune note interne ni coordonnée privée n’est exposée.
        </p>
      </header>

      {error ? (
        <Notice tone="error" title="Action impossible">
          Impossible de mettre à jour votre lien iCal pour le moment.
        </Notice>
      ) : null}

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[16px] font-semibold text-ink">
              Statut : {status.enabled ? "Lien privé actif" : "Désactivé"}
            </p>
            <p className="text-[13.5px] text-ink-muted">
              {status.enabled
                ? "Votre agenda synchronise automatiquement les rendez-vous confirmés (J−30 à J+180)."
                : "Activez un lien privé pour voir vos rendez-vous dans Apple Calendrier ou Outlook."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="md"
              state={busy ? "loading" : "idle"}
              loadingLabel="Génération…"
              onClick={() => void handleRotate()}
            >
              {status.enabled
                ? "Régénérer un nouveau lien"
                : "Activer le lien iCal"}
            </Button>
            {status.enabled ? (
              <Button
                variant="ghost"
                size="md"
                disabled={busy}
                onClick={() => void handleRevoke()}
              >
                <span className="text-danger">Révoquer</span>
              </Button>
            ) : null}
          </div>
        </div>

        {feedUrl && webcalUrl ? (
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-4">
            <Notice tone="success" title="Nouveau lien privé prêt">
              Par sécurité, ce lien n’est affiché qu’une seule fois. Copiez-le
              ou ouvrez-le directement dans Apple Calendrier.
            </Notice>
            <p className="break-all font-mono text-[13px] text-ink">
              {feedUrl}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <a href={webcalUrl}>
                <Button size="md">Ouvrir dans Apple Calendrier</Button>
              </a>
              <Button
                variant="secondary"
                size="md"
                onClick={() => void copyFeedUrl()}
              >
                {copied ? "Lien copié !" : "Copier pour Outlook / autres"}
              </Button>
            </div>
          </div>
        ) : status.enabled ? (
          <Notice tone="info">
            Un lien privé est déjà actif (haché en base). Cliquez sur{" "}
            <strong>Régénérer un nouveau lien</strong> si vous changez
            d’appareil — l’ancien lien sera immédiatement révoqué.
          </Notice>
        ) : null}
      </section>
    </div>
  );
}
