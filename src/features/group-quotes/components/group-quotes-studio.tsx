"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { useClientWords } from "@/features/experience/studio/wording";

import { createGroupQuoteAction, revokeGroupQuoteAction } from "../actions";
import {
  CRAFT_QUOTE_PRESETS,
  MAX_QUOTE_LINES,
  MAX_QUOTE_SUBTOTAL_CENTS,
  buildQuoteShareMessage,
  computeGroupQuoteTotals,
  createLineFromCatalogService,
  depositLegalSummary,
  formatQuoteDuration,
  formatQuoteEuros,
  type CatalogServiceOption,
  type GroupQuoteDraft,
  type GroupQuoteDto,
  type QuoteDepositMode,
  type QuoteLineItem,
  type QuoteStatus,
} from "../model";
import { createIdempotencyKey, groupQuoteErrorMessage } from "../request-id";

type Props = {
  businessName: string;
  businessSlug: string;
  catalogServices?: CatalogServiceOption[];
  initialQuotes?: GroupQuoteDto[];
  catalogLoadError?: boolean;
  quotesLoadError?: boolean;
};

const STATUS_BADGE: Record<QuoteStatus, { label: string; className: string }> =
  {
    sent: {
      label: "Envoyé",
      className: "bg-accent-soft text-accent-strong",
    },
    accepted: {
      label: "Accepté",
      className: "bg-success-soft text-success-strong",
    },
    revoked: {
      label: "Retiré",
      className: "bg-sand text-ink-muted",
    },
    expired: {
      label: "Expiré",
      className: "bg-warning-soft text-warning-strong",
    },
  };

function initialDraftFor(
  catalogServices: CatalogServiceOption[],
): GroupQuoteDraft {
  const first = catalogServices[0];
  if (first) {
    return {
      title: `Devis — ${first.name}`,
      clientName: "",
      eventDate: "",
      locationNote: "",
      lines: [createLineFromCatalogService(first, 1)],
      discountPercent: 0,
      depositMode: "deposit",
      depositPercent: 30,
      validDays: 14,
      currency: "EUR",
      notes: "",
    };
  }
  const fallback = CRAFT_QUOTE_PRESETS[0]!;
  return {
    ...fallback.draft,
    lines: fallback.draft.lines.map((l) => ({ ...l })),
    clientName: "",
    eventDate: "",
  };
}

function makeCustomLine(seq: number): QuoteLineItem {
  return {
    id: `custom-${seq}`,
    label: "",
    quantity: 1,
    unitPriceCents: 5000,
    unitDurationMinutes: 45,
  };
}

