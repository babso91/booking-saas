import type { PaymentRule } from "./contracts";

/** Her Stripe account as last checked; null when it could not be read. */
export type ConnectStatus = "none" | "started" | "ready" | null;

export type ServiceRule = {
  id: string;
  name: string;
  priceCents: number;
  /** null when it could not be read: never overwritten blindly. */
  rule: PaymentRule | null;
};

export type PaymentSettings = {
  status: ConnectStatus;
  currency: string;
  /** « À temps » for every service: the cancellation delay already set. */
  cancelLeadMinutes: number;
  services: ServiceRule[];
};
