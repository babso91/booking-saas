"use client";

import { createContext, useContext } from "react";

import { getBookingSettingsAction } from "@/features/availability/actions/schedule";
import { listServicesAction } from "@/features/services/actions/services";

import {
  configureLoyaltyProgramAction,
  createRewardAction,
  getLoyaltyProgramAction,
  listRewardsAction,
  setLoyaltyServiceRuleAction,
  updateRewardAction,
} from "../actions/loyalty";
import { getLoyaltyCardAction, setLoyaltyCardAction } from "../card/actions";
import {
  getLoyaltyGrowthRulesAction,
  setLoyaltyGrowthRulesAction,
} from "../growth/actions";

const live = {
  getLoyaltyProgramAction,
  configureLoyaltyProgramAction,
  setLoyaltyServiceRuleAction,
  listRewardsAction,
  createRewardAction,
  updateRewardAction,
  listServicesAction,
  getBookingSettingsAction,
  getLoyaltyGrowthRulesAction,
  setLoyaltyGrowthRulesAction,
  getLoyaltyCardAction,
  setLoyaltyCardAction,
  /** Her logo among her photos, for the business this screen was opened for. */
  sendLoyaltyLogo: async (businessId: string, file: File) =>
    (await import("@/features/experience/studio/actions"))
      .studioActionsFor(businessId)
      .upload(file, "image/png", "logo"),
  loyaltyLogoUrl: (id: string) => `/api/sites/photos/${id}/480`,
};
export type LoyaltyActions = typeof live;

/** The loyalty settings' reads and writes: the server's, or a preview's own. */
export const LoyaltyActionsContext = createContext<LoyaltyActions>(live);
export const useLoyaltyActions = () => useContext(LoyaltyActionsContext);
