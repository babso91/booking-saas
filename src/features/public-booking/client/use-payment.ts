"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import {
  requestKeyFor,
  type RequestKey,
} from "@/features/agenda/client/request-id";

import {
  postCheckout,
  postCheckoutRelease,
  postCheckoutStatus,
  type BookingError,
  type Checkout,
} from "./api";
import type { CardFields } from "./card-fields";
import {
  readHeldPayment,
  writeHeldPayment,
  type HeldPayment,
} from "./held-payment";

// Paying to book (docs/CLIENT_PAYMENTS_CONNECT.md), as state and actions:
//
// - Opening a checkout holds the slot a few minutes; it books and takes
//   nothing. The same content reuses its request id, so the same checkout.
// - Only the server's `confirmed` is an appointment: neither the card
//   form's answer nor a return from her bank is ever taken for it.
// - From the moment her card is sent until that answer, no other checkout
//   can be opened: whatever is lost on the way, she cannot pay twice.

export type PaymentPhase =
  | "none"
  | "opening"
  /** Given up: its slot is being freed. */
  | "leaving"
  /** Her card is asked; `message`: why the last one was refused. */
  | "card"
  | "paying"
  /** Sent: the salon's confirmation is awaited, then late. */
  | "checking"
  | "late"
  /** Nothing booked: the slot was kept too long, or money must come back. */
  | "expired"
  | "refund_due"
  | "refunded"
  | "lost";

export type PaymentRequest = Omit<
  HeldPayment,
  "key" | "checkoutId" | "until" | "sent"
> & { fingerprint: string };

/** The card is no longer asked this long before the slot is let go. */
const MARGIN_MS = 15_000;
const QUICK_MS = 30_000;
const PATIENCE_MS = 120_000;

