"use client";

import { useEffect, useState, useTransition } from "react";

import {
  createFormTemplateAction,
  listFormTemplatesAction,
  publishFormTemplateAction,
  saveFormDraftAction,
} from "../actions/forms";
import { CRAFT_FORM_PRESETS } from "../craft-presets";
import type {
  FormDraft,
  FormFieldDto,
  FormFieldType,
  FormTemplateDto,
} from "../types";
import { SignaturePad } from "./signature-pad";

function newUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

function makeField(index: number): FormFieldDto {
  return {
    id: `q_${Date.now()}_${index}`,
    type: "short_text",
    label: "",
    required: true,
    help: null,
    showIf: null,
  };
}

export function FormsStudio({ businessName }: { businessName: string }) {
  const [templates, setTemplates] = useState<FormTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FormDraft>(CRAFT_FORM_PRESETS[0]!.draft);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSignPreview, setShowSignPreview] = useState(false);
  const [pending, startTransition] = useTransition();

  async function reload(selectTemplateId?: string) {
    const res = await listFormTemplatesAction();
    if (!res.ok) {
      setError(res.error.message || "Impossible de charger vos fiches.");
      setLoading(false);
      return;
    }
    setTemplates(res.data);
    setLoading(false);
    const target = selectTemplateId
      ? res.data.find((t) => t.templateId === selectTemplateId)
      : res.data[0];
    if (target) {
      setSelectedId(target.templateId);
      setDraft(target.draft);
    }
  }

  useEffect(() => {
    let active = true;
    void listFormTemplatesAction().then((res) => {
      if (!active) return;
      if (res.ok) {
        setTemplates(res.data);
        if (res.data[0]) {
          setSelectedId(res.data[0].templateId);
          setDraft(res.data[0].draft);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeTemplate =
    templates.find((t) => t.templateId === selectedId) ?? null;

  function installPreset(presetId: string) {
    const preset = CRAFT_FORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setError(null);
    setStatusMessage(null);
    startTransition(async () => {
      const created = await createFormTemplateAction({
        requestId: newUuid(),
        draft: preset.draft,
      });
      if (!created.ok) {
        setError(created.error.message || "Création impossible.");
        return;
      }
      setStatusMessage(
        `Modèle « ${preset.draft.title} » ajouté. Vous pouvez l’ajuster ou le publier.`,
      );
      await reload(created.data.templateId);
    });
  }

  function handleSaveDraft() {
    if (!activeTemplate) return;
    setError(null);
    setStatusMessage(null);
    startTransition(async () => {
      const res = await saveFormDraftAction({
        templateId: activeTemplate.templateId,
        expectedDraftVersion: activeTemplate.draftVersion,
        requestId: newUuid(),
        draft,
      });
      if (!res.ok) {
        setError(res.error.message || "Enregistrement impossible.");
        return;
      }
      setStatusMessage("Brouillon enregistré.");
      await reload(activeTemplate.templateId);
    });
  }

  function handlePublish() {
    if (!activeTemplate) return;
    setError(null);
    setStatusMessage(null);
    startTransition(async () => {
      const saved = await saveFormDraftAction({
        templateId: activeTemplate.templateId,
        expectedDraftVersion: activeTemplate.draftVersion,
        requestId: newUuid(),
        draft,
      });
      if (!saved.ok) {
        setError(saved.error.message || "Enregistrement préalable impossible.");
        return;
      }
      const published = await publishFormTemplateAction({
        templateId: activeTemplate.templateId,
        expectedDraftVersion: saved.data.draftVersion,
        requestId: newUuid(),
      });
      if (!published.ok) {
        setError(published.error.message || "Publication impossible.");
        return;
      }
      setStatusMessage(
        `Version publiée (${published.data.published.length}) — prête à être envoyée avant chaque rendez-vous.`,
      );
      await reload(activeTemplate.templateId);
    });
  }

  function updateField(index: number, patch: Partial<FormFieldDto>) {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    }));
  }

  function removeField(index: number) {
    setDraft((prev) => ({
      ...prev,
      fields:
        prev.fields.length > 1
          ? prev.fields.filter((_, i) => i !== index)
          : prev.fields,
    }));
  }

  function addField() {
    setDraft((prev) => ({
      ...prev,
      fields: [...prev.fields, makeField(prev.fields.length + 1)],
    }));
  }

  const attestationField = draft.fields.find((f) => f.type === "attestation");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Fiches pré-RDV & décharges · {businessName}
        </p>
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">
          Fiches métier & décharges signées au doigt
        </h1>
        <p className="max-w-2xl text-[14.5px] text-ink-soft">
          Installez en 1 clic une fiche adaptée à votre métier (coloration,
          tatouage, bilan massage, fiche animal, check-in véhicule) et faites
          signer les attestations avant le rendez-vous ou sur place.
        </p>
      </header>

      <section
        aria-label="Modèles métier en 1 clic"
        className="flex flex-col gap-2.5"
      >
        <p className="text-[12.5px] font-semibold tracking-[0.08em] text-ink-muted uppercase">
          Installer un modèle métier en 1 clic
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {CRAFT_FORM_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={pending}
              onClick={() => installPreset(preset.id)}
              className="liquid-card flex flex-col gap-1 rounded-2xl border border-line bg-paper-raised p-3.5 text-left transition-colors hover:border-line-strong hover:bg-sand disabled:opacity-50"
            >
              <span className="text-[11px] font-semibold text-accent uppercase">
                {preset.craft} · {preset.badge}
              </span>
              <span className="text-[14px] font-semibold text-ink">
                {preset.draft.title}
              </span>
              <span className="text-[12px] text-ink-soft">
                {preset.draft.fields.length} question(s) prêtes à publier
              </span>
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-medium text-danger-strong"
        >
          {error}
        </p>
      ) : null}

      {statusMessage ? (
        <p className="rounded-xl bg-success-soft px-4 py-3 text-[13.5px] font-medium text-success-strong">
          {statusMessage}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <aside className="liquid-card flex flex-col gap-2.5 rounded-2xl border border-line bg-paper-raised p-4">
          <h2 className="text-[14px] font-semibold text-ink">
            Vos fiches ({templates.length})
          </h2>
          {loading ? (
            <p className="text-[13px] text-ink-muted">Chargement…</p>
          ) : templates.length === 0 ? (
            <p className="text-[13px] text-ink-soft">
              Aucune fiche encore créée. Choisissez un modèle métier ci-dessus
              pour démarrer en 5 secondes.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {templates.map((tpl) => {
                const isSelected = tpl.templateId === selectedId;
                return (
                  <li key={tpl.templateId}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(tpl.templateId);
                        setDraft(tpl.draft);
                        setStatusMessage(null);
                      }}
                      className={`w-full rounded-xl px-3 py-2.5 text-left text-[13.5px] transition-colors ${
                        isSelected
                          ? "bg-accent-soft font-semibold text-accent-strong"
                          : "bg-paper text-ink hover:bg-sand"
                      }`}
                    >
                      <span className="block truncate">{tpl.draft.title}</span>
                      <span className="text-[11.5px] text-ink-muted">
                        {tpl.published.length > 0
                          ? `Publiée (v${tpl.published.length})`
                          : "Brouillon"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="flex flex-col gap-5">
          <section className="liquid-card flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-ink">
                {activeTemplate
                  ? "Modifier la fiche sélectionnée"
                  : "Aperçu du modèle"}
              </h2>
              <button
                type="button"
                onClick={() => setShowSignPreview((v) => !v)}
                className="rounded-xl border border-line bg-paper px-3 py-1.5 text-[13px] font-semibold text-ink hover:bg-sand"
              >
                {showSignPreview
                  ? "Masquer la signature sur place"
                  : "Tester la signature au doigt"}
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Titre visible par le client
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, title: e.target.value }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14.5px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
                Message d’introduction
                <textarea
                  rows={2}
                  value={draft.intro}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, intro: e.target.value }))
                  }
                  className="rounded-xl border border-line bg-paper p-3 text-[14px] text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Validation des réponses
                <select
                  value={draft.review}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      review: e.target.value as FormDraft["review"],
                    }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink"
                >
                  <option value="professional">
                    Relecture par le pro avant le RDV
                  </option>
                  <option value="none">Enregistré automatiquement</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
                Fréquence demandée
                <select
                  value={draft.frequency.kind}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      frequency:
                        e.target.value === "every_appointment"
                          ? { kind: "every_appointment" }
                          : { kind: "reuse_completed_for_days", days: 90 },
                    }))
                  }
                  className="h-11 rounded-xl border border-line bg-paper px-3 text-[14px] text-ink"
                >
                  <option value="every_appointment">
                    À chaque rendez-vous
                  </option>
                  <option value="reuse_completed_for_days">
                    Valable 90 jours (réutilisée)
                  </option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-ink">
                  Questions ({draft.fields.length})
                </h3>
                <button
                  type="button"
                  onClick={addField}
                  className="rounded-xl bg-accent-soft px-3 py-1.5 text-[12.5px] font-semibold text-accent-strong"
                >
                  + Ajouter une question
                </button>
              </div>
              {draft.fields.map((field, index) => (
                <div
                  key={field.id}
                  className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_165px_auto]">
                    <input
                      type="text"
                      aria-label={`Intitulé question ${index + 1}`}
                      placeholder="Ex. Avez-vous des allergies ?"
                      value={field.label}
                      onChange={(e) =>
                        updateField(index, { label: e.target.value })
                      }
                      className="h-10 rounded-lg border border-line bg-paper-raised px-3 text-[14px] text-ink"
                    />
                    <select
                      aria-label={`Type question ${index + 1}`}
                      value={field.type}
                      onChange={(e) => {
                        const nextType = e.target.value as FormFieldType;
                        updateField(index, {
                          type: nextType,
                          attestationText:
                            nextType === "attestation"
                              ? (field.attestationText ??
                                "Je confirme l’exactitude des informations transmises.")
                              : undefined,
                          options:
                            nextType === "single_choice"
                              ? (field.options ?? [
                                  { id: "opt1", label: "Option 1" },
                                  { id: "opt2", label: "Option 2" },
                                ])
                              : undefined,
                        });
                      }}
                      className="h-10 rounded-lg border border-line bg-paper-raised px-2.5 text-[13px] text-ink"
                    >
                      <option value="short_text">Texte libre</option>
                      <option value="single_choice">Choix unique</option>
                      <option value="boolean">Oui / Non</option>
                      <option value="attestation">Attestation signée</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeField(index)}
                      disabled={draft.fields.length <= 1}
                      aria-label={`Supprimer question ${index + 1}`}
                      className="h-10 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-soft hover:bg-sand disabled:opacity-40"
                    >
                      ×
                    </button>
                  </div>
                  {field.type === "attestation" ? (
                    <textarea
                      rows={2}
                      aria-label={`Texte d’attestation ${index + 1}`}
                      value={field.attestationText ?? ""}
                      onChange={(e) =>
                        updateField(index, { attestationText: e.target.value })
                      }
                      className="rounded-lg border border-line bg-paper-raised p-2.5 text-[13px] text-ink"
                    />
                  ) : null}
                </div>
              ))}
            </div>

            {activeTemplate ? (
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleSaveDraft}
                  className="h-11 rounded-xl border border-line bg-paper px-4 text-[14px] font-semibold text-ink hover:bg-sand disabled:opacity-50"
                >
                  Enregistrer le brouillon
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={handlePublish}
                  className="h-11 rounded-xl bg-signature px-5 text-[14px] font-semibold text-on-signature hover:opacity-95 disabled:opacity-50"
                >
                  Publier cette fiche
                </button>
              </div>
            ) : null}
          </section>

          {showSignPreview ? (
            <section className="liquid-card flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5">
              <h2 className="text-[16px] font-semibold text-ink">
                Signature manuscrite sur place (tablette ou téléphone)
              </h2>
              <SignaturePad
                attestationText={
                  attestationField?.attestationText ??
                  "Je confirme avoir pris connaissance des informations et autorise la réalisation de la prestation."
                }
              />
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
