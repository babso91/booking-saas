"use client";

import { useEffect, useRef, useState } from "react";

import { postOfferQuote, type OfferQuote } from "./api";

// Offers and codes (docs/OFFER_QUOTE_CONTRACT.md), read once her slot is
// chosen: the price is always the server's, for this slot and these answers.
// A reduced price shown is the one booked, or nothing is (quote_changed,
// promotion_exhausted): never the full price silently.

export type OfferTarget = {
  serviceId: string;
  optionChoiceIds: string[];
  startsAt: string;
};

/** `?code=NOEL`: the link a professional shares with a code in it. */
export const CODE_LINK_PARAM = "code";

/** A quote lasts 10 minutes and shortens the time left to pay by its age. */
const REFRESH_MS = 4 * 60_000;

function codeFromLink() {
  if (typeof window === "undefined") return null;
  const code = new URLSearchParams(window.location.search).get(CODE_LINK_PARAM);
  return code && /^[A-Za-z0-9_-]{3,32}$/.test(code) ? code.toUpperCase() : null;
}

export function useOffer({
  slug,
  target,
  frozen,
  onSlotGone,
  onChanged,
}: {
  slug: string;
  /** What she is reviewing; null before that, or in a preview. */
  target: OfferTarget | null;
  /** Sent, or held to pay: that quote stays the one agreed to. */
  frozen: boolean;
  onSlotGone: () => void;
  /** Read again while she was looking, and the price is another. */
  onChanged: () => void;
}) {
  const key = target ? JSON.stringify(target) : null;
  const [read, setRead] = useState<{
    key: string;
    quote: OfferQuote | null;
  } | null>(null);
  const [code, setCode] = useState(codeFromLink);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const turns = useRef(0);
  const known = read !== null && read.key === key ? read : null;

  async function ask(coupon: string | null) {
    if (!target || !key) return;
    const turn = (turns.current += 1);
    const before = known;
    const result = await postOfferQuote(slug, {
      ...target,
      ...(coupon ? { coupon } : {}),
    });
    setApplying(false);
    // Another slot, another code, or the page left: a late answer is nothing.
    if (turn !== turns.current) return;
    if (result.ok) {
      const quote = result.data.discountCents > 0 ? result.data : null;
      setCode(coupon);
      if (coupon) setCodeError(null);
      setRead({ key, quote });
      if (
        before &&
        coupon === code &&
        before.quote?.totalCents !== quote?.totalCents
      )
        onChanged();
      return;
    }
    switch (result.error.code) {
      case "slot_unavailable":
        return onSlotGone();
      case "coupon_refused":
        setCodeError(
          `Le code ${coupon} ne peut pas être utilisé pour cette réservation.`,
        );
        break;
      case "rate_limited":
        setCodeError(
          "Trop d’essais. Réessayez dans une heure, ou réservez sans code.",
        );
        break;
      default:
        // No offer read: the full price stays shown, and is what is booked.
        if (!coupon) return known ? undefined : setRead({ key, quote: null });
        setCodeError("Ce code n’a pas pu être vérifié. Réessayez.");
    }
    // The code in use is not any longer: the price is read again without it.
    if (coupon === code) {
      setCode(null);
      setRead(null);
    }
  }

  useEffect(
    () => () => {
      turns.current += 1;
    },
    [key],
  );

  const reading = key !== null && !frozen && known === null;
  useEffect(() => {
    if (!reading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set once the server answered.
    void ask(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- its key and code cover it
  }, [reading, key, code]);

  const quoteRef = known?.quote?.quoteRef ?? null;
  useEffect(() => {
    if (!quoteRef || frozen) return;
    const timer = setTimeout(() => void ask(code), REFRESH_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one timer per quote
  }, [quoteRef, frozen]);

  return {
    /** The reduced price for this slot, or null: the usual one. */
    quote: known?.quote ?? null,
    /** Not known yet: nothing is confirmed on a price that may go down. */
    reading,
    code: known?.quote?.discountSource === "code" ? code : null,
    codeError,
    applying,
    applyCode(value: string) {
      const typed = value.trim().toUpperCase();
      if (frozen || applying || !typed) return;
      setCodeError(null);
      setApplying(true);
      void ask(typed);
    },
    removeCode() {
      if (frozen) return;
      setCode(null);
      setCodeError(null);
      setRead(null);
    },
    /** The server refused this price: read again before it is shown. */
    drop() {
      turns.current += 1;
      setRead(null);
    },
  };
}
