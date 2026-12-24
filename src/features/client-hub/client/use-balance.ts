"use client";

import { useEffect, useRef, useState } from "react";

import type { BalanceDto } from "@/features/client-payments/contracts";
import {
  alreadyPaid,
  cleanAddress,
  type CardFields,
} from "@/features/public-booking/client/card-fields";

import {
  fetchBalance,
  openBalance,
  type HubError,
  type HubResult,
} from "./api";
import { useClientHub } from "./session";

// Paying the rest of a visit from her space (docs/CLIENT_PAYMENTS_CONNECT.md):
//
// - Only the server's `paidCents` says it is paid: neither the card form's
//   answer nor a return from her bank is ever taken for it.
// - Once her card was sent, this page remembers it until that answer: opened
//   again, it checks first. The server gives the same payment back, so the
//   same one is never taken twice.

export type BalancePhase =
  | "idle"
  | "opening"
  | "card"
  | "paying"
  /** Her card was sent: the signed answer is awaited, then late. */
  | "checking"
  | "late";

export type LivePayment = {
  account: string;
  clientSecret: string;
  mode: "deposit";
};

const QUICK_MS = 30_000;
const PATIENCE_MS = 120_000;

const keyOf = (appointmentId: string) => `client-hub-balance:${appointmentId}`;
function wasSent(appointmentId: string) {
  try {
    return sessionStorage.getItem(keyOf(appointmentId)) !== null;
  } catch {
    return false;
  }
}
function remember(appointmentId: string, sent: boolean) {
  try {
    if (sent) sessionStorage.setItem(keyOf(appointmentId), "1");
    else sessionStorage.removeItem(keyOf(appointmentId));
  } catch {
    // Without storage, opening it again still finds the same payment.
  }
}

export function useBalance({
  businessId,
  appointmentId,
  cardKey,
  initial,
}: {
  businessId: string;
  appointmentId: string;
  cardKey: string;
  initial: BalanceDto;
}) {
  const hub = useClientHub();
  const [balance, setBalance] = useState(initial);
  const [phase, setPhase] = useState<BalancePhase>("idle");
  const [live, setLive] = useState<LivePayment | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [error, setError] = useState<HubError | null>(null);
  /**
   * Not the amount she was shown any more: read again. `unsure`: her card
   * was sent and nobody could say whether it went through.
   */
  const [changed, setChanged] = useState<"safe" | "unsure" | null>(null);
  const [accepted, setAccepted] = useState(false);
  /** Answered while she was here, not found that way. */
  const [justNow, setJustNow] = useState(false);
  const fields = useRef<CardFields | null>(null);
  /** The latest thing asked: an older one stops by itself. */
  const turn = useRef(0);

  /** An answer, only if it was served for the customer on screen. */
  async function hers<T>(asked: Promise<HubResult<T>>, mine: number) {
    const owner = hub.session.generation;
    const answer = await asked;
    if (mine !== turn.current || !hub.isCurrent(owner)) return null;
    if (
      (!answer.ok && answer.error.code === "client_hub_unauthenticated") ||
      ((answer.ok || answer.account) && !hub.accepts(owner, answer.account))
    ) {
      hub.distrust(owner);
      return null;
    }
    return answer;
  }

  /** Asks where it stands, until the server says or patience runs out. */
  async function check(sure: boolean) {
    const mine = (turn.current += 1);
    setError(null);
    setPhase("checking");
    const start = Date.now();
    for (;;) {
      const answer = await hers(fetchBalance(businessId, appointmentId), mine);
      if (mine !== turn.current) return;
      if (answer?.ok) {
        const { dueCents, paidCents, refunding } = answer.data;
        if (
          paidCents > balance.paidCents ||
          (refunding && !balance.refunding)
        ) {
          remember(appointmentId, false);
          setBalance(answer.data);
          setLive(null);
          setJustNow(true);
          return setPhase("idle");
        }
        // Settled on the spot meanwhile, and no payment known to have gone
        // through: nothing more to wait for.
        if (dueCents === null && !sure) {
          remember(appointmentId, false);
          setBalance(answer.data);
          setLive(null);
          setChanged("unsure");
          return setPhase("idle");
        }
      }
      const waited = Date.now() - start;
      if (waited >= PATIENCE_MS) return setPhase("late");
      await new Promise((done) =>
        setTimeout(done, waited < QUICK_MS ? 2_000 : 5_000),
      );
      if (mine !== turn.current) return;
    }
  }

  async function open() {
    if (balance.dueCents === null) return;
    const mine = (turn.current += 1);
    const sent = wasSent(appointmentId);
    setError(null);
    setChanged(null);
    setPhase("opening");
    const answer = await hers(
      openBalance(businessId, appointmentId, balance.dueCents),
      mine,
    );
    if (mine !== turn.current) return;
    if (answer?.ok) {
      const { account, clientSecret } = answer.data;
      const gone = await alreadyPaid({ cardKey, account, clientSecret });
      if (mine !== turn.current) return;
      setAccepted(gone);
      if (gone) return check(true);
      setLive({ account, clientSecret, mode: "deposit" });
      return setPhase("card");
    }
    // It may have gone through: only the server says, never a new one.
    if (sent) return check(false);
    if (answer?.error.code === "stale_payment") {
      const fresh = await hers(fetchBalance(businessId, appointmentId), mine);
      if (mine !== turn.current) return;
      if (fresh?.ok) {
        setBalance(fresh.data);
        setChanged("safe");
      } else if (fresh) setError(fresh.error);
    } else if (answer) setError(answer.error);
    setPhase("idle");
  }

  async function pay() {
    const form = fields.current;
    if (!form || phase !== "card") return;
    const mine = turn.current;
    setRefusal(null);
    setPhase("paying");
    // Written first: a page that dies here still knows it may have paid.
    remember(appointmentId, true);
    const answer = await form.confirm();
    // Nothing went through, even if the page was left meanwhile.
    if (answer.status === "refused") remember(appointmentId, false);
    if (mine !== turn.current) return;
    if (answer.status === "refused") {
      setRefusal(
        answer.message ??
          "Votre carte n’a pas été acceptée. Essayez-en une autre.",
      );
      return setPhase("card");
    }
    const sure = answer.status === "accepted";
    setAccepted(sure);
    void check(sure);
  }

  // Back on this page with a card sent and no answer yet: asked at once.
  useEffect(() => {
    cleanAddress();
    if (wasSent(appointmentId)) {
      if (initial.dueCents === null) remember(appointmentId, false);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer she left without, asked once on arrival.
      else void open();
    }
    return () => {
      turn.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  return {
    balance,
    phase,
    live,
    fields,
    refusal,
    error,
    changed,
    accepted,
    justNow,
    open: () => void open(),
    pay: () => void pay(),
    check: () => void check(accepted),
  };
}
