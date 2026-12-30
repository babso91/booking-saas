import type { PaymentRule } from "@/features/client-payments/contracts";
import { amountOf } from "@/features/public-booking/client/payment-terms";
import type { PaymentSettingsActions } from "@/features/client-payments/payment-settings-actions";
import type { PaymentSettings } from "@/features/client-payments/settings";

const id = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const rows: [string, number, PaymentRule][] = [
  [
    "Pose volume russe",
    9500,
    { mode: "deposit", label: "acompte", unit: "percent", value: 30 },
  ],
  [
    "Rehaussement & teinture",
    6500,
    {
      mode: "card_hold",
      label: "fee",
      unit: "cents",
      value: 2000,
      delayDays: 1,
      automatic: false,
    },
  ],
  ["Remplissage", 5000, { mode: "none" }],
  ["Pose cil à cil", 8000, { mode: "none" }],
  ["Retouche d’un cil", 0, { mode: "none" }],
];

/** Invented rules; `stripe=` in the address chooses where her account stands. */
export const samplePayments = (stripe: string | null): PaymentSettings => ({
  status:
    stripe === "bientot"
      ? "soon"
      : stripe === "aucun"
        ? "none"
        : stripe === "encours" || stripe === "verification"
          ? "started"
          : "ready",
  currency: "EUR",
  cancelLeadMinutes: 1440,
  services: rows.map(([name, priceCents, rule], index) => ({
    id: id(index + 1),
    name,
    priceCents,
    rule,
  })),
});

const wait = <T>(data: T) =>
  new Promise<{ ok: true; data: T }>((done) =>
    setTimeout(() => done({ ok: true, data }), 700),
  );
/** Nothing leaves the preview: closing the form makes the account ready. */
export const samplePaymentActions = (
  stripe: string | null,
): PaymentSettingsActions => ({
  connect: () => {
    const ready = stripe === null || stripe === "pret";
    return wait({
      opened: true,
      ready,
      needs:
        ready || stripe === "verification"
          ? []
          : [{ field: "external_account", error: null, later: false }],
    });
  },
  openForm: ({ node, form, onShown, onExit }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `Aperçu : ${form === "payments" ? "la liste" : "le formulaire"} de Stripe s’affiche ici`;
    button.style.cssText =
      "width:100%;min-height:420px;cursor:pointer;border:1px dashed var(--line-strong);border-radius:16px;color:var(--ink-soft)";
    button.onclick = () => {
      stripe = null;
      onExit();
    };
    const timer = setTimeout(() => {
      node.append(button);
      onShown();
    }, 700);
    return () => {
      clearTimeout(timer);
      button.remove();
    };
  },
  savePaymentRuleAction: (input) => wait((input as { rule: PaymentRule }).rule),
  // Like the server: a service too cheap for the rule keeps its own.
  savePaymentRuleForAllAction: (input) => {
    const { rule } = input as { rule: PaymentRule };
    const skipped = rows.flatMap(([, price], index) =>
      rule.mode !== "none" &&
      amountOf({ ...rule, revision: "" }, price) === null
        ? [id(index + 1)]
        : [],
    );
    return wait({ applied: rows.length - skipped.length, skipped });
  },
});
