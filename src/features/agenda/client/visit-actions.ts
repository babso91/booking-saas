"use client";

import { createContext, useContext } from "react";

import {
  cancelAppointmentAction,
  setAppointmentStatusAction,
} from "@/features/agenda/actions/agenda";
import {
  commitSeriesAction,
  previewSeriesAction,
} from "@/features/appointment-series/actions";
import { getOnlineMoneyAction } from "@/features/client-payments/actions";

const live = {
  cancelAppointmentAction,
  setAppointmentStatusAction,
  getOnlineMoneyAction,
  previewSeriesAction,
  commitSeriesAction,
};
export type VisitActions = typeof live;

/** How a visit ends or is repeated: the server's, or a preview's own. */
export const VisitActionsContext = createContext<VisitActions>(live);
export const useVisitActions = () => useContext(VisitActionsContext);
