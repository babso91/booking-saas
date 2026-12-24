"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { CrmError } from "@/features/crm/components/crm-error";
import { setRequireClientPhoneAction } from "../actions";

/** Whether the online booking form asks for a phone number, or only offers it. */
export function ClientPhoneEditor({ initial }: { initial: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const busy = useRef(false);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setDone(false);
    try {
      const result = await callAction(() =>
        setRequireClientPhoneAction({ required: !saved }),
      );
      if (!result.ok) setError(result.error);
      else {
        setSaved(result.data.required);
        setDone(true);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div className="flex justify-start">
      <Button size="md" variant="secondary" onClick={() => setOpen(true)}>
        Téléphone à la réservation
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          if (!busy.current) setOpen(false);
        }}
        title="Téléphone à la réservation"
        placement="center"
      >
        <div className="flex flex-col gap-4">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span id={id} className="text-[15px] font-semibold text-ink">
                Demander le numéro
              </span>
              <span
                id={`${id}-text`}
                className="text-[13.5px] leading-snug text-ink-muted"
              >
                Sans numéro, on ne peut pas réserver en ligne.
              </span>
            </span>
            <Switch
              aria-labelledby={id}
              aria-describedby={`${id}-text`}
              // Moves at once; goes back if the server refuses.
              checked={saved !== pending}
              disabled={pending}
              onChange={() => void toggle()}
            />
          </label>
          <p className="text-[13px] leading-relaxed text-ink-muted">
            Désactivé, le champ reste visible mais facultatif. Les rendez-vous
            que tu ajoutes toi-même ne sont pas concernés.
          </p>
          {error ? (
            <CrmError error={error}>
              Le réglage n’a pas pu être enregistré. Vérifie la connexion puis
              réessaie.
            </CrmError>
          ) : null}
          {done ? (
            <Notice tone="success">
              {saved
                ? "Le numéro est maintenant demandé en ligne."
                : "Le numéro est de nouveau facultatif."}
            </Notice>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
