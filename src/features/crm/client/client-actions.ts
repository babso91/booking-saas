"use client";

import { createContext, useContext } from "react";

import {
  getClientHubAccessAction,
  setClientHubAccessAction,
} from "@/features/client-hub/actions/access";
import {
  cancelRedemptionAction,
  fulfilRedemptionAction,
  getClientLoyaltyAction,
  listClientRedemptionsAction,
  listRewardsAction,
} from "@/features/loyalty/actions/loyalty";
import { getTierProgressAction } from "@/features/loyalty/growth/actions";

import {
  eraseClientDataAction,
  exportClientDataAction,
} from "../actions/client-export";
import {
  getClientRecordAction,
  updateClientAction,
} from "../actions/client-management";
import {
  acceptClientPhoneSuggestionAction,
  dismissClientPhoneSuggestionAction,
  getClientPhoneSuggestionAction,
} from "../actions/phone-suggestion";
import {
  createClientNoteAction,
  deleteClientNoteAction,
  listClientNotesAction,
  updateClientNoteAction,
} from "../actions/client-notes";
import {
  getClientProfileAction,
  listClientTimelineAction,
} from "../actions/crm";

const live = {
  getClientProfileAction,
  listClientTimelineAction,
  listClientNotesAction,
  createClientNoteAction,
  updateClientNoteAction,
  deleteClientNoteAction,
  getClientRecordAction,
  updateClientAction,
  getClientPhoneSuggestionAction,
  acceptClientPhoneSuggestionAction,
  dismissClientPhoneSuggestionAction,
  exportClientDataAction,
  eraseClientDataAction,
  getClientHubAccessAction,
  setClientHubAccessAction,
  getClientLoyaltyAction,
  listRewardsAction,
  listClientRedemptionsAction,
  fulfilRedemptionAction,
  cancelRedemptionAction,
  getTierProgressAction,
};
export type ClientActions = typeof live;

/** A customer file's reads and writes: the server's, or a preview's own. */
export const ClientActionsContext = createContext<ClientActions>(live);
export const useClientActions = () => useContext(ClientActionsContext);
