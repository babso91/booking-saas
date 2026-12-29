"use client";

import { useEffect, useState } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { WaitlistOffer } from "@/features/waitlist-server/data";

import { extractHashToken } from "../presets";
import {
  createIdempotencyKey,
  waitlistPublicErrorMessage,
} from "../request-id";

type LoadState =
  | { kind: "loading" }
  | { kind: "missing_token" }
  | { kind: "ready"; offer: WaitlistOffer; token: string; requestId: string }
  | { kind: "error"; message: string };

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function WaitlistOfferClient({ offerId }: { offerId: string }) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimState, setClaimState] = useState<ButtonState>("idle");

  useEffect(() => {
    const token = extractHashToken(window.location.hash);
    if (!token) {
      queueMicrotask(() => setState({ kind: "missing_token" }));
      return;
    }

    let active = true;
    void fetch(`/api/waitlist/offers/${encodeURIComponent(offerId)}`, {
      method: "GET",
      headers: { "X-Waitlist-Token": token },
      cache: "no-store",
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          data?: WaitlistOffer;
          error?: { code?: string };
        };
        if (!active) return;
        if (!res.ok || !body.data) {
          setState({
            kind: "error",
            message: waitlistPublicErrorMessage(
              body.error?.code ?? "waitlist_offer_not_found",
            ),
          });
          return;
        }
        // Generate ONE stable requestId for this displayed offer snapshot so retries are idempotent.
        setState({
          kind: "ready",
          offer: body.data,
          token,
          requestId: createIdempotencyKey(),
        });
      })
      .catch(() => {
        if (!active) return;
        setState({
          kind: "error",
          message: waitlistPublicErrorMessage(),
        });
      });

    return () => {
      active = false;
    };
  }, [offerId]);

  async function handleClaim() {
    if (state.kind !== "ready") return;
    const { offer, token, requestId } = state;
    setClaimError(null);
    setClaimState("loading");
    try {
      const res = await fetch(
        `/api/waitlist/offers/${encodeURIComponent(offer.id)}/claim`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Waitlist-Token": token,
          },
          body: JSON.stringify({
            requestId,
            expectedVersion: offer.version,
            expectedQuoteRevision: offer.quoteRevision,
          }),
        },
      );
      const body = (await res.json().catch(() => ({}))) as {
        data?: WaitlistOffer;
        error?: { code?: string };
      };
      if (!res.ok || !body.data) {
        setClaimError(waitlistPublicErrorMessage(body.error?.code));
        setClaimState("idle");
        return;
      }
      setClaimState("success");
      setState({ kind: "ready", offer: body.data, token, requestId });
    } catch {
      setClaimError(waitlistPublicErrorMessage());
      setClaimState("idle");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10 text-ink">
      <section className="flex w-full max-w-md flex-col gap-5 rounded-3xl border border-line bg-paper-raised p-6 shadow-sm sm:p-8">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Créneau libéré · Liste d’attente
        </p>

        {state.kind === "loading" ? (
          <p className="text-[14px] text-ink-soft">
            Vérification de la disponibilité…
          </p>
        ) : state.kind === "missing_token" ? (
          <p className="text-[14px] text-ink-soft">
            Ouvrez ce lien directement depuis l’e-mail reçu pour accéder à ce
            créneau.
          </p>
        ) : state.kind === "error" ? (
          <Notice tone="error">{state.message}</Notice>
        ) : (
          <>
            <div>
              <p className="text-[13px] font-medium text-ink-soft">
                {state.offer.businessName}
              </p>
              <h1 className="font-display mt-0.5 text-[26px] leading-tight text-ink">
                {state.offer.serviceName}
              </h1>
            </div>

            <div className="flex flex-col gap-2 rounded-2xl bg-sand p-4 text-[14px]">
              <div className="flex justify-between">
                <span className="text-ink-soft">Créneau</span>
                <span className="font-semibold text-ink">
                  {new Intl.DateTimeFormat("fr-FR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    hour: "2-digit",
                    minute: "2-digit",
                    // The business's own clock, wherever this is read.
                    timeZone: state.offer.timezone,
                  }).format(new Date(state.offer.startsAt))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-soft">Durée</span>
                <span className="font-semibold text-ink tabular-nums">
                  {state.offer.durationMinutes} min
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-soft">Tarif</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatMoney(state.offer.priceCents, state.offer.currency)}
                </span>
              </div>
            </div>

            {claimError ? <Notice tone="error">{claimError}</Notice> : null}

            {state.offer.state === "booked" ? (
              <Notice tone="success">
                C’est réservé ! Vous allez recevoir la confirmation par e-mail.
              </Notice>
            ) : state.offer.state === "offered" ? (
              <Button
                fullWidth
                state={claimState}
                loadingLabel="Confirmation en cours…"
                successLabel="Créneau réservé"
                onClick={() => void handleClaim()}
              >
                Réserver ce créneau en 1 clic
              </Button>
            ) : (
              <Notice tone="warning">
                {state.offer.state === "expired"
                  ? "Le délai de 20 minutes pour cette proposition est écoulé."
                  : "Ce créneau n’est plus disponible. Votre demande reste active pour le prochain désistement."}
              </Notice>
            )}
          </>
        )}
      </section>
    </main>
  );
}
