"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceChips } from "@/components/ui/choice-chips";
import { TextField } from "@/components/ui/field";
import { CloseIcon, PlusIcon } from "@/components/ui/icons";
import { useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientWords } from "@/features/experience/studio/wording";

import {
  checkGrowth,
  firstTiers,
  growthDirty,
  growthDraft,
  inOrder,
  MOST_TIERS,
  visits,
  windowChoices,
  windowLabel,
  type GrowthDraft,
  type GrowthErrors,
  type TierDraft,
} from "../client/growth-form";
import { useLoyaltyActions } from "../client/loyalty-actions";
import type { GrowthRulesDto } from "../growth/data";
import { Card, WriteError, linkAction } from "./loyalty-parts";
import { VisitStairs } from "./visit-stairs";

type Write =
  | { status: "idle" | "saving" | "saved" }
  | { status: "error"; error: UiError }
  /** Saved elsewhere meanwhile: the rules as they are now. */
  | { status: "conflict"; current: GrowthRulesDto };

const NO_ERRORS: GrowthErrors = { tiers: {} };

/**
 * Levels earned by coming back, and points for whoever sends someone
 * (docs/LOYALTY_TIERS_CONTRACT.md). One draft, saved whole. Read on its own:
 * the rest of the loyalty screen never waits for it nor fails with it.
 */
export function GrowthSection({ programActive }: { programActive: boolean }) {
  const { getLoyaltyGrowthRulesAction } = useLoyaltyActions();
  const [read, setRead] = useState<GrowthRulesDto | { error: UiError } | null>(
    null,
  );
  const [run, setRun] = useState(0);
  useEffect(() => {
    let live = true;
    void callAction(() => getLoyaltyGrowthRulesAction()).then((result) => {
      if (live) setRead(result.ok ? result.data : { error: result.error });
    });
    return () => {
      live = false;
    };
  }, [run, getLoyaltyGrowthRulesAction]);

  if (!read)
    return (
      <span
        aria-hidden="true"
        className="h-48 animate-pulse rounded-3xl bg-sand/50"
      />
    );
  if ("error" in read)
    return (
      <WriteError
        error={read.error}
        uncertain="Les niveaux et le parrainage n’ont pas pu être chargés."
        action={
          <button
            type="button"
            className={linkAction}
            onClick={() => {
              setRead(null);
              setRun((value) => value + 1);
            }}
          >
            Réessayer
          </button>
        }
      >
        Les niveaux et le parrainage n’ont pas pu être chargés.
      </WriteError>
    );
  return <Growth initial={read} programActive={programActive} />;
}

