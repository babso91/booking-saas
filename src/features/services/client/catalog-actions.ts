"use client";

import { createContext, useContext } from "react";

import { getBookingSettingsAction } from "@/features/availability/actions/schedule";
import {
  createCategoryAction,
  deleteCategoryAction,
  getCatalogAction,
  moveCategoryAction,
  setAllServicesApprovalAction,
  setServiceApprovalAction,
  updateCategoryAction,
} from "@/features/catalog/actions/catalog";
import {
  createServiceAction,
  deleteServiceAction,
  duplicateServiceAction,
  reorderServicesAction,
  setServiceActiveAction,
  setServiceMobileAction,
  updateServiceAction,
} from "@/features/services/actions/services";

const live = {
  getBookingSettingsAction,
  getCatalogAction,
  createCategoryAction,
  updateCategoryAction,
  moveCategoryAction,
  deleteCategoryAction,
  createServiceAction,
  updateServiceAction,
  duplicateServiceAction,
  reorderServicesAction,
  setServiceActiveAction,
  setServiceMobileAction,
  setServiceApprovalAction,
  setAllServicesApprovalAction,
  deleteServiceAction,
};
export type CatalogActions = typeof live;

/** Her catalogue's reads and writes: the server's, or a preview's own. */
export const CatalogActionsContext = createContext<CatalogActions>(live);
export const useCatalogActions = () => useContext(CatalogActionsContext);
