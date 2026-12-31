"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { callAction } from "@/features/auth/client/call-action";
import type { CatalogServiceDto } from "@/features/catalog/data/catalog";
import { useClientWords } from "@/features/experience/studio/wording";

import { useCatalogActions } from "../client/catalog-actions";

export type Approval = CatalogServiceDto["approval"];

const PROMPT_MAX = 240;

/**
 * "I say yes first" for one service: its bookings become requests she
 * answers, with photos if she wants to see before saying yes. Off by default.
 */
export function ServiceApproval({
  service,
  approval,
  onSaved,
  onGone,
}: {
  service: { id: string; name: string };
  approval: Approval;
  onSaved: (approval: Approval) => void;
  onGone: () => void;
}) {
  const catalog = useCatalogActions();
  const { clients } = useClientWords();
  const [prompt, setPrompt] = useState(approval.photoPrompt ?? "");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const changed = prompt.trim() !== (approval.photoPrompt ?? "");

  async function save(next: Approval) {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const result = await callAction(() =>
      catalog.setServiceApprovalAction({
        serviceId: service.id,
        requiresApproval: next.required,
        photos: next.photos,
        photoPrompt: next.photoPrompt,
      }),
    );
    setSaving(false);
    if (result.ok) return onSaved(result.data.approval);
    if (result.error.code === "not_found") return onGone();
    setFailed(true);
  }

  const line =
    "flex min-h-11 flex-1 cursor-pointer flex-col justify-center py-1.5 text-[13.5px] font-medium text-ink-soft";
  const [ask, photos] = [`approval-${service.id}`, `photos-${service.id}`];
  return (
    <div className="flex w-full flex-col rounded-2xl bg-sand/50 px-4 py-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={ask} className={line}>
          Je valide avant de confirmer
          <span className="text-[13px] leading-snug font-normal text-ink-muted">
            {approval.required
              ? `Tes ${clients} t’envoient une demande. Le créneau est gardé 24 h au plus, le temps que tu répondes.`
              : "Sinon, le rendez-vous est confirmé tout de suite."}
          </span>
        </label>
        <Switch
          id={ask}
          checked={approval.required}
          disabled={saving}
          onChange={() =>
            void save({ ...approval, required: !approval.required })
          }
          aria-label={`Valider les demandes de ${service.name}`}
        />
      </div>

      {approval.required ? (
        <div className="flex flex-col gap-2 border-t border-line pt-1.5 pb-2 motion-safe:animate-message">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={photos} className={line}>
              Proposer d’envoyer des photos
              <span className="text-[13px] leading-snug font-normal text-ink-muted">
                4 au plus, jamais obligatoires.
              </span>
            </label>
            <Switch
              id={photos}
              checked={approval.photos}
              disabled={saving}
              onChange={() =>
                void save({ ...approval, photos: !approval.photos })
              }
              aria-label={`Proposer d’envoyer des photos pour ${service.name}`}
            />
          </div>
          {approval.photos ? (
            <form
              className="flex flex-col items-start gap-2 [&>:first-child]:w-full"
              onSubmit={(event) => {
                event.preventDefault();
                void save({ ...approval, photoPrompt: prompt.trim() });
              }}
            >
              <TextAreaField
                label="Ce que tu veux voir"
                optional
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={PROMPT_MAX}
                counterMax={PROMPT_MAX}
                readOnly={saving}
                placeholder="Par exemple : l’endroit concerné, de près et de loin."
                className="min-h-20"
              />
              {changed ? (
                <Button
                  type="submit"
                  size="md"
                  state={saving ? "loading" : "idle"}
                >
                  Enregistrer
                </Button>
              ) : null}
            </form>
          ) : null}
          <p className="text-[13px] leading-snug text-ink-muted">
            Sur une demande : pas d’acompte, de code promo ni de liste
            d’attente. Tes demandes arrivent dans « À valider ».
          </p>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="pb-2 text-[13.5px] text-danger">
          Le réglage n’a pas pu être enregistré. Réessaie.
        </p>
      ) : null}
    </div>
  );
}
