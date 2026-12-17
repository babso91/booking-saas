"use server";

import { revalidatePath } from "next/cache";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";

import {
  issueGiftCard,
  redeemGiftCard,
  saveBusinessReviewSettings,
  voidGiftCard,
} from "../data/growth";
import {
  issueGiftCardSchema,
  redeemGiftCardSchema,
  reviewSettingsSchema,
  voidGiftCardSchema,
} from "../schemas/growth";

function revalidateGrowth() {
  revalidatePath("/app/growth");
}

export async function issueGiftCardAction(input: unknown) {
  const res = await runBusinessAction(
    issueGiftCardSchema,
    input,
    ({ client, businessId }, data) => issueGiftCard(client, businessId, data),
  );
  if (res.ok) revalidateGrowth();
  return res;
}

export async function redeemGiftCardAction(input: unknown) {
  const res = await runBusinessAction(
    redeemGiftCardSchema,
    input,
    ({ client, businessId }, data) => redeemGiftCard(client, businessId, data),
  );
  if (res.ok) revalidateGrowth();
  return res;
}

export async function voidGiftCardAction(input: unknown) {
  const res = await runBusinessAction(
    voidGiftCardSchema,
    input,
    ({ client, businessId }, data) =>
      voidGiftCard(client, businessId, data.giftCardId),
  );
  if (res.ok) revalidateGrowth();
  return res;
}

export async function saveReviewSettingsAction(input: unknown) {
  const res = await runBusinessAction(
    reviewSettingsSchema,
    input,
    ({ client, businessId }, data) =>
      saveBusinessReviewSettings(client, businessId, data),
  );
  if (res.ok) revalidateGrowth();
  return res;
}
