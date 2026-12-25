"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { PublicLink } from "@/components/shared/public-link";
import { Button } from "@/components/ui/button";
import { CheckIcon, PlusIcon } from "@/components/ui/icons";
import { carryFrom, useCarryTo } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { Crystal } from "@/features/appearance/optics/crystal";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { useClientWords } from "@/features/experience/studio/wording";
import type { OfferDto, OffersBook } from "@/features/offers-server/data";
import { cn } from "@/lib/cn";

import {
  conditions,
  gives,
  offerStatus,
  reducedPrice,
  servicesOf,
  statusWords,
  uses,
} from "../offers";
import { useOffersActions } from "../offers-actions";
import styles from "./money.module.css";
import { Ticks } from "./money-hero";
import { Cut, OfferSheet, starts, type Draft } from "./offer-sheet";

// "Offres et codes": one offer in large, the others below. The one she taps
// comes up and takes its place. Same idea as "Ton argent": a price that
// really drops is solid, a stopped offer is only sketched.

export function OffersRoom({
  initial,
  slug,
}: {
  initial: OffersBook;
  slug: string;
}) {
  const look = useDashboardStyle();
  const { clients } = useClientWords();
  const actions = useOffersActions();
  const [book, setBook] = useState(initial);
  const [shownId, setShownId] = useState<string | null>(null);
  const [starting, setStarting] = useState<Partial<Draft> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLParagraphElement>(null);

  const { offers, today, currency } = book;
  const status = (offer: OfferDto) => offerStatus(offer, today);
  const shown =
    offers.find(({ id }) => id === shownId) ??
    offers.find((offer) => status(offer) === "active") ??
    offers[0];
  const now = shown ? status(shown) : null;
  const on = now === "active";

  // The offer comes up where it can be seen, then its figure flies there.
  useLayoutEffect(() => {
    if (shownId) scroll.current?.scrollTo?.({ top: 0 });
  }, [shownId]);
  useCarryTo(`offer:${shown?.id}`, figure);

  function show(offer: OfferDto, from: Element | null) {
    carryFrom(`offer:${offer.id}`, from);
    setSaid(null);
    setError(null);
    setShownId(offer.id);
  }

  async function toggle(offer: OfferDto) {
    if (busy) return;
    const state = offer.state === "active" ? "paused" : "active";
    setBusy(true);
    setError(null);
    setSaid(null);
    const result = await callAction(() =>
      actions.setPromotionStateAction({
        promotionId: offer.id,
        state,
        expectedVersion: offer.version,
      }),
    );
    if (result.ok) {
      setShownId(offer.id);
      setBook((before) => ({
        ...before,
        offers: before.offers.map((item) =>
          item.id === offer.id ? { ...item, ...result.data } : item,
        ),
      }));
      setSaid(
        state === "paused"
          ? "En pause : les prix sont revenus à la normale. Les rendez-vous déjà pris gardent le leur."
          : "C’est reparti : le prix baisse à nouveau.",
      );
    } else {
      setError(result.error);
      // Changed from another device: she sees where it really stands.
      if (result.error.code !== "network") {
        const fresh = await callAction(() => actions.getOffersAction());
        if (fresh.ok) setBook(fresh.data);
      }
    }
    setBusy(false);
  }

  const copy = error ? describeError(error) : null;
  const example = shown && servicesOf(shown, book.services)[0];
  const large = shown ? gives(shown, currency) : "Rien encore";

  const says = (
    <>
      <h2 id="offer-shown">{now ? statusWords[now] : "Tes offres"}</h2>
      <p
        ref={figure}
        className={cn(styles.total, shown ? styles.gives : styles.word)}
        data-idle={shown && !on ? "" : undefined}
        style={{ "--fit": Math.min(1, 5.2 / large.length) } as CSSProperties}
      >
        {large}
      </p>
    </>
  );
  const rest = (
    <div className={styles.account}>
      {shown ? (
        <>
          <p className={styles.deal}>
            <b>{shown.label}</b>
            {shown.code ? <code>{shown.code}</code> : null}
          </p>
          <ul className={styles.terms}>
            {conditions(shown, book.services, today).map((line) => (
              <li key={line}>{line}</li>
            ))}
            {example ? (
              <li>
                {example.name} :{" "}
                <Cut
                  full={example.priceCents}
                  left={reducedPrice(shown, example.priceCents)}
                  currency={currency}
                />
              </li>
            ) : null}
            <li>{uses(shown)}</li>
          </ul>
          {now === "over" || now === "used" ? (
            <p>Pour la refaire, crée une nouvelle offre.</p>
          ) : (
            <div className={styles.accountActions}>
              <Button
                size="lg"
                variant={look === "studio" || on ? "secondary" : "primary"}
                state={busy ? "loading" : "idle"}
                loadingLabel="J’enregistre"
                onClick={() => void toggle(shown)}
              >
                {on ? "Mettre en pause" : "Relancer"}
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <p>
            Une offre baisse le prix toute seule. Un code le baisse pour qui le
            tape, ou ouvre ton lien.
          </p>
          <div className={styles.accountActions}>
            <Button
              size="lg"
              variant={look === "studio" ? "secondary" : "primary"}
              onClick={() => setStarting({})}
            >
              Créer une offre
            </Button>
          </div>
        </>
      )}
    </div>
  );

  const groups = [
    { title: "En cours", of: offers.filter((o) => status(o) === "active") },
    { title: "En pause", of: offers.filter((o) => status(o) === "paused") },
    {
      title: "Terminées",
      of: offers.filter((o) => ["over", "used"].includes(status(o))),
    },
  ].filter(({ of }) => of.length);

  return (
    <div data-look={look} className={styles.room}>
      <div
        ref={scroll}
        className={styles.scroll}
        tabIndex={0}
        role="region"
        aria-label="Offres et codes"
      >
        <div className={styles.page}>
          <header className={styles.head}>
            <h1>Offres et codes</h1>
            {shown ? (
              <Button
                size="md"
                icon={<PlusIcon size={20} />}
                onClick={() => setStarting({})}
                className="max-sm:size-12 max-sm:gap-0 max-sm:rounded-full max-sm:px-0"
              >
                <span className="max-sm:sr-only">Nouvelle offre</span>
              </Button>
            ) : null}
          </header>

          {look === "ecrin" ? (
            <section aria-labelledby="offer-shown" className={styles.hero}>
              <div className={cn("ecrin-object", styles.medal)}>
                <Crystal kind="card" />
                <Ticks
                  share={
                    !on
                      ? null
                      : shown!.quotaLimit
                        ? shown!.quotaUsed / shown!.quotaLimit
                        : 1
                  }
                />
                <div className={styles.medalSays}>{says}</div>
              </div>
              {rest}
            </section>
          ) : (
            <section
              aria-labelledby="offer-shown"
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
              >
                {copy.message}
              </Notice>
            ) : null}

            {shown?.code && on ? (
              <section aria-labelledby="offer-link" className={styles.list}>
                <h2 id="offer-link">À partager</h2>
                <p className={styles.empty}>
                  Avec ce lien, le code est déjà rempli. Tes {clients} peuvent
                  aussi le taper avant de confirmer.
                </p>
                <PublicLink slug={slug} code={shown.code} className="mt-4" />
              </section>
            ) : null}

            {shown ? (
              groups.map(({ title, of }) =>
                offers.length > 1 ? (
                  <section
                    key={title}
                    aria-label={title}
                    className={styles.list}
                  >
                    <h2>{title}</h2>
                    <ul>
                      {of.map((offer) => (
                        <li key={offer.id}>
                          <button
                            type="button"
                            className={styles.line}
                            aria-pressed={offer.id === shown.id}
                            onClick={(event) =>
                              show(
                                offer,
                                event.currentTarget.querySelector(
                                  "[data-figure]",
                                ),
                              )
                            }
                          >
                            <span className={styles.who}>
                              <b>{offer.label}</b>
                              {offer.code
                                ? `Code ${offer.code}`
                                : conditions(offer, book.services, today)[0]}
                            </span>
                            <span
                              data-figure=""
                              data-idle={
                                status(offer) === "active" ? undefined : ""
                              }
                              className={cn(styles.sum, styles.gives)}
                            >
                              {gives(offer, currency)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null,
              )
            ) : (
              <section aria-labelledby="offer-starts" className={styles.list}>
                <h2 id="offer-starts">Pour commencer</h2>
                <p className={styles.empty}>
                  Trois départs déjà remplis. Tu changes ce que tu veux avant de
                  lancer.
                </p>
                <ul>
                  {starts.map((start) => (
                    <li key={start.label}>
                      <button
                        type="button"
                        className={styles.line}
                        onClick={() => setStarting(start)}
                      >
                        <span className={styles.who}>
                          <b>{start.label}</b>
                          {start.code
                            ? `Avec le code ${start.code}`
                            : start.days
                              ? "Le mardi et le jeudi matin"
                              : "Sur toutes tes prestations"}
                        </span>
                        <span
                          data-idle=""
                          className={cn(styles.sum, styles.gives)}
                        >
                          {start.unit === "cents"
                            ? gives(
                                {
                                  percentOff: null,
                                  amountOffCents: Number(start.value) * 100,
                                },
                                currency,
                              )
                            : gives(
                                {
                                  percentOff: Number(start.value ?? 20),
                                  amountOffCents: null,
                                },
                                currency,
                              )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className={styles.legal}>
              Une seule remise par réservation : le code s’il y en a un, sinon
              la meilleure offre. L’acompte se calcule sur le prix réduit. Une
              offre lancée ne se modifie pas : mets-la en pause et crée-en une
              autre.
            </p>
          </div>
        </div>
      </div>

      {starting ? (
        <OfferSheet
          book={book}
          start={starting}
          onClose={() => setStarting(null)}
          onCreated={(offer) => {
            setBook((before) => ({
              ...before,
              offers: [offer, ...before.offers],
            }));
            setStarting(null);
            setError(null);
            setShownId(offer.id);
            setSaid(
              offer.code
                ? "Ton code marche dès maintenant. Partage le lien ci-dessous."
                : "C’est lancé. Le prix baisse dès la prochaine réservation.",
            );
          }}
        />
      ) : null}
    </div>
  );
}
