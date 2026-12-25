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
};
export type LoyaltyActions = typeof live;

/** The loyalty settings' reads and writes: the server's, or a preview's own. */
export const LoyaltyActionsContext = createContext<LoyaltyActions>(live);
export const useLoyaltyActions = () => useContext(LoyaltyActionsContext);
