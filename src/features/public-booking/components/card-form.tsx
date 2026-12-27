import { useEffect, useRef, useState, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";

import type { Checkout } from "../client/api";
import { openCardFields, type CardFields } from "../client/card-fields";
import { linkAction } from "./booking-parts";
import styles from "./payment-step.module.css";

/** Stripe's card fields in the page, and the one button that pays. */
export function CardForm({
  live,
  cardKey,
  fields,
  payee,
  label,
  paying,
  refusal,
  onPay,
}: {
  /** What Stripe is asked to open: the same object as long as it is one. */
  live: Pick<Checkout, "account" | "clientSecret" | "mode">;
  cardKey: string;
  /** Where the fields put themselves once shown. */
  fields: RefObject<CardFields | null>;
  /** Who is paid. */
  payee: string;
  label: string;
  paying: boolean;
  /** Why the last card was refused. */
  refusal: string | null;
  onPay: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const box = node.current;
    if (!box) return;
    let current = true;
    let opened: CardFields | null = null;
    // Its own node each time: Stripe refuses one it has already filled.
    const seat = document.createElement("div");
    box.append(seat);
    const failed = () => current && setState("failed");
    openCardFields({
      node: seat,
      cardKey,
      account: live.account,
      clientSecret: live.clientSecret,
      mode: live.mode,
      onReady: () => current && setState("ready"),
      onFail: failed,
    }).then((form) => {
      if (!current) return form.destroy();
      opened = form;
      fields.current = form;
    }, failed);
    return () => {
      current = false;
      fields.current = null;
      opened?.destroy();
      seat.remove();
    };
  }, [live, cardKey, fields, tries]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onPay();
      }}
    >
      {refusal ? (
        <Notice tone="error" title="Carte refusée : rien n’a été débité">
          {refusal}
        </Notice>
      ) : null}
      {state === "failed" ? (
        <Notice
          tone="offline"
          title="Le formulaire de carte ne s’affiche pas"
          action={
            <button
              type="button"
              className={linkAction}
              onClick={() => {
                setState("loading");
                setTries((count) => count + 1);
              }}
            >
              Réessayer
            </button>
          }
        >
          Rien n’a été débité. Vérifiez votre connexion, ou un bloqueur de
          contenu.
        </Notice>
      ) : null}
      <div
        className={state === "loading" ? "relative min-h-[210px]" : "relative"}
        hidden={state === "failed"}
      >
        {state === "loading" ? (
          <div className="absolute inset-0 flex flex-col gap-3" role="status">
            <span className="sr-only">Le formulaire de carte arrive…</span>
            <span className={`${styles.wait} h-[72px]`} />
            <span className="flex gap-3">
              <span className={`${styles.wait} h-[72px] flex-1`} />
              <span className={`${styles.wait} h-[72px] flex-1`} />
            </span>
          </div>
        ) : null}
        <div
          ref={node}
          className={state === "ready" ? styles.shown : styles.hidden}
        />
      </div>
      <Button
        type="submit"
        size="lg"
        fullWidth
        state={paying ? "loading" : "idle"}
        loadingLabel="Votre banque répond…"
        disabled={state !== "ready"}
      >
        {label}
      </Button>
      <p className="flex items-start gap-2 text-[13px] leading-snug text-ink-soft">
        <LockIcon size={15} className="mt-px shrink-0" />
        <span>
          Carte traitée par Stripe. {payee} ne voit jamais son numéro.
        </span>
      </p>
    </form>
  );
}
