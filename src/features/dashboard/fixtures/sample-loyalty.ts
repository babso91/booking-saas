import type { LoyaltyActions } from "@/features/loyalty/client/loyalty-actions";
import type { LoyaltyCardDto } from "@/features/loyalty/card/data";
import { setLoyaltyCardLookSchema } from "@/features/loyalty/card/schemas";
import type { GrowthRulesDto } from "@/features/loyalty/growth/data";
import type { GrowthRulesInput } from "@/features/loyalty/growth/schemas";
import type { LoyaltyProgramDto, RewardDto } from "@/features/loyalty/types";

import { sampleCatalogActions } from "./sample-catalog";

const ok = <T>(data: T) => ({ ok: true as const, data });

export const sampleTiers: GrowthRulesDto["tiers"] = [
  { id: "t3", name: "Fidèle", threshold: 3, perk: "Une boisson offerte" },
  {
    id: "t8",
    name: "Complice",
    threshold: 8,
    perk: "Une place gardée en priorité",
  },
  { id: "t15", name: "Privilège", threshold: 15, perk: "10 % à chaque visite" },
];

/** An invented programme kept in memory: changed for real, then forgotten. */
export function sampleLoyaltyActions(some: boolean): LoyaltyActions {
  let program: LoyaltyProgramDto = {
    active: some,
    accrualMode: "appointment",
    pointsPerCompletedAppointment: 10,
    pointsPerEuro: null,
    version: some ? 3 : 0,
    serviceRules: [],
  };
  let growth: GrowthRulesDto = {
    tiers: some ? sampleTiers : [],
    windowDays: 365,
    referralPoints: some ? 50 : null,
    version: some ? 1 : 0,
  };
  let rewards: RewardDto[] = some
    ? [
        {
          id: "r1",
          name: "Remise fidélité",
          description: null,
          pointsRequired: 100,
          rewardType: "fixed_discount",
          rewardValue: 1000,
          currency: "EUR",
          serviceId: null,
          active: true,
          version: 1,
        },
      ]
    : [];
  const write = (input: unknown, id: string) => {
    const reward = {
      ...(input as RewardDto),
      id,
      version: 1,
    };
    rewards = [...rewards.filter((item) => item.id !== id), reward];
    return ok(reward);
  };
  let card: LoyaltyCardDto = { look: null, version: 0 };
  const logos = new Map<string, string>();
  return {
    getLoyaltyCardAction: async () => ok(card),
    setLoyaltyCardAction: async (input) => {
      const { look } = setLoyaltyCardLookSchema.parse(input);
      card = { look, version: card.version + 1 };
      return ok(card);
    },
    sendLoyaltyLogo: async (_, file) => {
      const id = crypto.randomUUID();
      logos.set(id, URL.createObjectURL(file));
      return ok({ id });
    },
    loyaltyLogoUrl: (id) => logos.get(id)!,
    getLoyaltyProgramAction: async () => ok(program),
    configureLoyaltyProgramAction: async (input) => {
      program = {
        ...program,
        ...(input as Partial<LoyaltyProgramDto>),
        version: program.version + 1,
      };
      return ok(program);
    },
    setLoyaltyServiceRuleAction: async (input) => {
      const { serviceId, points } = input as {
        serviceId: string;
        points: number | null;
      };
      const others = program.serviceRules.filter(
        (rule) => rule.serviceId !== serviceId,
      );
      program = {
        ...program,
        serviceRules:
          points === null ? others : [...others, { serviceId, points }],
      };
      return ok(program);
    },
    listRewardsAction: async () => ok(rewards),
    createRewardAction: async (input) =>
      write({ active: true, ...(input as object) }, crypto.randomUUID()),
    updateRewardAction: async (input) =>
      write(input, (input as { rewardId: string }).rewardId),
    listServicesAction: async () => {
      const catalog = await sampleCatalogActions().getCatalogAction();
      return catalog.ok ? ok(catalog.data.services) : catalog;
    },
    getBookingSettingsAction: async () =>
      ok({ currency: "EUR" }) as Awaited<
        ReturnType<LoyaltyActions["getBookingSettingsAction"]>
      >,
    getLoyaltyGrowthRulesAction: async () => ok(growth),
    setLoyaltyGrowthRulesAction: async (input) => {
      const { tiers, windowDays, referralPoints } = input as GrowthRulesInput;
      growth = {
        tiers: tiers.map((tier) => ({
          ...tier,
          id: `t${tier.threshold}`,
          perk: tier.perk ?? null,
        })),
        windowDays,
        referralPoints,
        version: growth.version + 1,
      };
      return ok(growth);
    },
  };
}
