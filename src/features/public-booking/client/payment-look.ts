"use client";

import { createContext, useContext } from "react";

/**
 * How the payment is drawn: her site's universe, or the living one over it.
 * "plain" on the booking page that has no site.
 */
export type PaymentLook =
  | "plain"
  | "editorial"
  | "sensoriel"
  | "expressif"
  | "floraison"
  | "horizon"
  | "nuee"
  | "matiere"
  | "trace";

export const PaymentLookContext = createContext<PaymentLook>("plain");
export const usePaymentLook = () => useContext(PaymentLookContext);

const universes: Record<string, PaymentLook> = {
  mila: "editorial",
  alma: "sensoriel",
  "nail-lab": "expressif",
};
export const paymentLookOf = (config: {
  universe: string;
  living?: { world: Exclude<PaymentLook, "plain"> };
}): PaymentLook =>
  config.living?.world ?? universes[config.universe] ?? "plain";
