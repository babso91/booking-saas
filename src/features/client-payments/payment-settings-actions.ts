"use client";

import { createContext, useContext } from "react";

import type { UiErrorCode, UiResult } from "@/features/auth/client/call-action";

import { savePaymentRuleAction, savePaymentRuleForAllAction } from "./actions";
import type { ConnectAnswer, ConnectInput } from "./contracts";
import { openStripeForm, type StripeForm } from "./stripe-form";

async function connect(input?: ConnectInput): Promise<UiResult<ConnectAnswer>> {
  try {
    const answer = await fetch("/api/client-payments/connect", {
      method: "POST",
      body: input && JSON.stringify(input),
    });
    const body = (await answer.json()) as {
      data?: ConnectAnswer;
      error?: { code?: UiErrorCode };
    };
    return answer.ok && body.data
      ? { ok: true, data: body.data }
      : { ok: false, error: { code: body.error?.code ?? "internal" } };
  } catch {
    return { ok: false, error: { code: "network" } };
  }
}

const live = {
  /** Where the account stands at Stripe now. */
  connect: () => connect(),
  /** Stripe's own form in the page; returns what takes it away. */
  openForm: (form: StripeForm) => openStripeForm(form, connect),
  savePaymentRuleAction,
  savePaymentRuleForAllAction,
};
export type PaymentSettingsActions = typeof live;

/** The server's, or a preview's own. */
export const PaymentSettingsContext =
  createContext<PaymentSettingsActions>(live);
export const usePaymentSettings = () => useContext(PaymentSettingsContext);
