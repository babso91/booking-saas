"use client";

import { createContext, useContext } from "react";

import {
  approveBookingRequestAction,
  declineBookingRequestAction,
  listBookingRequestsAction,
} from "../actions/requests";

const live = {
  listBookingRequestsAction,
  approveBookingRequestAction,
  declineBookingRequestAction,
};
export type RequestActions = typeof live;

/** Her requests' reads and answers: the server's, or a preview's own. */
export const RequestActionsContext = createContext<RequestActions>(live);
export const useRequestActions = () => useContext(RequestActionsContext);
