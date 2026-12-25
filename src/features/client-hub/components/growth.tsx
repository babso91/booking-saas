"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import type { ClientHubBusinessDto } from "@/features/client-hub/types";
import { tierStanding } from "@/features/loyalty/client/format";
import { visits, windowLabel } from "@/features/loyalty/client/growth-form";
import { VisitStairs } from "@/features/loyalty/components/visit-stairs";
import type { ReferralLinkDto } from "@/features/loyalty/growth/data";

import {
  createReferral,
  fetchReferral,
  fetchTierProgress,
  type HubResult,
} from "../client/api";
import { shortDate } from "../client/format";
import { useHubRead } from "../client/session";
import { useAppointmentChange } from "../client/use-appointment-change";
import { HubErrorNotice, linkButton, SectionHeading } from "./hub-parts";

// Her level and her referral link (docs/LOYALTY_TIERS_CONTRACT.md). Neither
// shows anything when the business offers none.

export function HubLevel({ business }: { business: ClientHubBusinessDto }) {
  const id = business.businessId;
  const read = useHubRead(`tiers:${id}`, (signal) =>
    fetchTierProgress(id, signal),
  );
  if (read.status === "loading") return null;
  if (read.status === "error")
    return (
      <HubErrorNotice error={read.error} onRetry={read.reload}>
        Votre niveau n’a pas pu être chargé.
      </HubErrorNotice>
    );
  const { tiers, currentValue, windowDays, windowEnd } = read.data;
  if (tiers.length === 0) return null;
  const { current, next } = tierStanding(read.data);
  return (
    <section aria-labelledby="level-title" className="flex flex-col gap-4">
      <SectionHeading id="level-title" title="Votre niveau" />
      <div className="flex flex-col gap-5 rounded-[26px] border border-line bg-paper-raised px-5 py-6 sm:px-6">
        <div className="flex flex-col gap-1.5">
          <p className="font-display text-[38px] leading-none tracking-[-0.02em] wrap-anywhere text-ink">
            {current ? current.name : `Bientôt ${next!.name}`}
          </p>
          <p className="text-[14.5px] leading-relaxed text-ink-soft">
            {currentValue ? visits(currentValue) : "Aucune visite"} sur les{" "}
            {windowLabel(windowDays)}.{" "}
            {next
              ? `Encore ${visits(next.threshold - currentValue)} avant ${next.name}.`
              : "C’est le plus haut niveau."}
          </p>
        </div>
        <VisitStairs
          thresholds={tiers.map(({ threshold }) => threshold)}
          value={currentValue}
          className="h-20"
        />
        <ol className="flex flex-col divide-y divide-line">
          {tiers.map((tier) => (
            <li
              key={tier.id}
              aria-current={tier === current ? "step" : undefined}
              className="flex items-baseline justify-between gap-4 py-3 last:pb-0"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-[15px] font-semibold wrap-anywhere text-ink">
                  {tier.name}
                  {tier.threshold <= currentValue ? (
                    <CheckIcon size={15} />
                  ) : null}
                </span>
                {tier.perk ? (
                  <span className="text-[14px] leading-snug wrap-anywhere text-ink-soft">
                    {tier.perk}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-[13.5px] text-ink-muted tabular-nums">
                dès {visits(tier.threshold)}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-[13.5px] leading-relaxed text-ink-muted">
          {tiers.some(({ perk }) => perk)
            ? "Votre avantage se demande sur place. "
            : null}
          {currentValue && windowEnd
            ? `Votre visite la plus ancienne compte jusqu’au ${shortDate(windowEnd, business.timezone)}.`
            : null}
        </p>
      </div>
    </section>
  );
}

export function HubReferral({ business }: { business: ClientHubBusinessDto }) {
  const id = business.businessId;
  const read = useHubRead(`referral:${id}`, (signal) =>
    fetchReferral(id, signal),
  );
  const change = useAppointmentChange();
  const [made, setMade] = useState<ReferralLinkDto | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  if (read.status === "loading") return null;
  if (read.status === "error")
    return (
      <HubErrorNotice error={read.error} onRetry={read.reload}>
        Votre lien de parrainage n’a pas pu être chargé.
      </HubErrorNotice>
    );
  if (!read.data.offered) return null;
  const link = made ?? read.data.link;
  const active = link?.state === "active";

  async function create() {
    let answer: HubResult<ReferralLinkDto> | undefined;
    // Named after the link it replaces: a lost answer is asked again, and
    // the next new link is another request.
    const done = await change.send(
      `parrainage:${link?.url ?? ""}`,
      async (requestId, signal) =>
        (answer = await createReferral(id, requestId, signal)),
    );
    if (done === "done" && answer?.ok) setMade(answer.data);
    // Stopped meanwhile: read again, and this block leaves.
    else if (done && done !== "done" && done.code === "referral_unavailable")
      read.reload();
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section aria-labelledby="referral-title" className="flex flex-col gap-4">
      <SectionHeading id="referral-title" title="Invitez quelqu’un" />
      <div className="flex flex-col items-start gap-4 rounded-[26px] border border-line bg-paper-raised px-5 py-6 sm:px-6">
        <p className="text-[14.5px] leading-relaxed text-ink-soft">
          Partagez votre lien. Quand une personne réserve pour la première fois
          grâce à lui, vous recevez des points une fois sa visite terminée.
        </p>
        {link && active ? (
          <>
            <p className="w-full rounded-2xl bg-sand/60 px-4 py-3 text-[14px] leading-snug wrap-anywhere text-ink select-all">
              {link.url}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              {typeof navigator.share === "function" ? (
                <Button
                  size="md"
                  onClick={() =>
                    // Closed without sharing: nothing to say.
                    void navigator
                      .share({
                        title: business.name,
                        text: `Je vous recommande ${business.name}. Vous pouvez réserver ici :`,
                        url: link.url,
                      })
                      .catch(() => {})
                  }
                >
                  Partager mon lien
                </Button>
              ) : null}
              <button
                type="button"
                className={`${linkButton} inline-flex items-center gap-2`}
                onClick={() => void copy(link.url)}
              >
                {copied === "yes" ? (
                  <CheckIcon size={16} />
                ) : (
                  <CopyIcon size={16} />
                )}
                {copied === "yes" ? "Lien copié" : "Copier le lien"}
              </button>
            </div>
            <p role="status" className="text-[13.5px] text-ink-muted">
              {copied === "failed"
                ? "La copie n’a pas marché : sélectionnez l’adresse ci-dessus. "
                : null}
              Valable jusqu’au {shortDate(link.expiresAt, business.timezone)}.
              Rien n’est envoyé à votre place.
            </p>
          </>
        ) : (
          <>
            {link ? (
              <p className="text-[14px] text-ink-muted">
                Votre ancien lien ne fonctionne plus.
              </p>
            ) : null}
            <Button
              size="md"
              state={change.pending ? "loading" : "idle"}
              loadingLabel="Création…"
              onClick={() => void create()}
            >
              {link ? "Créer un nouveau lien" : "Créer mon lien"}
            </Button>
            {change.error ? (
              <HubErrorNotice error={change.error}>
                Votre lien n’a pas pu être créé.
              </HubErrorNotice>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
