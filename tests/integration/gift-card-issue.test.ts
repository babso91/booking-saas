import { describe, expect, it } from "vitest";

import {
  issueGiftCard,
  redeemGiftCard,
} from "@/features/growth-tools/data/growth";

import { createBusiness, createProfessional } from "./support/fixtures";

describe("gift cards against the real database", () => {
  it("issues a card, then debits it; another business cannot issue here", async () => {
    const owner = await createProfessional("gift-card");
    const business = await createBusiness(owner.userId);
    const card = await issueGiftCard(owner.client, business.id, {
      amountCents: 5000,
      buyerName: "Paul",
      recipientName: "Inès",
      recipientEmail: "ines@client.test",
      personalMessage: "Joyeux anniversaire",
      validMonths: 12,
      requestId: crypto.randomUUID(),
    });
    expect(card).toMatchObject({
      initialAmountCents: 5000,
      remainingAmountCents: 5000,
      currency: "EUR",
      status: "active",
    });

    await redeemGiftCard(owner.client, business.id, {
      giftCardId: card.id,
      amountCents: 2000,
      requestId: crypto.randomUUID(),
    });

    const stranger = await createProfessional("gift-card-other");
    await expect(
      issueGiftCard(stranger.client, business.id, {
        amountCents: 5000,
        buyerName: "Paul",
        recipientName: "Inès",
        validMonths: 12,
        requestId: crypto.randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("the same request makes one card, even sent twice at once; other details are refused", async () => {
    const owner = await createProfessional("gift-card-retry");
    const business = await createBusiness(owner.userId);
    const input = {
      amountCents: 5000,
      buyerName: " Paul ",
      recipientName: "Inès",
      validMonths: 12,
      requestId: crypto.randomUUID(),
    };
    const issue = (change = {}) =>
      issueGiftCard(owner.client, business.id, { ...input, ...change });
    const [first, second] = await Promise.all([issue(), issue()]);
    expect(second.id).toBe(first!.id);
    expect((await issue()).code).toBe(first!.code);
    await expect(issue({ amountCents: 6000 })).rejects.toMatchObject({
      code: "idempotency_conflict",
    });
    expect((await issue({ requestId: crypto.randomUUID() })).id).not.toBe(
      first!.id,
    );
  });

  it("the call without a request id (code online before) still works", async () => {
    const owner = await createProfessional("gift-card-old");
    const business = await createBusiness(owner.userId);
    for (const code of ["HIG-OLDA-AAAA", "HIG-OLDB-BBBB"]) {
      const { error } = await owner.client.rpc("issue_gift_card", {
        p_business_id: business.id,
        p_code: code,
        p_amount_cents: 5000,
        p_buyer_name: "Paul",
        p_recipient_name: "Inès",
        p_valid_months: 12,
      });
      expect(error).toBeNull();
    }
  });
});
