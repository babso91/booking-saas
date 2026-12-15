"use client";

import { useEffect, useState } from "react";

import { extractHashToken } from "../presets";

type ConfirmState =
  | { kind: "loading" }
  | { kind: "missing_token" }
  | { kind: "confirmed"; activeUntil: string }
  | { kind: "error"; message: string };

export function WaitlistConfirmClient() {
  const [state, setState] = useState<ConfirmState>({ kind: "loading" });

  useEffect(() => {
    const token = extractHashToken(window.location.hash);
    if (!token) {
      queueMicrotask(() => setState({ kind: "missing_token" }));
      return;
    }

    let active = true;
    void fetch("/api/waitlist/requests/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          activeUntil?: string;
          error?: { message?: string };
        };
        if (!active) return;
        if (!res.ok) {
          setState({
            kind: "error",
            message:
              body.error?.message ||
              "Ce lien de confirmation est invalide ou a expiré.",
          });
          return;
        }
        setState({
          kind: "confirmed",
          activeUntil: body.activeUntil ?? "",
        });
      })
      .catch(() => {
        if (!active) return;
        setState({
          kind: "error",
          message: "Impossible de confirmer pour le moment. Réessayez.",
        });
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10 text-ink">
      <section className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-line bg-paper-raised p-6 text-center shadow-sm sm:p-8">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Liste d’attente
        </p>

        {state.kind === "loading" ? (
          <>
            <h1 className="font-display text-[24px] text-ink">
              Confirmation en cours…
            </h1>
            <p className="text-[14px] text-ink-soft">
              Nous validons votre inscription sur la liste d’attente.
            </p>
          </>
        ) : state.kind === "confirmed" ? (
          <>
            <h1 className="font-display text-[24px] text-ink">
              Vous êtes bien sur la liste d’attente
            </h1>
            <p className="text-[14px] leading-relaxed text-ink-soft">
              Dès qu’un créneau compatible se libère, vous recevrez un e-mail
              prioritaire avec un lien de réservation en 1 clic (valable 20
              minutes).
            </p>
            {state.activeUntil ? (
              <p className="rounded-xl bg-success-soft px-3 py-2 text-[13px] font-medium text-success-strong">
                Demande active jusqu’au{" "}
                {new Intl.DateTimeFormat("fr-FR", {
                  day: "numeric",
                  month: "long",
                }).format(new Date(state.activeUntil))}
                .
              </p>
            ) : null}
          </>
        ) : state.kind === "missing_token" ? (
          <>
            <h1 className="font-display text-[24px] text-ink">
              Lien incomplet
            </h1>
            <p className="text-[14px] text-ink-soft">
              Ouvrez ce lien directement depuis l’e-mail de confirmation reçu.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-[24px] text-ink">
              Lien non valide
            </h1>
            <p
              role="alert"
              className="rounded-xl bg-danger-soft px-3 py-2 text-[13.5px] font-medium text-danger-strong"
            >
              {state.message}
            </p>
          </>
        )}
      </section>
    </main>
  );
}