export function GroupQuotesStudio({
  businessName,
  catalogServices = [],
  initialQuotes = [],
  catalogLoadError = false,
  quotesLoadError = false,
}: Props) {
  const words = useClientWords();
  const [draft, setDraft] = useState<GroupQuoteDraft>(() =>
    initialDraftFor(catalogServices),
  );
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    catalogServices[0]?.id ?? "",
  );
  const [quotes, setQuotes] = useState<GroupQuoteDto[]>(initialQuotes);
  const [generatedPath, setGeneratedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const [createState, setCreateState] = useState<ButtonState>("idle");
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Stable idempotency key for the current unsent draft; rotates when the draft
  // changes or after creation succeeds.
  const requestIdRef = useRef<string | null>(null);
  const lineSeqRef = useRef(1);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const totals = useMemo(() => computeGroupQuoteTotals(draft), [draft]);

  const quoteUrl = useMemo(() => {
    if (!generatedPath) return null;
    if (typeof window === "undefined") return generatedPath;
    return `${window.location.origin}${generatedPath}`;
  }, [generatedPath]);

  const shareMessage = useMemo(() => {
    if (!quoteUrl) return "";
    return buildQuoteShareMessage({
      businessName,
      draft,
      totals,
      quoteUrl,
    });
  }, [businessName, draft, totals, quoteUrl]);

  function mutateDraft(updater: (prev: GroupQuoteDraft) => GroupQuoteDraft) {
    requestIdRef.current = null;
    setGeneratedPath(null);
    setCreateState("idle");
    setError(null);
    setDraft(updater);
  }

  function addCatalogServiceLine(serviceId: string) {
    const service = catalogServices.find((s) => s.id === serviceId);
    if (!service) return;
    mutateDraft((prev) => {
      if (prev.lines.length >= MAX_QUOTE_LINES) return prev;
      lineSeqRef.current += 1;
      return {
        ...prev,
        lines: [
          ...prev.lines,
          createLineFromCatalogService(service, lineSeqRef.current),
        ],
      };
    });
  }

  function applyPreset(presetId: string) {
    const found = CRAFT_QUOTE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    mutateDraft((prev) => ({
      ...found.draft,
      lines: found.draft.lines.map((l) => ({ ...l })),
      clientName: prev.clientName,
      eventDate: prev.eventDate,
    }));
  }

  function updateLine(index: number, patch: Partial<QuoteLineItem>) {
    mutateDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) =>
        i === index ? { ...line, ...patch } : line,
      ),
    }));
  }

  function selectCatalogServiceForLine(index: number, serviceId: string) {
    if (!serviceId) {
      updateLine(index, { serviceId: undefined });
      return;
    }
    const service = catalogServices.find((s) => s.id === serviceId);
    if (!service) return;
    updateLine(index, {
      serviceId: service.id,
      label: service.name,
      unitPriceCents: service.priceCents,
      unitDurationMinutes: service.durationMinutes,
    });
  }

  function removeLine(index: number) {
    mutateDraft((prev) => ({
      ...prev,
      lines:
        prev.lines.length > 1
          ? prev.lines.filter((_, i) => i !== index)
          : prev.lines,
    }));
  }

  function addCustomLine() {
    mutateDraft((prev) => {
      if (prev.lines.length >= MAX_QUOTE_LINES) return prev;
      lineSeqRef.current += 1;
      return {
        ...prev,
        lines: [...prev.lines, makeCustomLine(lineSeqRef.current)],
      };
    });
  }

  async function handleGenerate() {
    setError(null);
    setStatusMessage(null);
    const cleanedLines = draft.lines.filter((l) => l.label.trim().length > 0);
    if (cleanedLines.length === 0) {
      setError("Ajoute au moins une ligne de prestation avec un intitulé.");
      return;
    }
    const cleanedTotals = computeGroupQuoteTotals({
      ...draft,
      lines: cleanedLines,
    });
    if (cleanedTotals.subtotalCents > MAX_QUOTE_SUBTOTAL_CENTS) {
      setError(
        `Le montant total d’un devis ne peut pas dépasser ${formatQuoteEuros(MAX_QUOTE_SUBTOTAL_CENTS, draft.currency)}.`,
      );
      return;
    }

    setCreateState("loading");
    const requestId = requestIdRef.current ?? createIdempotencyKey();
    requestIdRef.current = requestId;

    const result = await createGroupQuoteAction({
      requestId,
      draft: {
        ...draft,
        lines: cleanedLines,
      },
    });

    if (!result.ok) {
      setCreateState("idle");
      setError(groupQuoteErrorMessage(result.error.code));
      return;
    }

    requestIdRef.current = null;
    setCreateState("success");
    setGeneratedPath(result.data.path);
    setQuotes((prev) => [
      result.data.quote,
      ...prev.filter((q) => q.id !== result.data.quote.id),
    ]);
    setStatusMessage(
      "Devis enregistré. Tu peux partager le lien privé ou le retirer à tout moment tant qu’il n’est pas accepté.",
    );
  }

  async function handleRevoke(quoteId: string) {
    setError(null);
    setStatusMessage(null);
    setRevokingId(quoteId);
    const result = await revokeGroupQuoteAction({ quoteId });
    setRevokingId(null);

    if (!result.ok) {
      setError(groupQuoteErrorMessage(result.error.code));
      return;
    }
    setQuotes((prev) =>
      prev.map((q) => (q.id === result.data.id ? result.data : q)),
    );
    setStatusMessage("Devis retiré : le lien ne peut plus être accepté.");
  }

  async function copyText(text: string, kind: "link" | "message") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Copie impossible sur ce navigateur. Sélectionne le texte.");
    }
  }

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));

  const clientPossessive =
    words.client === "cliente" ? "ta cliente" : "ton client";
  const clientLabel =
    words.client === "cliente" ? "de la cliente" : "du client";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Devis & groupes · {businessName}
        </p>
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">
          Prépare un devis multi-prestations en 30 secondes
        </h1>
        <p className="max-w-2xl text-[14.5px] text-ink-soft">
          Compose un devis à partir de tes prestations (mariage, événementiel,
          soin combiné ou intervention sur mesure), partage un lien privé et
          suis la validation de tes {words.clients}.
        </p>
      </header>

      {catalogLoadError ? (
        <Notice tone="warning" title="Catalogue indisponible">
          Impossible de charger tes prestations pour le moment. Recharge la page
          ou saisis les lignes manuellement ci-dessous.
        </Notice>
      ) : catalogServices.length === 0 ? (
        <Notice tone="info" title="Ton catalogue est encore vide">
          Ajoute d’abord tes prestations dans{" "}
          <Link href="/app/services" className="font-semibold underline">
            Prestations
          </Link>{" "}
          pour les sélectionner en un clic dans tes devis, ou démarre depuis un
          modèle ci-dessous.
        </Notice>
      ) : null}

      {!catalogLoadError && catalogServices.length === 0 ? (
        <section
          aria-label="Modèles métier rapides"
          className="flex flex-col gap-2"
        >
          <p className="text-[12.5px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
            Modèles d’exemple par métier
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {CRAFT_QUOTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="liquid-card flex flex-col gap-0.5 rounded-2xl border border-line bg-paper-raised p-3.5 text-left transition-colors hover:border-line-strong hover:bg-sand"
              >
                <span className="text-[11px] font-semibold text-accent uppercase">
                  {preset.craft}
                </span>
                <span className="text-[14px] font-semibold text-ink">
                  {preset.label}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {error ? <Notice tone="error">{error}</Notice> : null}
      {statusMessage ? <Notice tone="success">{statusMessage}</Notice> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex flex-col gap-5">
          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <h2 className="text-[16px] font-semibold text-ink">
              Informations du devis
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Intitulé du devis
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) =>
                    mutateDraft((p) => ({ ...p, title: e.target.value }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Prénom / nom {clientLabel}
                <input
                  type="text"
                  placeholder="Ex. Camille & cortège"
                  value={draft.clientName}
                  onChange={(e) =>
                    mutateDraft((p) => ({ ...p, clientName: e.target.value }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Date souhaitée (optionnel)
                <input
                  type="date"
                  value={draft.eventDate}
                  onChange={(e) =>
                    mutateDraft((p) => ({ ...p, eventDate: e.target.value }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Lieu / conditions de déplacement
                <input
                  type="text"
                  placeholder="Ex. À domicile, en salon, ou adresse du lieu"
                  value={draft.locationNote}
                  onChange={(e) =>
                    mutateDraft((p) => ({ ...p, locationNote: e.target.value }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
            </div>
          </section>

          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-ink">
                Prestations incluses ({draft.lines.length})
              </h2>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={draft.lines.length >= MAX_QUOTE_LINES}
                onClick={addCustomLine}
              >
                + Ligne libre
              </Button>
            </div>

            {catalogServices.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-sand/60 p-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <SelectField
                    label="Ajouter depuis ton catalogue"
                    value={selectedServiceId}
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                  >
                    {catalogServices.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.name} · {formatQuoteEuros(svc.priceCents)} ·{" "}
                        {formatQuoteDuration(svc.durationMinutes)}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={draft.lines.length >= MAX_QUOTE_LINES}
                  onClick={() => addCatalogServiceLine(selectedServiceId)}
                >
                  + Ajouter au devis
                </Button>
              </div>
            ) : null}

            <div className="flex flex-col gap-3">
              {draft.lines.map((line, index) => (
                <div
                  key={line.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-line bg-paper p-3"
                >
                  {catalogServices.length > 0 ? (
                    <SelectField
                      label={`Prestation du catalogue — ligne ${index + 1}`}
                      value={line.serviceId ?? ""}
                      onChange={(e) =>
                        selectCatalogServiceForLine(index, e.target.value)
                      }
                    >
                      <option value="">Ligne personnalisée</option>
                      {catalogServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} ({formatQuoteEuros(svc.priceCents)} ·{" "}
                          {formatQuoteDuration(svc.durationMinutes)})
                        </option>
                      ))}
                    </SelectField>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-[minmax(0,1fr)_72px_96px_92px_auto] sm:items-end">
                    <label className="col-span-3 flex flex-col gap-1 text-[12px] text-ink-muted sm:col-span-1">
                      Intitulé affiché
                      <input
                        type="text"
                        aria-label={`Prestation ${index + 1}`}
                        placeholder="Ex. Maquillage invitée"
                        value={line.label}
                        onChange={(e) =>
                          updateLine(index, { label: e.target.value })
                        }
                        className="h-11 rounded-lg border border-line bg-paper-raised px-2.5 text-[14px] text-ink"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[12px] text-ink-muted">
                      Qté
                      <input
                        type="number"
                        min={1}
                        max={50}
                        aria-label={`Quantité ${index + 1}`}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(index, {
                            quantity: Math.max(
                              1,
                              Math.min(
                                50,
                                Math.floor(Number(e.target.value) || 1),
                              ),
                            ),
                          })
                        }
                        className="h-11 rounded-lg border border-line bg-paper-raised px-2 text-[14px] text-ink tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[12px] text-ink-muted">
                      Prix (€)
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        step="0.5"
                        aria-label={`Prix unitaire ${index + 1}`}
                        value={line.unitPriceCents / 100}
                        onChange={(e) =>
                          updateLine(index, {
                            unitPriceCents: Math.max(
                              0,
                              Math.min(
                                10_000_000,
                                Math.round((Number(e.target.value) || 0) * 100),
                              ),
                            ),
                          })
                        }
                        className="h-11 rounded-lg border border-line bg-paper-raised px-2 text-[14px] text-ink tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[12px] text-ink-muted">
                      Durée (min)
                      <input
                        type="number"
                        min={0}
                        max={1440}
                        step={5}
                        aria-label={`Durée ${index + 1}`}
                        value={line.unitDurationMinutes}
                        onChange={(e) =>
                          updateLine(index, {
                            unitDurationMinutes: Math.max(
                              0,
                              Math.min(
                                1440,
                                Math.floor(Number(e.target.value) || 0),
                              ),
                            ),
                          })
                        }
                        className="h-11 rounded-lg border border-line bg-paper-raised px-2 text-[14px] text-ink tabular-nums"
                      />
                    </label>
                    <div className="col-span-3 flex justify-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        onClick={() => removeLine(index)}
                        disabled={draft.lines.length <= 1}
                        aria-label={`Supprimer ligne ${index + 1}`}
                      >
                        ×
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <h2 className="text-[16px] font-semibold text-ink">
              Remise, arrhes / acompte & validité
            </h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Remise (%)
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={draft.discountPercent}
                  onChange={(e) =>
                    mutateDraft((p) => ({
                      ...p,
                      discountPercent: Math.max(
                        0,
                        Math.min(90, Number(e.target.value) || 0),
                      ),
                    }))
                  }
                  className="h-12 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink tabular-nums"
                />
              </label>
              <SelectField
                label="Type de versement"
                value={draft.depositMode}
                onChange={(e) => {
                  const nextMode = e.target.value as QuoteDepositMode;
                  mutateDraft((p) => ({
                    ...p,
                    depositMode: nextMode,
                    depositPercent:
                      nextMode === "none"
                        ? 0
                        : Math.max(5, p.depositPercent || 30),
                  }));
                }}
              >
                <option value="none">Aucun</option>
                <option value="deposit">Acompte</option>
                <option value="arrhes">Arrhes (L214-1)</option>
              </SelectField>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Pourcentage (%)
                <input
                  type="number"
                  min={5}
                  max={100}
                  disabled={draft.depositMode === "none"}
                  value={draft.depositPercent}
                  onChange={(e) =>
                    mutateDraft((p) => ({
                      ...p,
                      depositPercent: Math.max(
                        5,
                        Math.min(100, Number(e.target.value) || 30),
                      ),
                    }))
                  }
                  className="h-12 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink tabular-nums disabled:opacity-45"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Validité (jours)
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={draft.validDays}
                  onChange={(e) =>
                    mutateDraft((p) => ({
                      ...p,
                      validDays: Math.max(
                        1,
                        Math.min(60, Number(e.target.value) || 14),
                      ),
                    }))
                  }
                  className="h-12 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink tabular-nums"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
              Notes & conditions affichées sur le devis
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) =>
                  mutateDraft((p) => ({ ...p, notes: e.target.value }))
                }
                className="rounded-xl border border-line bg-paper p-3 text-[14px] text-ink"
              />
            </label>
          </section>

          <section className="liquid-card flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <h2 className="text-[16px] font-semibold text-ink">
              Tes devis enregistrés
              {quotesLoadError ? "" : ` (${quotes.length})`}
            </h2>
            {quotesLoadError ? (
              <Notice tone="error" title="Liste indisponible">
                Impossible de charger tes devis enregistrés pour le moment.
                Recharge la page dans un instant.
              </Notice>
            ) : null}
            {!quotesLoadError && quotes.length === 0 ? (
              <p className="text-[13.5px] text-ink-soft">
                Aucun devis enregistré pour le moment. Enregistre ton premier
                devis pour suivre son statut ici.
              </p>
            ) : quotes.length > 0 ? (
              <ul className="divide-y divide-line">
                {quotes.map((q) => {
                  const badge = STATUS_BADGE[q.status];
                  return (
                    <li
                      key={q.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[14.5px] font-semibold text-ink">
                            {q.draft.title}
                          </p>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-ink-soft">
                          {q.draft.clientName ? `${q.draft.clientName} · ` : ""}
                          {formatQuoteEuros(
                            q.totals.totalCents,
                            q.draft.currency,
                          )}{" "}
                          · émis le {fmtDate(q.issuedAt)}
                          {q.status === "accepted" && q.acceptedAt
                            ? ` · accepté le ${fmtDate(q.acceptedAt)}`
                            : ` · valable jusqu’au ${fmtDate(q.expiresAt)}`}
                        </p>
                      </div>
                      {q.status === "sent" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="md"
                          state={revokingId === q.id ? "loading" : "idle"}
                          loadingLabel="Retrait…"
                          onClick={() => void handleRevoke(q.id)}
                        >
                          Retirer
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        </div>

        <aside className="liquid-card sticky top-6 flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5">
          <h2 className="text-[16px] font-semibold text-ink">
            Récapitulatif en direct
          </h2>
          <dl className="flex flex-col gap-2 text-[14px]">
            <div className="flex justify-between text-ink-soft">
              <dt>Volume total</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {totals.totalPeopleOrUnits} unité(s) ·{" "}
                {formatQuoteDuration(totals.totalDurationMinutes)}
              </dd>
            </div>
            <div className="flex justify-between text-ink-soft">
              <dt>Sous-total</dt>
              <dd className="tabular-nums">
                {formatQuoteEuros(totals.subtotalCents, draft.currency)}
              </dd>
            </div>
            {totals.discountCents > 0 ? (
              <div className="flex justify-between text-success-strong">
                <dt>Remise ({draft.discountPercent} %)</dt>
                <dd className="tabular-nums">
                  −{formatQuoteEuros(totals.discountCents, draft.currency)}
                </dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-line pt-2 text-[18px] font-bold text-ink">
              <dt>Total</dt>
              <dd className="tabular-nums">
                {formatQuoteEuros(totals.totalCents, draft.currency)}
              </dd>
            </div>
            {totals.depositCents > 0 ? (
              <div className="flex justify-between text-[13.5px] font-semibold text-accent-strong">
                <dt>
                  {draft.depositMode === "arrhes" ? "Arrhes" : "Acompte"} (
                  {draft.depositPercent} %)
                </dt>
                <dd className="tabular-nums">
                  {formatQuoteEuros(totals.depositCents, draft.currency)}
                </dd>
              </div>
            ) : null}
          </dl>

          <p className="rounded-xl bg-sand p-3 text-[12px] leading-relaxed text-ink-soft">
            {depositLegalSummary(
              draft.depositMode,
              totals.depositCents,
              draft.currency,
            )}
          </p>

          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            state={createState}
            loadingLabel="Enregistrement du devis…"
            successLabel="Devis enregistré"
            onClick={() => void handleGenerate()}
          >
            Enregistrer et créer le lien privé
          </Button>

          {quoteUrl ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-paper p-3">
              <p className="text-[12px] font-semibold text-success-strong">
                Lien privé prêt pour {clientPossessive}
              </p>
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => void copyText(quoteUrl, "link")}
                >
                  {copied === "link" ? "Lien copié !" : "Copier le lien devis"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => void copyText(shareMessage, "message")}
                >
                  {copied === "message"
                    ? "Message WhatsApp / SMS copié !"
                    : "Copier le message prêt à envoyer"}
                </Button>
                <a
                  href={generatedPath ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="text-center text-[12.5px] font-semibold text-accent underline underline-offset-2"
                >
                  Ouvrir l’aperçu du devis ↗
                </a>
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
