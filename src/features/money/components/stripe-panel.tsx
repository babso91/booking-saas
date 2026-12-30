"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { Spinner } from "@/components/ui/spinner";
import { TextAction } from "@/features/agenda/components/agenda-error";
import type { UiError } from "@/features/auth/client/call-action";
import { usePaymentSettings } from "@/features/client-payments/payment-settings-actions";
import type { Pro, StripeForm } from "@/features/client-payments/stripe-form";
import { useClientWords } from "@/features/experience/studio/wording";

import styles from "./money.module.css";

/**
 * What to know, then Stripe's own form. `first`: the account does not exist
 * yet, one question decides which form Stripe shows.
 */
export function StripePanel({
  form,
  first,
  pro,
  onClose,
  onFail,
}: {
  form: StripeForm["form"];
  first: boolean;
  pro: Omit<Pro, "kind">;
  /** The form was left, finished or not. */
  onClose: () => void;
  onFail: (error: UiError) => void;
}) {
  const { clients } = useClientWords();
  const [kind, setKind] = useState<Pro["kind"]>("individual");
  const [asked, setAsked] = useState(!first);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  return (
    <section aria-labelledby="stripe-form" className={styles.list}>
      <h2 id="stripe-form" ref={title} tabIndex={-1} className="outline-none">
        {form === "payments"
          ? "Tes paiements"
          : "Paiements sécurisés par notre partenaire Stripe"}
      </h2>
      <p className={styles.empty}>
        {form === "payments"
          ? "Stripe peut ouvrir une petite fenêtre pour te reconnaître. Si un paiement est contesté, c’est ici que tu réponds. Pour rembourser, annule plutôt le rendez-vous dans Higani : tout est rendu tout seul."
          : "Ce que tu écris dans ce formulaire va directement chez Stripe, Higani ne le voit pas. Stripe peut ouvrir une petite fenêtre pour te reconnaître."}
      </p>
      {form === "onboarding" ? (
        <>
          <p className={styles.empty}>
            Le téléphone de contact que Stripe te demande sera visible sur les
            relevés bancaires de tes {clients}. Donne un numéro que tu veux bien
            montrer.
          </p>
          <p className={styles.empty}>
            Pas de numéro de TVA ? Laisse la case vide et continue.
          </p>
        </>
      ) : null}
      {asked ? (
        <Frame
          form={form}
          pro={{ ...pro, kind }}
          onClose={onClose}
          onFail={onFail}
        />
      ) : (
        <div className="mt-6 flex flex-col items-start gap-6">
          <ChoiceChips
            legend="Tu exerces"
            description="Micro-entreprise ou entreprise individuelle : c’est en ton nom."
            name="stripe-kind"
            value={kind}
            options={[
              { value: "individual", label: "En mon nom" },
              { value: "company", label: "En société" },
            ]}
            onChange={setKind}
          />
          <Button size="lg" onClick={() => setAsked(true)}>
            Continuer
          </Button>
        </div>
      )}
      <p className="mt-6">
        <TextAction onClick={onClose}>
          {form === "onboarding" ? "Fermer et revenir plus tard" : "Fermer"}
        </TextAction>
      </p>
    </section>
  );
}

function Frame({
  form,
  pro,
  onClose,
  onFail,
}: {
  form: StripeForm["form"];
  pro: Pro;
  onClose: () => void;
  onFail: (error: UiError) => void;
}) {
  const { openForm } = usePaymentSettings();
  const node = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [owing, setOwing] = useState(false);
  const latest = useRef({ pro, onClose, onFail });
  useEffect(() => {
    latest.current = { pro, onClose, onFail };
  });

  useEffect(
    () =>
      openForm({
        node: node.current!,
        form,
        pro: latest.current.pro,
        onShown: () => setShown(true),
        onOwing: setOwing,
        onExit: () => latest.current.onClose(),
        onFail: (error) => latest.current.onFail(error),
      }),
    [openForm, form],
  );

  return (
    <div className="mt-6" aria-busy={!shown}>
      {shown ? null : (
        <p
          role="status"
          className="flex min-h-40 items-center justify-center gap-3 text-[15px] text-ink-soft"
        >
          <Spinner /> Le formulaire arrive…
        </p>
      )}
      {owing ? (
        <p role="status" className="mb-6 text-[15px] font-medium text-ink">
          Ton solde est en négatif. Tes prochains paiements le remettront à
          zéro.
        </p>
      ) : null}
      <div ref={node} />
    </div>
  );
}
