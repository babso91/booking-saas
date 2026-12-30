"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { CheckIcon, ChevronRightIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { TextAction } from "@/features/agenda/components/agenda-error";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { Crystal } from "@/features/appearance/optics/crystal";
import type { UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { usePaymentSettings } from "@/features/client-payments/payment-settings-actions";
import type {
  ConnectStatus,
  PaymentSettings,
  ServiceRule,
} from "@/features/client-payments/settings";
import { useClientWords } from "@/features/experience/studio/wording";
import type { StripeForm } from "@/features/client-payments/stripe-form";
import { cn } from "@/lib/cn";

import { euros } from "../model";
import styles from "./money.module.css";
import { Ticks } from "./money-hero";
import { asks, RuleSheet } from "./rule-sheet";
import { StripePanel } from "./stripe-panel";

// "Paiement en ligne": her Stripe account, then what each service asks when
// booked. Same idea as "Ton argent": what works is solid, what is not
// finished is only sketched.

const words = {
  soon: "Bientôt",
  none: "À activer",
  started: "À finir",
  ready: "Activé",
  checking: "Envoyé",
  unknown: "À vérifier",
};
const share = {
  soon: 0,
  none: 0,
  started: 0.5,
  checking: 0.75,
  ready: 1,
  unknown: 0,
};
/** Stripe often needs a few seconds after the form: asked again by itself. */
const AGAIN = [4_000, 12_000];

export function PaymentsRoom({
  initial,
  businessName,
  email,
}: {
  initial: PaymentSettings;
  businessName: string;
  /** Already filled in at Stripe, so that it is not typed again. */
  email: string;
}) {
  const look = useDashboardStyle();
  const { clients, yourClient } = useClientWords();
  const actions = usePaymentSettings();
  const [status, setStatus] = useState<ConnectStatus>(initial.status);
  const [services, setServices] = useState(initial.services);
  // Unfinished last time: Stripe may have finished checking since.
  const [busy, setBusy] = useState(initial.status === "started");
  const [form, setForm] = useState<StripeForm["form"] | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceRule | null>(null);
  /** All sent: nothing is expected of the pro. */
  const [checking, setChecking] = useState(false);
  const checked = useRef(false);
  const asking = useRef(0);
  const again = useRef<number>(undefined);
  const page = useRef<HTMLDivElement>(null);

  /** Stripe says where the account stands; `turn`: asked again by itself. */
  async function check(turn = 0) {
    const mine = ++asking.current;
    window.clearTimeout(again.current);
    if (!turn) {
      setBusy(true);
      setError(null);
      setSaid(null);
    }
    const result = await actions.connect();
    // Asked again, or a form opened, meanwhile.
    if (mine !== asking.current) return;
    setBusy(false);
    // Nobody asked: what was said stays.
    if (!result.ok) return turn ? undefined : setError(result.error);
    const { opened, ready: works, needs } = result.data;
    setStatus(works ? "ready" : opened ? "started" : "none");
    const asked = needs.some(({ later }) => !later);
    const waits = opened && !works && !asked;
    setChecking(waits);
    if (waits && turn < AGAIN.length)
      again.current = window.setTimeout(
        () => void check(turn + 1),
        AGAIN[turn],
      );
    if (opened)
      setSaid(
        works
          ? asked
            ? "Ton compte marche, mais Stripe te demande une information. Ouvre « Gérer mon compte » pour la donner."
            : "Ton compte est prêt. Choisis ce que tu demandes à la réservation."
          : asked
            ? "Il manque encore une information. Reprends quand tu veux, ce qui est déjà envoyé est gardé."
            : "Tout est envoyé. Stripe vérifie tes informations, tu n’as rien à faire.",
      );
  }

  function open(next: StripeForm["form"]) {
    asking.current++;
    window.clearTimeout(again.current);
    setError(null);
    setSaid(null);
    setForm(next);
  }

  function leaveForm() {
    setForm(null);
    page.current?.focus({ preventScroll: true });
    // Back to the top, where the account's state is said.
    if (page.current) page.current.scrollTop = 0;
  }

  useEffect(
    () => () => {
      asking.current++;
      checked.current = false;
      window.clearTimeout(again.current);
    },
    [],
  );
  useEffect(() => {
    if (checked.current || initial.status !== "started") return;
    checked.current = true;

    void check();
  });

  const waits = status === "started" && checking;
  const state = waits ? "checking" : (status ?? "unknown");
  const ready = status === "ready";
  const soon = status === "soon";
  const copy = error
    ? error.code === "booking_unavailable"
      ? {
          title: "Stripe ne répond pas",
          message:
            "Rien n’a changé. Réessaie dans un instant. Si tu as ouvert Higani depuis une autre application, passe par Safari ou Chrome.",
        }
      : describeError(error)
    : null;

  const says = (
    <>
      <h2>{soon ? "Ouverture" : "Ton compte Stripe"}</h2>
      <p className={cn(styles.total, styles.word)} aria-live="polite">
        {busy ? "Un instant…" : words[state]}
      </p>
    </>
  );
  const rest = (
    <div className={styles.account}>
      {look === "classique" ? (
        <span aria-hidden="true" className={styles.band}>
          <i style={{ width: `${share[state] * 100}%` }} />
        </span>
      ) : null}
      <p>
        {ready
          ? `Ce que tes ${clients} paient arrive sur ton compte Stripe, puis sur ta banque.`
          : status === "started"
            ? "Tant que Stripe n’a pas tout reçu et vérifié, aucun paiement n’est demandé."
            : soon
              ? `Le paiement en ligne arrive bientôt. Tes ${clients} pourront payer un acompte ou laisser leur carte en réservant. D’ici là, tes réservations marchent comme d’habitude.`
              : `Tes ${clients} paient un acompte ou laissent leur carte en réservant. L’argent va sur ton compte Stripe, puis sur ta banque : il ne passe jamais par Higani.`}
      </p>
      {status === "none" ? (
        <p>
          Tu fais tout ici : ton identité, ton activité et ton IBAN, dans le
          formulaire de Stripe.
        </p>
      ) : null}
      {soon ? null : (
        <p>
          Higani prend 0,5 % par paiement en ligne, en plus des frais de Stripe.
          C’est toi qui les paies. Si tu rembourses, Higani te rend sa part,
          Stripe garde ses frais.
        </p>
      )}
      {soon || form ? null : (
        <div className={styles.accountActions}>
          <Button
            size="lg"
            variant={look === "studio" ? "secondary" : "primary"}
            disabled={busy}
            onClick={() =>
              waits ? void check() : open(ready ? "payments" : "onboarding")
            }
          >
            {ready
              ? "Voir mes paiements"
              : waits
                ? "Vérifier l’état"
                : status === "started"
                  ? "Reprendre"
                  : "Activer avec Stripe"}
          </Button>
          {status === "none" || waits ? null : (
            <button
              type="button"
              disabled={busy}
              onClick={() => (ready ? open("management") : void check())}
            >
              {ready ? "Gérer mon compte" : "Vérifier l’état"}
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div data-look={look} className={styles.room}>
      <div
        ref={page}
        className={styles.scroll}
        tabIndex={0}
        role="region"
        aria-label="Paiement en ligne"
      >
        <div className={styles.page}>
          <header className={styles.head}>
            <h1>Paiement en ligne</h1>
          </header>

          {look === "ecrin" ? (
            <section aria-label="Ton compte Stripe" className={styles.hero}>
              <div className={cn("ecrin-object", styles.medal)}>
                <Crystal kind="card" />
                <Ticks share={state === "none" || soon ? null : share[state]} />
                <div className={styles.medalSays}>{says}</div>
              </div>
              {rest}
            </section>
          ) : (
            <section
              aria-label="Ton compte Stripe"
              className={cn(
                styles.hero,
                look === "studio" &&
                  "glass-signature bg-signature text-on-signature",
              )}
            >
              {look === "studio" ? <Crystal kind="solid" /> : null}
              <div>{says}</div>
              {rest}
            </section>
          )}

          <div className={styles.lists}>
            <div aria-live="polite" className="empty:hidden">
              {said ? (
                <p className={styles.said}>
                  <CheckIcon size={18} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">{said}</span>
                </p>
              ) : null}
            </div>
            {copy ? (
              <Notice
                tone={error?.code === "network" ? "offline" : "error"}
                title={copy.title}
                action={
                  <TextAction onClick={() => void check()}>
                    Vérifier à nouveau
                  </TextAction>
                }
              >
                {copy.message}
              </Notice>
            ) : null}
            {form ? (
              <StripePanel
                form={form}
                first={status === "none" || status === null}
                pro={{ name: businessName, email }}
                onClose={() => {
                  leaveForm();
                  void check();
                }}
                onFail={(failure) => {
                  leaveForm();
                  setError(failure);
                }}
              />
            ) : null}
            {soon || form ? null : (
              <section aria-labelledby="payment-rules" className={styles.list}>
                <h2 id="payment-rules">À la réservation</h2>
                <p className={styles.empty}>
                  {ready
                    ? `Prestation par prestation, ce que ${yourClient} doit faire pour réserver.`
                    : "Tu choisiras ici ce que chaque prestation demande, dès que ton compte Stripe sera prêt."}
                </p>
                {services.length ? (
                  <ul>
                    {services.map((service) => (
                      <li key={service.id}>
                        <button
                          type="button"
                          className={styles.line}
                          disabled={!ready || !service.rule}
                          onClick={() => setEditing(service)}
                        >
                          <span className={styles.who}>
                            <b>{service.name}</b>
                            {euros(service.priceCents, initial.currency)}
                          </span>
                          <span
                            className={styles.asked}
                            data-asks={
                              service.rule && service.rule.mode !== "none"
                                ? ""
                                : undefined
                            }
                          >
                            {service.rule
                              ? asks(
                                  service.rule,
                                  service.priceCents,
                                  initial.currency,
                                )
                              : "Illisible, recharge la page"}
                            {ready && service.rule ? (
                              <ChevronRightIcon size={16} />
                            ) : null}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.empty}>
                    Aucune prestation en ligne pour l’instant.
                  </p>
                )}
              </section>
            )}
            {soon || form ? null : (
              <p className={styles.legal}>
                Changer une règle ne touche pas les rendez-vous déjà pris. Si tu
                annules, tout ce qui a été payé est rendu tout seul. Sinon,
                c’est ta règle qui décide. Ne rembourse rien toi-même, sauf si «
                Ton argent » te le demande : la personne serait payée deux fois.
              </p>
            )}
          </div>
        </div>
      </div>

      {editing?.rule ? (
        <RuleSheet
          key={editing.id}
          service={editing}
          services={services}
          cancelLeadMinutes={initial.cancelLeadMinutes}
          rule={editing.rule}
          currency={initial.currency}
          businessName={businessName}
          onClose={() => setEditing(null)}
          onSaved={(rule, on, skipped) => {
            setServices((all) =>
              all.map((item) =>
                on.some(({ id }) => id === item.id) ? { ...item, rule } : item,
              ),
            );
            setEditing(null);
            setError(null);
            setSaid(
              on.length === 1
                ? `Enregistré pour « ${on[0]!.name} ».${unchanged(skipped)}`
                : `Enregistré pour ${on.length} prestations.${unchanged(skipped)}`,
            );
          }}
        />
      ) : null}
    </div>
  );
}

/** The ones the server left as they were, by name. */
function unchanged(services: ServiceRule[]) {
  if (!services.length) return "";
  const names = services.map(({ name }) => `« ${name} »`).join(", ");
  return services.length > 1
    ? ` ${names} gardent la leur : leur prix est trop bas pour celle-ci.`
    : ` ${names} garde la sienne : son prix est trop bas pour celle-ci.`;
}
