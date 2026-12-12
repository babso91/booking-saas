"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction, type UiError } from "@/features/auth/client/call-action";

import {
  approveBookingRequestAction,
  declineBookingRequestAction,
} from "../actions/requests";
import type {
  BookingRequestDto,
  BookingRequestStatus,
} from "../schemas/request";

type FilterTab = "pending" | "approved" | "declined";

type DraftAdjustment = {
  durationMinutes: string;
  priceEuros: string;
  note: string;
  declineReason: string;
};

export function RequestsInbox({
  initialRequests,
  timezone,
}: {
  initialRequests: BookingRequestDto[];
  timezone: string;
}) {
  const [requests, setRequests] =
    useState<BookingRequestDto[]>(initialRequests);
  const [tab, setTab] = useState<FilterTab>("pending");
  const [drafts, setDrafts] = useState<Record<string, DraftAdjustment>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  function getDraft(req: BookingRequestDto): DraftAdjustment {
    return (
      drafts[req.id] ?? {
        durationMinutes: String(req.requestedDurationMinutes),
        priceEuros: (req.requestedPriceCents / 100).toFixed(
          req.requestedPriceCents % 100 === 0 ? 0 : 2,
        ),
        note: "",
        declineReason: "",
      }
    );
  }

  function patchDraft(
    req: BookingRequestDto,
    patch: Partial<DraftAdjustment>,
  ) {
    const current = getDraft(req);
    setDrafts((prev) => ({ ...prev, [req.id]: { ...current, ...patch } }));
  }

  async function handleApprove(req: BookingRequestDto) {
    setError(null);
    setLocalError(null);
    setFeedback(null);

    const draft = getDraft(req);
    const parsedDuration = Number.parseInt(draft.durationMinutes, 10);
    if (
      Number.isNaN(parsedDuration) ||
      parsedDuration < 5 ||
      parsedDuration > 720
    ) {
      setLocalError("La durée ajustée doit être entre 5 et 720 minutes.");
      return;
    }

    const parsedPrice = Number.parseFloat(draft.priceEuros.replace(",", "."));
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setLocalError("Le prix ajusté doit être un montant positif.");
      return;
    }

    const priceCents = Math.round(parsedPrice * 100);
    setBusyId(req.id);
    const res = await callAction(() =>
      approveBookingRequestAction({
        bookingRequestId: req.id,
        durationMinutes: parsedDuration,
        priceCents,
        proResponseNote: draft.note.trim() || undefined,
      }),
    );
    setBusyId(null);

    if (res.ok) {
      setRequests((prev) =>
        prev.map((item) =>
          item.id === req.id
            ? {
                ...item,
                status: "approved" as BookingRequestStatus,
                approvedDurationMinutes: res.data.durationMinutes,
                approvedPriceCents: res.data.priceCents,
                approvedStartsAt: res.data.startsAt,
                proResponseNote: draft.note.trim() || null,
                appointmentId: res.data.appointmentId,
              }
            : item,
        ),
      );
      setFeedback(
        `Demande de ${req.client.displayName} validée et ajoutée à votre agenda.`,
      );
    } else {
      setError(res.error);
    }
  }

  async function handleDecline(req: BookingRequestDto) {
    setError(null);
    setLocalError(null);
    setFeedback(null);

    const draft = getDraft(req);
    setBusyId(req.id);
    const res = await callAction(() =>
      declineBookingRequestAction({
        bookingRequestId: req.id,
        reason: draft.declineReason.trim() || undefined,
      }),
    );
    setBusyId(null);

    if (res.ok) {
      setRequests((prev) =>
        prev.map((item) =>
          item.id === req.id
            ? {
                ...item,
                status: "declined" as BookingRequestStatus,
                declineReason: draft.declineReason.trim() || null,
              }
            : item,
        ),
      );
      setFeedback(`Demande de ${req.client.displayName} refusée.`);
    } else {
      setError(res.error);
    }
  }

  const counts = {
    pending: requests.filter((r) => r.status === "pending").length,
    approved: requests.filter((r) => r.status === "approved").length,
    declined: requests.filter((r) => r.status === "declined").length,
  };

  const visible = requests.filter((r) => r.status === tab);

  function formatDateTime(iso: string) {
    try {
      return new Intl.DateTimeFormat("fr-FR", {
        timeZone: timezone,
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Validation manuelle · Projets & Photos
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Demandes à valider
        </h1>
        <p className="text-[15px] text-ink-soft">
          Consultez le brief et les photos envoyées par le client, ajustez la
          durée ou le tarif si besoin, puis validez en un clic pour placer le
          rendez-vous dans votre agenda.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist">
        {(
          [
            ["pending", `En attente (${counts.pending})`],
            ["approved", `Validées (${counts.approved})`],
            ["declined", `Refusées (${counts.declined})`],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={tab === key ? "primary" : "secondary"}
            size="md"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {localError ? <Notice tone="error">{localError}</Notice> : null}
      {error ? (
        <Notice tone="error" title="Action impossible">
          {error.code === "slot_unavailable"
            ? "Ce créneau est déjà occupé dans votre agenda."
            : "Une erreur est survenue lors de la mise à jour de la demande."}
        </Notice>
      ) : null}
      {feedback ? <Notice tone="success">{feedback}</Notice> : null}

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-paper-raised px-6 py-10 text-center text-[15px] text-ink-muted">
          Aucune demande dans cet onglet pour le moment.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {visible.map((req) => {
            const draft = getDraft(req);
            const busy = busyId === req.id;

            return (
              <article
                key={req.id}
                className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold text-ink">
                      {req.client.displayName} · {req.serviceName}
                    </h2>
                    <p className="text-[14px] text-ink-soft first-letter:uppercase">
                      Créneau demandé : {formatDateTime(req.requestedStartsAt)}
                    </p>
                    <p className="text-[13.5px] text-ink-muted">
                      {req.client.email}
                      {req.client.phone ? ` · ${req.client.phone}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-[14px]">
                    <p className="font-semibold text-ink">
                      {formatPrice(
                        req.approvedPriceCents ?? req.requestedPriceCents,
                        req.currency,
                      )}
                    </p>
                    <p className="text-ink-muted">
                      {req.approvedDurationMinutes ??
                        req.requestedDurationMinutes}{" "}
                      min
                    </p>
                  </div>
                </div>

                {req.projectBrief ? (
                  <div className="rounded-xl border border-line bg-paper px-4 py-3 text-[14.5px] whitespace-pre-line text-ink">
                    {req.projectBrief}
                  </div>
                ) : null}

                {req.photos.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {req.photos.map((photo, index) => (
                      <div
                        key={photo.id}
                        className="overflow-hidden rounded-xl border border-line bg-paper"
                      >
                        {photo.signedUrl ? (
                          <a
                            href={photo.signedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- signed private Supabase Storage URL */}
                            <img
                              src={photo.signedUrl}
                              alt={`Photo projet ${index + 1}`}
                              className="h-28 w-full object-cover transition-transform hover:scale-105"
                            />
                          </a>
                        ) : (
                          <div className="flex h-28 items-center justify-center text-[12.5px] text-ink-muted">
                            Photo {index + 1}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}

                {req.status === "pending" ? (
                  <div className="flex flex-col gap-4 border-t border-line pt-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <TextField
                        label="Durée retenue (min)"
                        type="number"
                        min={5}
                        max={720}
                        value={draft.durationMinutes}
                        onChange={(e) =>
                          patchDraft(req, { durationMinutes: e.target.value })
                        }
                      />
                      <TextField
                        label="Tarif retenu (€)"
                        type="text"
                        inputMode="decimal"
                        value={draft.priceEuros}
                        onChange={(e) =>
                          patchDraft(req, { priceEuros: e.target.value })
                        }
                      />
                    </div>
                    <TextAreaField
                      label="Note de validation (ou motif si refus)"
                      optional
                      placeholder="Ex. Prévoir 3 h pour cette pièce, arrhes à confirmer…"
                      value={draft.note}
                      onChange={(e) =>
                        patchDraft(req, {
                          note: e.target.value,
                          declineReason: e.target.value,
                        })
                      }
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2.5">
                      <Button
                        variant="ghost"
                        size="md"
                        disabled={busy}
                        onClick={() => handleDecline(req)}
                      >
                        <span className="text-danger">Refuser</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        state={busy ? "loading" : "idle"}
                        loadingLabel="Validation…"
                        onClick={() => handleApprove(req)}
                      >
                        Valider et placer à l’agenda
                      </Button>
                    </div>
                  </div>
                ) : req.status === "declined" && req.declineReason ? (
                  <p className="text-[13.5px] text-ink-muted">
                    Motif du refus : {req.declineReason}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