function Growth({
  initial,
  programActive,
}: {
  initial: GrowthRulesDto;
  programActive: boolean;
}) {
  const { getLoyaltyGrowthRulesAction, setLoyaltyGrowthRulesAction } =
    useLoyaltyActions();
  const { clients } = useClientWords();
  const [rules, setRules] = useState(initial);
  const [draft, setDraft] = useState<GrowthDraft>(() => growthDraft(initial));
  const [errors, setErrors] = useState(NO_ERRORS);
  const [write, setWrite] = useState<Write>({ status: "idle" });
  const sending = useRef(false);
  const added = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  useHeightTween(box, `${draft.tiers.length}:${draft.referral}`);

  const saving = write.status === "saving";
  const dirty = growthDirty(draft, rules);
  // Drawn as it is typed: only what already is a number of visits.
  const thresholds = [
    ...new Set(
      inOrder(draft.tiers)
        .map(({ threshold }) => Number(threshold))
        .filter((at) => Number.isInteger(at) && at >= 1 && at <= 500),
    ),
  ];

  function change(patch: Partial<GrowthDraft>) {
    setDraft((value) => ({ ...value, ...patch }));
    setErrors(NO_ERRORS);
    if (write.status !== "conflict") setWrite({ status: "idle" });
  }
  const changeTier = (key: string, patch: Partial<TierDraft>) =>
    change({
      tiers: draft.tiers.map((tier) =>
        tier.key === key ? { ...tier, ...patch } : tier,
      ),
    });

  function take(saved: GrowthRulesDto) {
    setRules(saved);
    setDraft(growthDraft(saved));
    setErrors(NO_ERRORS);
  }

  async function save() {
    if (sending.current) return;
    const checked = checkGrowth(draft, rules.version);
    if ("errors" in checked) {
      setErrors(checked.errors);
      const [key, wrong] = Object.entries(checked.errors.tiers)[0] ?? [];
      document
        .getElementById(
          key
            ? `niveau-${key}-${wrong!.threshold ? "visites" : "nom"}`
            : "parrainage-points",
        )
        ?.focus();
      return;
    }
    sending.current = true;
    setWrite({ status: "saving" });
    let result = await callAction(() =>
      setLoyaltyGrowthRulesAction(checked.command),
    );
    const conflict = !result.ok && result.error.code === "version_conflict";
    if (conflict)
      result = await callAction(() => getLoyaltyGrowthRulesAction());
    sending.current = false;
    if (!result.ok) return setWrite({ status: "error", error: result.error });
    if (conflict) return setWrite({ status: "conflict", current: result.data });
    take(result.data);
    setWrite({ status: "saved" });
  }

  return (
    <Card
      title="Niveaux et parrainage"
      description={`Un niveau se gagne en revenant te voir. Le parrainage remercie tes ${clients} qui t’envoient quelqu’un.`}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="flex flex-col gap-5"
      >
        <fieldset disabled={saving} className="min-w-0">
          <div ref={box} className="flex flex-col gap-6">
            {draft.tiers.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-[14.5px] text-ink-soft">
                  Aucun niveau pour l’instant. Pars de trois niveaux tout prêts
                  : tu changes les noms, les visites et les avantages.
                </p>
                <Button
                  size="md"
                  variant="secondary"
                  onClick={() => change({ tiers: firstTiers() })}
                >
                  Commencer avec trois niveaux
                </Button>
              </div>
            ) : (
              <>
                <VisitStairs thresholds={thresholds} className="h-20" />
                <ol className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {draft.tiers.map((tier, index) => (
                    <li key={tier.key} className="min-w-0">
                      <TierFields
                        tier={tier}
                        position={index + 1}
                        errors={errors.tiers[tier.key]}
                        onChange={(patch) => changeTier(tier.key, patch)}
                        onRemove={() =>
                          change({
                            tiers: draft.tiers.filter(
                              ({ key }) => key !== tier.key,
                            ),
                          })
                        }
                      />
                    </li>
                  ))}
                </ol>
                <p className="-mt-2 text-[13.5px] leading-snug text-ink-muted">
                  Les avantages, c’est toi qui les appliques : rien ne se déduit
                  tout seul.
                </p>
                {draft.tiers.length < MOST_TIERS ? (
                  <button
                    type="button"
                    className={`${linkAction} flex min-h-11 w-fit items-center gap-2`}
                    onClick={() =>
                      change({
                        tiers: [
                          ...draft.tiers,
                          {
                            key: `nouveau-${(added.current += 1)}`,
                            name: "",
                            threshold: "",
                            perk: "",
                          },
                        ],
                      })
                    }
                  >
                    <PlusIcon size={16} /> Ajouter un niveau
                  </button>
                ) : null}
                <ChoiceChips
                  legend="Visites comptées"
                  description="Les visites terminées pendant cette période. Dépenser ses points ne fait jamais perdre un niveau."
                  name="periode-niveaux"
                  value={draft.windowDays}
                  options={windowChoices(rules.windowDays).map((days) => ({
                    value: days,
                    label: windowLabel(days),
                  }))}
                  onChange={(windowDays) => change({ windowDays })}
                />
              </>
            )}

            <div className="flex flex-col gap-4 border-t border-line pt-5">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[15px] font-medium text-ink">
                    Proposer le parrainage
                  </span>
                  <span className="text-[13.5px] leading-snug text-ink-muted">
                    Un lien à partager apparaît dans l’espace de tes {clients}.
                  </span>
                </span>
                <Switch
                  checked={draft.referral}
                  onChange={(event) =>
                    change({ referral: event.target.checked })
                  }
                />
              </label>
              {draft.referral ? (
                <>
                  <TextField
                    id="parrainage-points"
                    label="Points offerts pour chaque personne envoyée"
                    inputMode="numeric"
                    value={draft.points}
                    onChange={(event) => change({ points: event.target.value })}
                    error={errors.points}
                    hint="Crédités quand la première visite de cette personne est marquée terminée."
                  />
                  {programActive ? null : (
                    <Notice tone="warning">
                      Le parrainage offre des points : il apparaîtra quand le
                      programme sera activé, plus haut sur cette page.
                    </Notice>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </fieldset>

        {write.status === "conflict" ? (
          <Notice
            tone="warning"
            title="Modifié entre-temps"
            action={
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                <button
                  type="button"
                  className={linkAction}
                  onClick={() => {
                    take(write.current);
                    setWrite({ status: "idle" });
                  }}
                >
                  Reprendre la version actuelle
                </button>
                <button
                  type="button"
                  className={linkAction}
                  onClick={() => {
                    setRules(write.current);
                    setWrite({ status: "idle" });
                  }}
                >
                  Garder mes réglages
                </button>
              </div>
            }
          >
            Rien n’a été enregistré. Version actuelle : {said(write.current)}.
          </Notice>
        ) : write.status === "error" ? (
          <WriteError error={write.error}>Rien n’a été enregistré.</WriteError>
        ) : write.status === "saved" ? (
          <Notice tone="success">Niveaux et parrainage enregistrés.</Notice>
        ) : null}

        {dirty ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="ghost"
              size="md"
              disabled={saving}
              onClick={() => {
                take(rules);
                setWrite({ status: "idle" });
              }}
            >
              Annuler les modifications
            </Button>
            <Button
              type="submit"
              size="md"
              state={saving ? "loading" : "idle"}
              loadingLabel="Enregistrement…"
              disabled={write.status === "conflict"}
            >
              Enregistrer
            </Button>
          </div>
        ) : null}
      </form>
    </Card>
  );
}

const said = ({ tiers, referralPoints }: GrowthRulesDto) =>
  [
    tiers.length
      ? tiers
          .map(({ name, threshold }) => `${name} dès ${visits(threshold)}`)
          .join(", ")
      : "aucun niveau",
    referralPoints ? "parrainage proposé" : "pas de parrainage",
  ].join(" ; ");

function TierFields({
  tier,
  position,
  errors,
  onChange,
  onRemove,
}: {
  tier: TierDraft;
  position: number;
  errors?: { name?: string; threshold?: string };
  onChange: (patch: Partial<TierDraft>) => void;
  onRemove: () => void;
}) {
  const name = tier.name.trim() || `Niveau ${position}`;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line px-4 pt-2 pb-4">
      <legend className="sr-only">{name}</legend>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span
          aria-hidden="true"
          className="truncate font-display text-[20px] leading-tight text-ink"
        >
          {name}
        </span>
        <button
          type="button"
          aria-label={`Retirer le niveau ${name}`}
          onClick={onRemove}
          className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:text-ink"
        >
          <CloseIcon size={16} />
        </button>
      </div>
      <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3">
        <TextField
          id={`niveau-${tier.key}-visites`}
          label="Dès"
          inputMode="numeric"
          maxLength={3}
          value={tier.threshold}
          onChange={(event) => onChange({ threshold: event.target.value })}
          error={errors?.threshold}
          hint="visites"
        />
        <TextField
          id={`niveau-${tier.key}-nom`}
          label="Nom"
          maxLength={40}
          value={tier.name}
          onChange={(event) => onChange({ name: event.target.value })}
          error={errors?.name}
        />
      </div>
      <TextField
        label="Avantage"
        optional
        maxLength={120}
        value={tier.perk}
        onChange={(event) => onChange({ perk: event.target.value })}
      />
    </fieldset>
  );
}
