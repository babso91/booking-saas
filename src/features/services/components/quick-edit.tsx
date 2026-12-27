"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction } from "@/features/auth/client/call-action";

import { useCatalogActions } from "../client/catalog-actions";
import {
  checkService,
  draftFromService,
  durationLabel,
  rebaseServiceDraft,
  serviceChanges,
  serviceFieldErrors,
  type ServiceDraft,
  type ServiceView,
} from "../client/service-form";
import type { CurrentService } from "./service-sheet";

/**
 * Higani point 42: a service's duration and price, changed on its row. Same
 * rules and same write as its form: only what changed, on the version she
 * read; changed elsewhere, nothing is replaced until she saves again.
 */
export function QuickEdit({
  service,
  currency,
  readCurrent,
  onSaved,
  onGone,
  onClose,
}: {
  service: ServiceView;
  currency: string;
  readCurrent: () => Promise<CurrentService>;
  onSaved: (service: ServiceView) => void;
  onGone: () => void;
  onClose: () => void;
}) {
  const catalog = useCatalogActions();
  const [base, setBase] = useState(service);
  const [draft, setDraft] = useState(() => draftFromService(service));
  const [errors, setErrors] = useState<Partial<ServiceDraft>>({});
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    first.current?.select();
  }, []);

  function type(field: "duration" | "price", value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function save() {
    if (saving) return;
    const checked = checkService(draft);
    if (!checked.ok) return setErrors(checked.errors);
    const changes = serviceChanges(base, checked.command);
    if (Object.keys(changes).length === 0) return onClose();
    setSaving(true);
    setFailure("");
    const result = await callAction(() =>
      catalog.updateServiceAction({
        serviceId: base.id,
        expectedVersion: base.version,
        changes,
      }),
    );
    if (result.ok) return onSaved(result.data);
    if (result.error.code === "not_found") return onGone();
    if (result.error.code === "stale_service") {
      const current = await readCurrent();
      setSaving(false);
      if (current.status === "gone") return onGone();
      if (current.status === "error")
        return setFailure(
          "Cette prestation a changé ailleurs, et n’a pas pu être relue. Rien n’a été remplacé : réessaie.",
        );
      const latest = current.service;
      setDraft(rebaseServiceDraft(base, latest, draft));
      setBase(latest);
      return setFailure(
        `Cette prestation a changé ailleurs : ${durationLabel(latest.durationMinutes)} · ${formatPrice(latest.priceCents, currency)}. Rien n’a été remplacé : enregistre à nouveau pour garder tes valeurs.`,
      );
    }
    setSaving(false);
    const refused = serviceFieldErrors(result.error.fieldErrors);
    setErrors(refused);
    if (!refused.duration && !refused.price)
      setFailure(
        "Le changement n’a pas pu être enregistré. Tes valeurs sont gardées : réessaie.",
      );
  }

  return (
    <form
      aria-label={`Durée et prix de ${service.name}`}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) onClose();
      }}
      className="flex flex-col gap-3 motion-safe:animate-message"
    >
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          ref={first}
          label="Durée"
          value={draft.duration}
          onChange={(event) => type("duration", event.target.value)}
          error={errors.duration}
          readOnly={saving}
          inputMode="numeric"
          autoComplete="off"
          trailing={
            <span className="pr-3 text-[15px] text-ink-muted">min</span>
          }
        />
        <TextField
          label={`Prix (${currency})`}
          value={draft.price}
          onChange={(event) => type("price", event.target.value)}
          error={errors.price}
          readOnly={saving}
          inputMode="decimal"
          autoComplete="off"
        />
      </div>
      <p className="text-[13px] text-ink-muted">
        Les rendez-vous déjà pris gardent leur durée et leur prix.
      </p>
      {failure ? (
        <p role="alert" className="text-[13.5px] text-danger">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="md" state={saving ? "loading" : "idle"}>
          Enregistrer
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={onClose}
          disabled={saving}
        >
          Annuler
        </Button>
      </div>
    </form>
  );
}
