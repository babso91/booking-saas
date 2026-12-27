"use client";

import { createContext, useContext } from "react";

import type { UiErrorCode, UiResult } from "@/features/auth/client/call-action";

import { savePaymentRuleAction, savePaymentRuleForAllAction } from "./actions";

async function post<T>(path: string): Promise<UiResult<T>> {
  try {
    const answer = await fetch(`/api/client-payments/${path}`, {
      method: "POST",
    });
    const body = (await answer.json()) as {
      data?: T;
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
  /** Checks her account with Stripe; a link when something is missing. */
  connect: () => post<{ ready: boolean; url?: string }>("connect"),
  /** A one-time link to her own Stripe space. */
  openStripe: () => post<{ url: string }>("dashboard"),
  leaveFor: (url: string) => window.location.assign(url),
  savePaymentRuleAction,
  savePaymentRuleForAllAction,
};
export type PaymentSettingsActions = typeof live;

/** The server's, or a preview's own. */
export const PaymentSettingsContext =
  createContext<PaymentSettingsActions>(live);
export const usePaymentSettings = () => useContext(PaymentSettingsContext);
