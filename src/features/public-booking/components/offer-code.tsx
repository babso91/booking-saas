"use client";

import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useHeightTween } from "@/components/ui/motion";
import { formatPrice } from "@/features/agenda/client/money";

import type { BookingFlow } from "../client/use-booking-flow";
import { linkAction } from "./booking-parts";

/** The price she pays, and what the offer takes off the usual one. */
export function ReducedPrice({
  offer,
  currency,
}: {
  offer: BookingFlow["offer"];
  currency: string;
}) {
  const { reduced, fullCents } = offer;
  if (!reduced || fullCents === null) return null;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 sm:justify-end">
      <span className="sr-only">Prix habituel : </span>
      <s className="font-normal text-ink-muted decoration-1">
        {formatPrice(fullCents, currency)}
      </s>
      <span className="sr-only">Votre prix : </span>
      <span className="text-[17px] font-semibold motion-safe:animate-message">
        {formatPrice(reduced.totalCents, currency)}
      </span>
    </span>
  );
}

/** « J’ai un code » : asked discreetly, checked by the server only. */
export function OfferCode({ flow }: { flow: BookingFlow }) {
  const { offer, isSending, pending, actions } = flow;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const shown = !offer.code && (open || offer.codeError !== null);
  useHeightTween(box, `${offer.code}:${shown}:${offer.codeError}`);
  const locked = isSending || pending !== null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!locked) actions.applyCode(value);
  }

  return (
    <div ref={box}>
      {offer.code ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px] text-ink"
        >
          <span>
            Code <b className="font-semibold">{offer.code}</b> appliqué
          </span>
          <button
            type="button"
            className={linkAction}
            disabled={locked}
            onClick={() => {
              setOpen(false);
              setValue("");
              actions.removeCode();
            }}
          >
            Retirer
          </button>
        </p>
      ) : shown ? (
        <form onSubmit={submit} className="flex items-start gap-2">
          <TextField
            label="Votre code"
            className="min-w-0 flex-1"
            value={value}
            onChange={(event) => setValue(event.target.value.toUpperCase())}
            error={offer.codeError ?? undefined}
            maxLength={32}
            autoFocus={open}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            disabled={locked}
          />
          <Button
            type="submit"
            size="md"
            variant="secondary"
            className="mt-[26px]"
            state={offer.applying ? "loading" : "idle"}
            disabled={locked || !value.trim()}
          >
            Appliquer
          </Button>
        </form>
      ) : (
        <button
          type="button"
          className={linkAction}
          disabled={locked}
          onClick={() => setOpen(true)}
        >
          J’ai un code
        </button>
      )}
    </div>
  );
}
