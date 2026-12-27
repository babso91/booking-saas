"use client";

import dynamic from "next/dynamic";

import { useLogo } from "@/features/loyalty/card/live-card";
import { printed, type Holder } from "@/features/loyalty/card/print";
import type { LoyaltyCardLook } from "@/features/loyalty/card/schemas";

import { fetchLoyaltyCard, loyaltyCardLogoUrl } from "../client/api";
import { useHubRead } from "../client/session";
import type { ClientHubBusinessDto, ClientHubLoyaltyDto } from "../types";
import { Skeleton } from "./hub-parts";
import { BalanceCard } from "./loyalty-visuals";

const lg = "h-[470px] w-full rounded-[30px]";
const md = "h-[216px] w-full rounded-[24px]";
const LiveCard = dynamic(
  () =>
    import("@/features/loyalty/card/live-card").then(
      (module) => module.LiveCard,
    ),
  { ssr: false, loading: () => <Skeleton className={`${lg} bg-ink/10`} /> },
);
const CardPicture = dynamic(
  () =>
    import("@/features/loyalty/card/card-picture").then(
      (module) => module.CardPicture,
    ),
  { ssr: false, loading: () => <Skeleton className={`${md} bg-ink/10`} /> },
);

/** The look this business gave its card: read alongside the points. */
export const useCardLook = (businessId: string) =>
  useHubRead(`loyalty-card:${businessId}`, (signal) =>
    fetchLoyaltyCard(businessId, signal),
  );

/**
 * Their loyalty card, as the business made it; the simple one until then, or
 * if its look cannot be read: the points always show.
 */
export function CustomerCard({
  business,
  loyalty,
  card,
  size = "lg",
}: {
  business: ClientHubBusinessDto;
  loyalty: ClientHubLoyaltyDto;
  card: ReturnType<typeof useCardLook>;
  size?: "md" | "lg";
}) {
  if (card.status === "loading")
    return <Skeleton className={`${size === "lg" ? lg : md} bg-ink/10`} />;
  const look = card.status === "ready" ? card.data.look : null;
  if (!look)
    return (
      <BalanceCard businessName={business.name} loyalty={loyalty} size={size} />
    );
  return (
    <Personal business={business} loyalty={loyalty} look={look} size={size} />
  );
}

function Personal({
  business,
  loyalty,
  look,
  size,
}: {
  business: ClientHubBusinessDto;
  loyalty: ClientHubLoyaltyDto;
  look: LoyaltyCardLook;
  size: "md" | "lg";
}) {
  const { ready, logo } = useLogo(
    look.logo && loyaltyCardLogoUrl(business.businessId),
  );
  if (!ready)
    return <Skeleton className={`${size === "lg" ? lg : md} bg-ink/10`} />;
  const holder: Holder = {
    client: business.customer.firstName,
    balance: loyalty.balance,
    rewards: loyalty.rewards
      .map(({ name, pointsRequired }) => ({ name, cost: pointsRequired }))
      .sort((a, b) => a.cost - b.cost),
    paused: !loyalty.programActive,
  };
  const shown = printed(look, business.name, logo);
  return size === "lg" ? (
    <LiveCard look={shown} holder={holder} className={lg} />
  ) : (
    <CardPicture look={shown} holder={holder} />
  );
}
