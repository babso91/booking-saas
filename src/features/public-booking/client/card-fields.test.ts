import { describe, expect, it } from "vitest";

import { answerOf } from "./card-fields";

describe("what Stripe's answer says about her card", () => {
  it.each(["payment_intent", "setup_intent"])(
    "her bank's check failed or was left (%s): refused, she may try again",
    (intent) => {
      expect(
        answerOf({
          error: {
            type: "invalid_request_error",
            message: "For developers",
            [intent]: { status: "requires_payment_method" },
          },
        }),
      ).toEqual({ status: "refused", message: null });
    },
  );

  it("a refused card keeps the reason Stripe gives her", () => {
    expect(
      answerOf({ error: { type: "card_error", message: "Carte expirée." } }),
    ).toEqual({ status: "refused", message: "Carte expirée." });
  });

  it("an error that leaves a doubt is never a refusal", () => {
    for (const status of ["succeeded", "processing", "requires_action"])
      expect(
        answerOf({
          error: { type: "invalid_request_error", payment_intent: { status } },
        }),
      ).toEqual({ status: "unknown" });
    expect(answerOf({ error: { type: "api_error" } })).toEqual({
      status: "unknown",
    });
  });

  it("without an error, only a finished or running payment is accepted", () => {
    expect(answerOf({ paymentIntent: { status: "succeeded" } }).status).toBe(
      "accepted",
    );
    expect(answerOf({ setupIntent: { status: "processing" } }).status).toBe(
      "accepted",
    );
    expect(answerOf({}).status).toBe("unknown");
  });
});
