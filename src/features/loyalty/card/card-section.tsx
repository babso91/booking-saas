"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientWords } from "@/features/experience/studio/wording";

import { useLoyaltyActions } from "../client/loyalty-actions";
import { linkAction, WriteError } from "../components/loyalty-parts";
import type { RewardDto } from "../types";
import type { LoyaltyCardDto } from "./data";
import { useLogo } from "./live-card";
import { models, printed, type Holder } from "./print";
import type { LoyaltyCardLook } from "./schemas";

const place = () => (
  <span className="block h-[430px] animate-pulse bg-sand/60" />
);
const LiveCard = dynamic(
  () => import("./live-card").then((module) => module.LiveCard),
  { ssr: false, loading: place },
);
const CardWorkshop = dynamic(
  () => import("./card-workshop").then((module) => module.CardWorkshop),
  { ssr: false },
);

const example: LoyaltyCardLook = {
  v: 1,
  name: null,
  letter: null,
  logo: null,
  ...models["Égyptien"]!,
};

/** Someone on the way to her own rewards; invented ones until she has some. */
export function exampleHolder(rewards: RewardDto[]): Holder {
  const own = rewards
    .filter(({ active }) => active)
    .map(({ name, pointsRequired }) => ({ name, cost: pointsRequired }))
    .sort((a, b) => a.cost - b.cost);
  const list = own.length
    ? own
    : [
        { name: "Une boisson offerte", cost: 50 },
        { name: "10 € offerts", cost: 100 },
        { name: "Une prestation offerte", cost: 250 },
      ];
  const next = list[Math.min(1, list.length - 1)]!;
  const from = list.length > 1 ? list[0]!.cost : 0;
  return {
    client: "Camille",
    balance: Math.round(from + (next.cost - from) * 0.6),
    rewards: list,
  };
}

/** Her loyalty card as her customers hold it, and the way to make it hers. */
export function CardSection({
  business,
  rewards,
}: {
  business: { id: string; name: string };
  rewards: RewardDto[];
}) {
  const { getLoyaltyCardAction, setLoyaltyCardAction, loyaltyLogoUrl } =
    useLoyaltyActions();
  const { clients } = useClientWords();
  const [card, setCard] = useState<LoyaltyCardDto>();
  const [failed, setFailed] = useState<UiError>();
  const [run, setRun] = useState(0);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [problem, setProblem] = useState<UiError>();
  const holder = useMemo(() => exampleHolder(rewards), [rewards]);

  useEffect(() => {
    let gone = false;
    void callAction(() => getLoyaltyCardAction()).then((result) => {
      if (gone) return;
      if (result.ok) setCard(result.data);
      else setFailed(result.error);
    });
    return () => {
      gone = true;
    };
  }, [run, getLoyaltyCardAction]);

  const mine = card?.look ?? null;
  const look = mine ?? example;
  const { ready, logo } = useLogo(look.logo && loyaltyLogoUrl(look.logo));

  async function clear() {
    setClearing(true);
    const result = await callAction(() =>
      setLoyaltyCardAction({ look: null, expectedVersion: card!.version }),
    );
    setClearing(false);
    setAsking(false);
    setSaved(false);
    if (result.ok) return setCard(result.data);
    // Changed elsewhere: what is shown is read again, she decides then.
    if (result.error.code === "version_conflict") setRun((v) => v + 1);
    setProblem(result.error);
  }

  if (failed)
    return (
      <WriteError
        error={failed}
        uncertain="Ta carte n’a pas pu être chargée."
        action={
          <button
            type="button"
            className={linkAction}
            onClick={() => {
              setFailed(undefined);
              setRun((value) => value + 1);
            }}
          >
            Réessayer
          </button>
        }
      >
        Ta carte n’a pas pu être chargée.
      </WriteError>
    );
  return (
    <section
      aria-label="Ta carte"
      className="overflow-hidden rounded-3xl border border-line bg-paper-raised lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      {/* One drawing at a time: the workshop has its own. */}
      {card && ready && !open ? (
        <LiveCard
          look={printed(look, business.name, logo)}
          holder={holder}
          className="h-[430px]"
        />
      ) : (
        place()
      )}
      <div className="flex flex-col justify-center gap-4 px-5 py-6 sm:px-8">
        <h2 className="font-display text-[30px] leading-none text-ink">
          Ta carte
        </h2>
        <p className="text-[14.5px] leading-relaxed text-ink-soft">
          {mine
            ? `Tes ${clients} la retrouvent dans leur espace, avec leurs points et tes récompenses. Fais-la tourner, touche-la pour voir le dos.`
            : `Voici un exemple à ton nom. Choisis tes couleurs, ta matière, ton motif ou ton logo : tes ${clients} la verront dans leur espace. Pour l’instant, c’est la carte simple qui s’affiche.`}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button
            size="md"
            disabled={!card || !ready}
            onClick={() => {
              setSaved(false);
              setProblem(undefined);
              setOpen(true);
            }}
          >
            {mine ? "Modifier ma carte" : "Personnaliser ma carte"}
          </Button>
          {mine ? (
            <button
              type="button"
              className={linkAction}
              onClick={() => setAsking(true)}
            >
              Reprendre la carte simple
            </button>
          ) : null}
        </div>
        <p role="status" className="text-[14px] font-medium text-ink">
          {saved ? "C’est enregistré : ta carte est en place." : ""}
        </p>
        {problem ? (
          <WriteError error={problem}>Ta carte n’a pas changé.</WriteError>
        ) : null}
      </div>
      {open && card ? (
        <CardWorkshop
          business={business}
          saved={card}
          start={look}
          logo={logo}
          holder={holder}
          onSaved={(next) => {
            setCard(next);
            setSaved(true);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <ConfirmDialog
        open={asking}
        title="Reprendre la carte simple ?"
        description={`Tes ${clients} reverront la carte simple. Tes réglages de carte seront perdus ; les points ne bougent pas.`}
        confirmLabel="Reprendre la carte simple"
        state={clearing ? "loading" : "idle"}
        onConfirm={() => void clear()}
        onCancel={() => setAsking(false)}
      />
    </section>
  );
}
