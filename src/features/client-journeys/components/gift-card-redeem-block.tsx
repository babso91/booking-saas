"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";

import {
  formatEuroCents,
  isValidGiftCardCode,
  normalizeGiftCardCode,
} from "../model";

export type GiftCardRedeemBlockProps = {
  appliedCode: string | null;
  appliedAmountCents: number;
  currency?: string;
  onApply: (
    code: string,
  ) => Promise<
    { ok: true; appliedCents: number } | { ok: false; message: string }
  >;
  onClear: () => void;
};

/**
 * Collapsible gift-card code input for /b/[slug] (#192).
 * Adapts to every Higani universe via semantic tokens.
 */
export function GiftCardRedeemBlock({
  appliedCode,
  appliedAmountCents,
  currency = "EUR",
  onApply,
  onClear,
}: GiftCardRedeemBlockProps) {
  const [open, setOpen] = useState(Boolean(appliedCode));
  const [rawCode, setRawCode] = useState(appliedCode ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    const normalized = normalizeGiftCardCode(rawCode);
    if (!isValidGiftCardCode(normalized)) {
      setError("Format attendu : HIG-XXXX-XXXX.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onApply(normalized);
      if (!res.ok) {
        setError(res.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open && !appliedCode) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-[13.5px] font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
      >
        Vous avez une carte cadeau ?
      </button>
    );
  }

  return (
    <section
      aria-label="Carte cadeau"
      className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4 [--line-strong:var(--ink-soft)] [--line:var(--ink-muted)]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13.5px] font-semibold text-ink">Carte cadeau</p>
        {appliedCode ? (
          <button
            type="button"
            onClick={() => {
              onClear();
              setRawCode("");
              setError(null);
            }}
            className="text-[12.5px] font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            Retirer
          </button>
        ) : null}
      </div>

      {appliedCode ? (
        <div className="flex items-center justify-between rounded-xl border border-line bg-success-soft px-3 py-2 text-[13.5px] text-success">
          <span className="font-mono font-semibold">{appliedCode}</span>
          <span className="font-semibold">
            −{formatEuroCents(appliedAmountCents, currency)}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="flex-1">
            <TextField
              label="Code carte cadeau"
              name="giftCardCode"
              placeholder="HIG-AB12-CD34"
              value={rawCode}
              error={error ?? undefined}
              onChange={(e) => {
                setRawCode(e.target.value.toUpperCase());
                setError(null);
              }}
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={busy}
            onClick={() => void handleSubmit()}
          >
            {busy ? "Vérification…" : "Appliquer"}
          </Button>
        </div>
      )}
    </section>
  );
}
