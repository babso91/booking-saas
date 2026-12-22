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
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});