export function usePayment({
  slug,
  lock,
  onConfirmed,
}: {
  slug: string;
  /** Held while nothing else may change (the journey's own lock). */
  lock: RefObject<boolean>;
  onConfirmed: (held: HeldPayment, appointmentId: string) => void;
}) {
  const [phase, setPhase] = useState<PaymentPhase>("none");
  const [message, setMessage] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldPayment | null>(null);
  const [live, setLive] = useState<Checkout | null>(null);
  const lastKey = useRef<RequestKey | null>(null);
  const fields = useRef<CardFields | null>(null);
  const paying = useRef(false);
  /** The latest check: an older one stops by itself. */
  const checks = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      checks.current += 1;
    };
  }, []);

  function keep(value: HeldPayment | null) {
    writeHeldPayment(slug, value);
    setHeld(value);
  }

  /** Lets go of this payment: the next one is another request. */
  function forget() {
    checks.current += 1;
    lastKey.current = null;
    lock.current = false;
    keep(null);
    setLive(null);
    setMessage(null);
    setPhase("none");
  }

  /**
   * Given up on purpose, before any card was accepted: frees its slot.
   * "sent": it went through after all, its answer is being asked. "kept":
   * not freed, so nothing else may be opened (she could pay twice).
   */
  async function giveUp(): Promise<"free" | "sent" | "kept"> {
    if (!held) return "free";
    if (held.sent !== "no" || lock.current) return "kept";
    const current = held;
    lock.current = true;
    setMessage(null);
    setPhase("leaving");
    const ids = [current.checkoutId, current.key.id] as const;
    const answer = await postCheckoutRelease(...ids);
    if (answer.ok && answer.data.released) {
      forget();
      return "free";
    }
    const status = answer.ok ? await postCheckoutStatus(...ids) : null;
    if (!alive.current) return "kept";
    if (status?.ok && status.data.state === "expired") {
      forget();
      return "free";
    }
    if (status?.ok && status.data.state !== "pending") {
      void check(current);
      return "sent";
    }
    lock.current = false;
    setMessage(
      "Ce créneau n’a pas pu être libéré. Réessayez, ou reprenez-le tel quel.",
    );
    setPhase("none");
    return "kept";
  }

  // The slot is let go at its time: the card is not asked any longer.
  const until = held?.sent === "yes" ? null : (held?.until ?? null);
  useEffect(() => {
    if (until === null || (phase !== "card" && phase !== "none")) return;
    const timer = setTimeout(
      () => {
        setLive(null);
        // It may have been accepted: the server says how it ended.
        if (held?.sent === "maybe") return void check(held);
        lastKey.current = null;
        if (phase === "card") setPhase("expired");
        else {
          writeHeldPayment(slug, null);
          setHeld(null);
        }
      },
      Math.max(0, until - MARGIN_MS - Date.now()),
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- its deadline and phase cover it
  }, [until, phase, slug]);

  async function begin(
    request: Omit<HeldPayment, "checkoutId" | "until" | "sent">,
    sent: HeldPayment["sent"],
  ): Promise<BookingError | null> {
    if (lock.current && phase !== "late") return null;
    checks.current += 1;
    lock.current = true;
    lastKey.current = request.key;
    setMessage(null);
    setPhase("opening");
    const result = await postCheckout(
      request.command,
      request.key.id,
      request.policy.revision,
      request.amountCents,
    );
    if (!alive.current) return null;
    // A card that may have been accepted: these fields, and no other.
    lock.current = sent !== "no";
    if (!result.ok) {
      setPhase("none");
      return result.error;
    }
    const { expiresAt, checkoutId } = result.data;
    // By the server's clock: a device set wrong neither rushes nor misleads.
    const left = Date.parse(expiresAt) - (result.serverNow ?? Date.now());
    keep({ ...request, checkoutId, until: Date.now() + left, sent });
    setLive(result.data);
    setPhase("card");
    return null;
  }

  /** Holds the slot and asks her card; or why it could not. */
  async function open({
    fingerprint,
    ...request
  }: PaymentRequest): Promise<BookingError | null> {
    // Back from the review with nothing changed: the same fields.
    if (live && held?.key.fingerprint === fingerprint) {
      setPhase("card");
      return null;
    }
    // Something changed since: the first one goes, or it would block her.
    if (held && held.key.fingerprint !== fingerprint) {
      const left = await giveUp();
      if (left === "sent") return null;
      if (left === "kept") return { code: "booking_unavailable" };
    }
    return begin(
      { ...request, key: requestKeyFor(lastKey.current, fingerprint) },
      "no",
    );
  }

  /** The payment she had left takes up again: the same checkout. */
  async function resume(): Promise<boolean> {
    if (!held) return false;
    const current = held;
    const error = await begin(current, current.sent);
    if (!error) return alive.current;
    if (current.sent !== "no") {
      // It may have gone through: only the server says, never a new one.
      void check(current);
      return true;
    }
    if (error.code === "network" || error.code === "booking_unavailable") {
      setMessage(
        "La connexion n’a pas abouti. Rien n’a été débité : réessayez.",
      );
      return false;
    }
    lastKey.current = null;
    setPhase("expired");
    return true;
  }

  async function pay() {
    const form = fields.current;
    if (!held || !form || phase !== "card" || paying.current) return;
    paying.current = true;
    lock.current = true;
    setMessage(null);
    setPhase("paying");
    // Written first: a page that dies here still knows it may have paid.
    const sent: HeldPayment = { ...held, sent: "maybe" };
    keep(sent);
    const answer = await form.confirm();
    paying.current = false;
    if (answer.status === "refused") {
      // Nothing went through, even if the page was left meanwhile.
      writeHeldPayment(slug, { ...sent, sent: "no" });
      if (!alive.current) return;
      setHeld({ ...sent, sent: "no" });
      lock.current = false;
      setMessage(
        answer.message ??
          "Votre carte n’a pas été acceptée. Essayez-en une autre.",
      );
      setPhase("card");
      return;
    }
    const gone: HeldPayment =
      answer.status === "accepted" ? { ...sent, sent: "yes" } : sent;
    writeHeldPayment(slug, gone);
    if (!alive.current) return;
    setHeld(gone);
    void check(gone);
  }

  /** Asks the server where it stands, until it says or patience runs out. */
  async function check(current: HeldPayment | null = held) {
    if (!current) return;
    const mine = (checks.current += 1);
    lock.current = true;
    setMessage(null);
    setPhase("checking");
    const start = Date.now();
    for (;;) {
      const result = await postCheckoutStatus(
        current.checkoutId,
        current.key.id,
        current.command.referralCode,
      );
      if (mine !== checks.current || !alive.current) return;
      if (result.ok) {
        const { state, appointmentId } = result.data;
        if (state === "confirmed") {
          forget();
          onConfirmed(current, appointmentId ?? current.checkoutId);
          return;
        }
        if (
          state === "expired" ||
          state === "refund_due" ||
          state === "refunded"
        )
          return setPhase(state);
      } else if (result.error.code === "not_found") return setPhase("lost");
      const waited = Date.now() - start;
      if (waited >= PATIENCE_MS) return setPhase("late");
      await new Promise((done) =>
        setTimeout(done, waited < QUICK_MS ? 2_000 : 5_000),
      );
      if (mine !== checks.current || !alive.current) return;
    }
  }

  /**
   * On arrival: true when her card had been sent (its answer is asked at
   * once); otherwise a payment still in time is offered back.
   */
  function takeBack(): boolean {
    const left = readHeldPayment(slug);
    if (!left) return false;
    if (left.sent === "no" && left.until - MARGIN_MS <= Date.now()) {
      writeHeldPayment(slug, null);
      return false;
    }
    setHeld(left);
    lastKey.current = left.key;
    if (left.sent === "no") return false;
    void check(left);
    return true;
  }

  return {
    phase,
    message,
    held,
    live,
    /** Where the card's fields put themselves once shown. */
    fields,
    open,
    resume,
    pay,
    check: () => void check(),
    /** She stepped back to read again: the slot stays hers meanwhile. */
    leave: () => setPhase("none"),
    forget,
    giveUp,
    takeBack,
  };
}

/** Phases where nothing else may be done until the server has answered. */
export const isAwaited = (phase: PaymentPhase) =>
  phase === "checking" || phase === "late";
