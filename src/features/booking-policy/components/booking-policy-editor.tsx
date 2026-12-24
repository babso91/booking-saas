"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { CrmError } from "@/features/crm/components/crm-error";
import { setBookingPolicyAction } from "../actions";
import type { BookingPolicy } from "../schemas";

const choices = [
  [null, "Non : on me contacte"],
  [0, "Oui, jusqu’au début du rendez-vous"],
  [1440, "Oui, jusqu’à 24 h avant"],
  [2880, "Oui, jusqu’à 48 h avant"],
] as const;

/** What a client may do alone, from their own space, and until when. */
export function BookingPolicyEditor({
  businessId,
  initial,
}: {
  businessId: string;
  initial: BookingPolicy;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const busy = useRef(false);
  const { cancellationLeadMinutes: cancel, rescheduleLeadMinutes: move } =
    value;

  async function save() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setDone(false);
    try {
      const result = await callAction(() =>
        setBookingPolicyAction({ businessId, ...value }),
      );
      if (!result.ok) setError(result.error);
      else {
        setSaved(result.data);
        setValue(result.data);
        setDone(true);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function change(next: Partial<BookingPolicy>) {
    setValue({ ...value, ...next });
    setDone(false);
  }

  return (
    <div className="flex justify-start">
      <Button size="md" variant="secondary" onClick={() => setOpen(true)}>
        Annuler ou déplacer en ligne
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          if (!busy.current) setOpen(false);
        }}
        title="Annuler ou déplacer en ligne"
        placement="center"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[14px] leading-relaxed text-ink-soft">
            Les personnes à qui tu as ouvert l’espace client peuvent le faire
            sans te contacter, selon le délai que tu choisis.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
            className="flex flex-col items-start gap-4"
          >
            <Lead
              label="Annuler seul"
              value={cancel}
              saved={saved.cancellationLeadMinutes}
              disabled={pending}
              onChange={(cancellationLeadMinutes) =>
                change({ cancellationLeadMinutes })
              }
            />
            <Lead
              label="Déplacer seul"
              hint="Uniquement sur tes créneaux libres : même prestation, même durée, même prix."
              value={move}
              saved={saved.rescheduleLeadMinutes}
              disabled={pending}
              onChange={(rescheduleLeadMinutes) =>
                change({ rescheduleLeadMinutes })
              }
            />
            {move !== null && cancel !== null && move < cancel ? (
              <Notice tone="warning">
                On peut déplacer plus tard qu’annuler : quelqu’un pourrait
                repousser son rendez-vous, puis l’annuler dans les temps.
              </Notice>
            ) : null}
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Ces réglages s’appliquent aux nouveaux rendez-vous. Ceux déjà
              réservés gardent leurs conditions.
            </p>
            <Button
              type="submit"
              state={pending ? "loading" : "idle"}
              disabled={
                cancel === saved.cancellationLeadMinutes &&
                move === saved.rescheduleLeadMinutes
              }
            >
              Enregistrer
            </Button>
          </form>
          {error ? (
            <CrmError error={error}>
              Le réglage n’a pas pu être enregistré. Vérifie la connexion puis
              réessaie.
            </CrmError>
          ) : null}
          {done ? (
            <Notice tone="success">
              Enregistré pour les nouveaux rendez-vous.
            </Notice>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}

function Lead({
  label,
  hint,
  value,
  saved,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  saved: number | null;
  disabled: boolean;
  onChange: (minutes: number | null) => void;
}) {
  const id = useId();
  // Set another way (support, an import): offered as it is.
  const custom = choices.every(([minutes]) => minutes !== saved);
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={id} className="text-[14px] font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={String(value)}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={({ target }) =>
          onChange(target.value === "null" ? null : Number(target.value))
        }
        className="min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-[16px] text-ink"
      >
        {custom ? (
          <option value={String(saved)}>Oui, jusqu’à {saved} min avant</option>
        ) : null}
        {choices.map(([minutes, text]) => (
          <option key={text} value={String(minutes)}>
            {text}
          </option>
        ))}
      </select>
      {hint ? (
        <p
          id={`${id}-hint`}
          className="text-[13px] leading-relaxed text-ink-muted"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
