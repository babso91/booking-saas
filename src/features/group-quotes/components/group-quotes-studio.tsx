"use client";

import { useMemo, useState, useTransition } from "react";

import { createSignedQuoteLinkAction } from "../actions";
import {
  CRAFT_QUOTE_PRESETS,
  buildQuoteShareMessage,
  computeGroupQuoteTotals,
  depositLegalSummary,
  formatQuoteDuration,
  formatQuoteEuros,
  type GroupQuoteDraft,
  type QuoteDepositMode,
  type QuoteLineItem,
} from "../model";

type Props = {
  businessName: string;
  businessSlug: string;
};

function makeLine(index: number): QuoteLineItem {
  return {
    id: `line-${Date.now()}-${index}`,
    label: "",
    quantity: 1,
    unitPriceCents: 5000,
    unitDurationMinutes: 45,
  };
}

export function GroupQuotesStudio({ businessName }: Props) {
  const defaultPreset = CRAFT_QUOTE_PRESETS[0]!;
  const [draft, setDraft] = useState<GroupQuoteDraft>({
    ...defaultPreset.draft,
    clientName: "",
    eventDate: "",
  });
  const [generatedPath, setGeneratedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const [pending, startTransition] = useTransition();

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

  function applyPreset(presetId: string) {
    const found = CRAFT_QUOTE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setDraft((prev) => ({
      ...found.draft,
      lines: found.draft.lines.map((l) => ({ ...l })),
      clientName: prev.clientName,
      eventDate: prev.eventDate,
    }));
    setGeneratedPath(null);
    setError(null);
  }

  function updateLine(index: number, patch: Partial<QuoteLineItem>) {
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((line, i) =>
        i === index ? { ...line, ...patch } : line,
      ),
    }));
    setGeneratedPath(null);
  }

  function removeLine(index: number) {
    setDraft((prev) => ({
      ...prev,
      lines:
        prev.lines.length > 1
          ? prev.lines.filter((_, i) => i !== index)
          : prev.lines,
    }));
    setGeneratedPath(null);
  }

  function addLine() {
    setDraft((prev) => ({
      ...prev,
      lines: [...prev.lines, makeLine(prev.lines.length + 1)],
    }));
    setGeneratedPath(null);
  }

  function handleGenerate() {
    setError(null);
    const cleanedLines = draft.lines.filter((l) => l.label.trim().length > 0);
    if (cleanedLines.length === 0) {
      setError("Ajoutez au moins une ligne de prestation avec un intitulé.");
      return;
    }
    startTransition(async () => {
      const result = await createSignedQuoteLinkAction({
        ...draft,
        lines: cleanedLines,
      });
      if (!result.ok) {
        setError(result.error.message || "Impossible de créer le lien devis.");
        return;
      }
      setGeneratedPath(result.data.path);
    });
  }

  async function copyText(kind: "link" | "message", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2200);
    } catch {
      setError("Copie impossible sur ce navigateur.");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Devis & groupes · Multi-prestations
        </p>
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">
          Composer un devis multi-personnes ou sur-mesure
        </h1>
        <p className="max-w-2xl text-[14.5px] text-ink-soft">
          Combinez plusieurs prestations, personnes, animaux ou séances en un
          seul lien sécurisé avec durée totale, arrhes ou acompte calculés
          automatiquement.
        </p>
      </header>

      <section
        aria-label="Modèles par métier"
        className="flex flex-col gap-2.5"
      >
        <p className="text-[12.5px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
          Modèles rapides en 1 clic
        </p>
        <div className="flex flex-wrap gap-2">
          {CRAFT_QUOTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="rounded-xl border border-line bg-paper-raised px-3.5 py-2 text-left text-[13px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-sand"
            >
              <span className="block text-[11px] font-semibold text-accent uppercase">
                {preset.craft}
              </span>
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex flex-col gap-5">
          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <h2 className="text-[16px] font-semibold text-ink">
              Informations du projet
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Titre du devis
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, title: e.target.value }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Nom du client / de la cliente
                <input
                  type="text"
                  placeholder="Ex. Camille Laurent"
                  value={draft.clientName}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, clientName: e.target.value }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Date souhaitée (facultatif)
                <input
                  type="date"
                  value={draft.eventDate}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, eventDate: e.target.value }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Lieu / précision de déplacement
                <input
                  type="text"
                  value={draft.locationNote}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, locationNote: e.target.value }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
            </div>
          </section>

          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-ink">
                Prestations, personnes ou séances ({draft.lines.length})
              </h2>
              <button
                type="button"
                onClick={addLine}
                className="rounded-xl bg-accent-soft px-3 py-1.5 text-[13px] font-semibold text-accent-strong hover:opacity-90"
              >
                + Ajouter une ligne
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {draft.lines.map((line, index) => (
                <div
                  key={line.id}
                  className="grid gap-2.5 rounded-xl border border-line bg-paper p-3 sm:grid-cols-[minmax(0,1fr)_82px_96px_96px_auto]"
                >
                  <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                    Prestation
                    <input
                      type="text"
                      aria-label={`Prestation ligne ${index + 1}`}
                      placeholder="Ex. Maquillage invitée"
                      value={line.label}
                      onChange={(e) =>
                        updateLine(index, { label: e.target.value })
                      }
                      className="h-10 rounded-lg border border-line bg-paper-raised px-2.5 text-[14px] text-ink"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                    Qté / Pers.
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(index, {
                          quantity: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="h-10 rounded-lg border border-line bg-paper-raised px-2.5 text-[14px] text-ink tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                    Prix unit. (€)
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={line.unitPriceCents / 100}
                      onChange={(e) =>
                        updateLine(index, {
                          unitPriceCents: Math.max(
                            0,
                            Math.round((Number(e.target.value) || 0) * 100),
                          ),
                        })
                      }
                      className="h-10 rounded-lg border border-line bg-paper-raised px-2.5 text-[14px] text-ink tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[12px] text-ink-soft">
                    Durée (min)
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={line.unitDurationMinutes}
                      onChange={(e) =>
                        updateLine(index, {
                          unitDurationMinutes: Math.max(
                            0,
                            Math.round(Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-10 rounded-lg border border-line bg-paper-raised px-2.5 text-[14px] text-ink tabular-nums"
                    />
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => removeLine(index)}
                      disabled={draft.lines.length <= 1}
                      aria-label={`Supprimer la ligne ${index + 1}`}
                      className="h-10 rounded-lg border border-line px-2.5 text-[13px] font-semibold text-ink-soft hover:bg-sand disabled:opacity-40"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <h2 className="text-[16px] font-semibold text-ink">
              Garantie, remise & conditions
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Type de garantie
                <select
                  value={draft.depositMode}
                  onChange={(e) => {
                    setDraft((p) => ({
                      ...p,
                      depositMode: e.target.value as QuoteDepositMode,
                    }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink"
                >
                  <option value="arrhes">Arrhes (L214-1)</option>
                  <option value="deposit">Acompte ferme</option>
                  <option value="none">Sans acompte</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Pourcentage (%)
                <input
                  type="number"
                  min={5}
                  max={100}
                  disabled={draft.depositMode === "none"}
                  value={draft.depositPercent}
                  onChange={(e) => {
                    setDraft((p) => ({
                      ...p,
                      depositPercent: Math.max(
                        5,
                        Math.min(100, Number(e.target.value) || 30),
                      ),
                    }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink tabular-nums disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Remise groupe (%)
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={draft.discountPercent}
                  onChange={(e) => {
                    setDraft((p) => ({
                      ...p,
                      discountPercent: Math.max(
                        0,
                        Math.min(90, Number(e.target.value) || 0),
                      ),
                    }));
                    setGeneratedPath(null);
                  }}
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink tabular-nums"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
              Notes & conditions affichées sur le devis
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => {
                  setDraft((p) => ({ ...p, notes: e.target.value }));
                  setGeneratedPath(null);
                }}
                className="rounded-xl border border-line bg-paper p-3 text-[14px] text-ink"
              />
            </label>
          </section>
        </div>

        <aside className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5 lg:sticky lg:top-4">
          <p className="text-[12px] font-semibold tracking-[0.12em] text-accent uppercase">
            Récapitulatif en direct
          </p>
          <div className="flex flex-col gap-2 text-[14px]">
            <div className="flex justify-between text-ink-soft">
              <span>Unités / personnes</span>
              <span className="font-semibold text-ink tabular-nums">
                {totals.totalPeopleOrUnits}
              </span>
            </div>
            <div className="flex justify-between text-ink-soft">
              <span>Durée cumulée</span>
              <span className="font-semibold text-ink tabular-nums">
                {formatQuoteDuration(totals.totalDurationMinutes)}
              </span>
            </div>
            <div className="flex justify-between text-ink-soft">
              <span>Sous-total</span>
              <span className="tabular-nums">
                {formatQuoteEuros(totals.subtotalCents, draft.currency)}
              </span>
            </div>
            {totals.discountCents > 0 ? (
              <div className="flex justify-between text-success-strong">
                <span>Remise ({draft.discountPercent} %)</span>
                <span className="tabular-nums">
                  −{formatQuoteEuros(totals.discountCents, draft.currency)}
                </span>
              </div>
            ) : null}
            <div className="mt-1 flex justify-between border-t border-line pt-2 text-[17px] font-bold text-ink">
              <span>Total devis</span>
              <span className="tabular-nums">
                {formatQuoteEuros(totals.totalCents, draft.currency)}
              </span>
            </div>
            {totals.depositCents > 0 ? (
              <div className="flex justify-between text-[13.5px] font-semibold text-accent-strong">
                <span>
                  {draft.depositMode === "arrhes" ? "Arrhes" : "Acompte"} (
                  {draft.depositPercent} %)
                </span>
                <span className="tabular-nums">
                  {formatQuoteEuros(totals.depositCents, draft.currency)}
                </span>
              </div>
            ) : null}
          </div>

          <p className="rounded-xl bg-sand p-3 text-[12.5px] leading-relaxed text-ink-soft">
            {depositLegalSummary(
              draft.depositMode,
              totals.depositCents,
              draft.currency,
            )}
          </p>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger-strong"
            >
              {error}
            </p>
          ) : null}

          <button
            type="button"
            disabled={pending}
            onClick={handleGenerate}
            className="h-12 w-full rounded-xl bg-signature px-4 text-[14.5px] font-semibold text-on-signature transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {pending
              ? "Création du lien sécurisé…"
              : "Générer le lien devis client"}
          </button>

          {quoteUrl ? (
            <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-3">
              <p className="text-[12px] font-semibold text-success-strong">
                Devis signé prêt à partager (valable {draft.validDays} jours)
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyText("link", quoteUrl)}
                  className="flex-1 rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] font-semibold text-accent-strong"
                >
                  {copied === "link" ? "Lien copié ✓" : "Copier le lien"}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText("message", shareMessage)}
                  className="flex-1 rounded-lg border border-line bg-paper-raised px-3 py-2 text-[12.5px] font-semibold text-ink"
                >
                  {copied === "message" ? "Message copié ✓" : "Copier message"}
                </button>
              </div>
              <a
                href={generatedPath ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-center text-[12.5px] font-medium text-accent underline underline-offset-2"
              >
                Ouvrir l’aperçu client
              </a>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
