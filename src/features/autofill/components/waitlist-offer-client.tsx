"use client";

import { useEffect, useState, useTransition } from "react";

import type { WaitlistOffer } from "@/features/waitlist-server/data";

import { extractHashToken } from "../presets";

type LoadState =
  | { kind: "loading" }
  | { kind: "missing_token" }
  | { kind: "ready"; offer: WaitlistOffer; token: string }
  | { kind: "error"; message: string };

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function newUuid() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

export function WaitlistOfferClient({ offerId }: { offerId: string }) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [claimError, setClaimError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
        const body = (await res.json().catch(() => ({}))) as WaitlistOffer & {
          error?: { message?: string };
        };
        if (!active) return;
        if (!res.ok) {
          setState({
            kind: "error",
            message:
              body.error?.message ||
              "Cette proposition de créneau est introuvable ou a expiré.",
          });
          return;
        }
        setState({ kind: "ready", offer: body, token });
      })
      .catch(() => {
        if (!active) return;
        setState({
          kind: "error",
          message: "Impossible de charger le créneau pour le moment.",
        });
      });

    return () => {
      active = false;
    };
  }, [offerId]);

  function handleClaim() {
    if (state.kind !== "ready") return;
    const { offer, token } = state;
    setClaimError(null);
    startTransition(async () => {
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
              requestId: newUuid(),
              expectedVersion: offer.version,
              expectedQuoteRevision: offer.quoteRevision,
            }),
          },
        );
        const body = (await res.json().catch(() => ({}))) as WaitlistOffer & {
          offer?: WaitlistOffer;
          error?: { code?: string; message?: string };
        };
        if (!res.ok) {
          setClaimError(
            body.error?.code === "offer_unavailable"
              ? "Ce créneau vient tout juste d’être réservé par quelqu’un d’autre. Votre demande reste active pour le prochain désistement."
              : body.error?.message || "Impossible de réserver ce créneau.",
          );
          return;
        }
        const nextOffer = body.offer ?? body;
        setState({ kind: "ready", offer: nextOffer, token });
      } catch {
        setClaimError("Erreur réseau. Veuillez réessayer.");
      }
    });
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
          <p
            role="alert"
            className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13.5px] font-medium text-danger-strong"
          >
            {state.message}
          </p>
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

            {claimError ? (
              <p
                role="alert"
                className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-strong"
              >
                {claimError}
              </p>
            ) : null}

            {state.offer.state === "booked" ? (
              <p className="rounded-2xl bg-success-soft px-4 py-3 text-[14px] font-semibold text-success-strong">
                C’est réservé ! Vous allez recevoir la confirmation par e-mail.
              </p>
            ) : state.offer.state === "offered" ? (
              <button
                type="button"
                disabled={pending}
                onClick={handleClaim}
                className="h-12 w-full rounded-xl bg-signature px-5 text-[15px] font-semibold text-on-signature hover:opacity-95 disabled:opacity-50"
              >
                {pending
                  ? "Confirmation en cours…"
                  : "Réserver ce créneau en 1 clic"}
              </button>
            ) : (
              <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[13.5px] font-medium text-warning-strong">
                {state.offer.state === "expired"
                  ? "Le délai de 20 minutes pour cette proposition est écoulé."
                  : "Ce créneau n’est plus disponible. Votre demande reste active pour le prochain désistement."}
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
