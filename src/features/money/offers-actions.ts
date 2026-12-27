"use client";

import { createContext, useContext } from "react";

import {
  createOfferAction,
  getOffersAction,
  setPromotionStateAction,
} from "@/features/offers-server/actions";

const live = { getOffersAction, createOfferAction, setPromotionStateAction };
export type OffersActions = typeof live;

/** The server's, or a preview's own. */
export const OffersActionsContext = createContext<OffersActions>(live);
export const useOffersActions = () => useContext(OffersActionsContext);
