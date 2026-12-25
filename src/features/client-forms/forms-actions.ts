"use client";

import { createContext, useContext } from "react";

import {
  assignVisitFormAction,
  createFormTemplateAction,
  publishFormTemplateAction,
  readFormTemplateAction,
  readVisitFormsAction,
  reviewVisitFormAction,
  revokeVisitFormAction,
  saveFormDraftAction,
} from "@/features/client-forms/actions/forms";
import {
  getClientHubAccessAction,
  setClientHubAccessAction,
} from "@/features/client-hub/actions/access";
import { getClientRecordAction } from "@/features/crm/actions/client-management";

const live = {
  createFormTemplateAction,
  readFormTemplateAction,
  saveFormDraftAction,
  publishFormTemplateAction,
  readVisitFormsAction,
  assignVisitFormAction,
  revokeVisitFormAction,
  reviewVisitFormAction,
  // A form is answered in the client's own space: it must be open.
  getClientRecordAction,
  getClientHubAccessAction,
  setClientHubAccessAction,
};
export type FormsActions = typeof live;

/** The server's, or a preview's own. */
export const FormsActionsContext = createContext<FormsActions>(live);
export const useFormsActions = () => useContext(FormsActionsContext);
