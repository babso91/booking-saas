"use client";

import { createContext, useContext } from "react";

import {
  chargeFeeAction,
  correctMoneyAction,
  endExpenseAction,
  getMoneyBookAction,
  receiveMoneyAction,
  spendMoneyAction,
} from "./actions";

const live = {
  getMoneyBookAction,
  receiveMoneyAction,
  correctMoneyAction,
  chargeFeeAction,
  spendMoneyAction,
  endExpenseAction,
};
export type MoneyActions = typeof live;

/** Her book's reads and writes: the server's, or a preview's own. */
export const MoneyActionsContext = createContext<MoneyActions>(live);
export const useMoneyActions = () => useContext(MoneyActionsContext);
