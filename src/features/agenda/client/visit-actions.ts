"use client";

import { createContext, useContext } from "react";

import {
  cancelAppointmentAction,
  setAppointmentStatusAction,
} from "@/features/agenda/actions/agenda";
import { getOnlineMoneyAction } from "@/features/client-payments/actions";

const live = {
  cancelAppointmentAction,
  setAppointmentStatusAction,
  getOnlineMoneyAction,
};
export type VisitActions = typeof live;

/** How a visit ends: the server's, or a preview's own. */
export const VisitActionsContext = createContext<VisitActions>(live);
export const useVisitActions = () => useContext(VisitActionsContext);
