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
import { cn } from "@/lib/cn";

import { euros } from "../model";
import styles from "./money.module.css";
import { Ticks } from "./money-hero";
import { asks, RuleSheet } from "./rule-sheet";

// "Paiement en ligne": her Stripe account, then what each service asks when
// booked. Same idea as "Ton argent": what works is solid, what is not
// finished is only sketched.

const words = {
  soon: "Bientôt",
  none: "À activer",
  started: "À finir",
  ready: "Activé",
  unknown: "À vérifier",
};
const share = { soon: 0, none: 0, started: 0.5, ready: 1, unknown: 0 };

export function PaymentsRoom({
  initial,
  businessName,
  back,
}: {
  initial: PaymentSettings;
  businessName: string;
  /** She comes back from Stripe, finished or with an expired link. */
  back?: "return" | "refresh";
}) {
  const look = useDashboardStyle();
  const { clients, yourClient } = useClientWords();
  const actions = usePaymentSettings();
  const [status, setStatus] = useState<ConnectStatus>(initial.status);
  const [services, setServices] = useState(initial.services);
  const [busy, setBusy] = useState<"check" | "go" | null>(
    back === "return" && initial.status !== "soon" ? "check" : null,
  );
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<string | null>(
    back === "refresh"
      ? "Le lien de Stripe avait expiré. Reprends quand tu veux, rien n’est perdu."
      : null,
  );
  const [editing, setEditing] = useState<ServiceRule | null>(null);
  const checked = useRef(false);

  /** Stripe says where the account stands; `go` continues there if needed. */
  async function check(go: boolean) {
    setBusy(go ? "go" : "check");
    setError(null);
    setSaid(null);
    const result = await actions.connect();
    if (!result.ok) setError(result.error);
    else if (result.data.ready) {
      setStatus("ready");
      setSaid(
        "Ton compte est prêt. Choisis ce que tu demandes à la réservation.",
      );
    } else {
      setStatus("started");
      // The button keeps turning while the browser leaves.
      if (go && result.data.url) return actions.leaveFor(result.data.url);
      setSaid("Stripe attend encore une information, ou vérifie les tiennes.");
    }
    setBusy(null);
  }

  async function openStripe() {
    setBusy("go");
    setError(null);
    const result = await actions.openStripe();
    if (result.ok) return actions.leaveFor(result.data.url);
    setError(result.error);
    setBusy(null);
  }

  useEffect(() => {
    if (!back || checked.current) return;
    checked.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Stripe's answer, asked once when she comes back.
    if (back === "return" && status !== "soon") void check(false);
  });

  const state = status ?? "unknown";
  const ready = status === "ready";
  const soon = status === "soon";
  const copy = error
    ? error.code === "booking_unavailable"
      ? {
          title: "Stripe ne répond pas",
          message: "Rien n’a changé. Réessaie dans un instant.",
        }
      : describeError(error)
    : null;

  const says = (
    <>
      <h2>{soon ? "Ouverture" : "Ton compte Stripe"}</h2>
      <p className={cn(styles.total, styles.word)} aria-live="polite">
        {busy === "check" ? "Vérification…" : words[state]}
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
          ? `Ce que tes ${clients} paient arrive sur ton compte Stripe, puis sur ta banque. Higani n’y prend rien ; Stripe retient ses frais.`
          : status === "started"
            ? "Il manque encore quelque chose chez Stripe. Tant que ce n’est pas fini, aucun paiement n’est demandé."
            : soon
              ? `Le paiement en ligne arrive bientôt. Tes ${clients} pourront payer un acompte ou laisser leur carte en réservant. D’ici là, tes réservations marchent comme d’habitude.`
              : `Tes ${clients} paient un acompte ou laissent leur carte en réservant. L’argent va sur ton compte Stripe, puis sur ta banque : il ne passe jamais par Higani.`}
      </p>
      {status === "none" ? (
        <p>
          Stripe te demandera ton identité, ton activité et ton IBAN, sur sa
          propre page.
        </p>
      ) : null}
      {soon ? null : (
        <div className={styles.accountActions}>
          <Button
            size="lg"
            variant={look === "studio" ? "secondary" : "primary"}
            state={busy === "go" ? "loading" : "idle"}
            loadingLabel="Stripe s’ouvre"
            disabled={busy === "check"}
            onClick={() => void (ready ? openStripe() : check(true))}
          >
            {ready
              ? "Voir mes paiements"
              : status === "started"
                ? "Reprendre chez Stripe"
                : "Activer avec Stripe"}
          </Button>
          {status === "none" ? null : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void check(false)}
            >
              Vérifier l’état
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div data-look={look} className={styles.room}>
      <div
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
                  <TextAction onClick={() => void check(false)}>
                    Vérifier à nouveau
                  </TextAction>
                }
              >
                {copy.message}
              </Notice>
            ) : null}
            {soon ? null : (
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
            {soon ? null : (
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
