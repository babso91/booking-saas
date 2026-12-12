"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";

import {
  revokeBusinessIcalFeed,
  rotateBusinessIcalFeed,
} from "../data/ical";

export async function rotateIcalFeedAction() {
  const res = await runBusinessAction(
    z.undefined(),
    undefined,
    ({ client, businessId }) => rotateBusinessIcalFeed(client, businessId),
  );
  if (res.ok) revalidatePath("/app/settings/ical");
  return res;
}

export async function revokeIcalFeedAction() {
  const res = await runBusinessAction(
    z.undefined(),
    undefined,
    ({ client, businessId }) => revokeBusinessIcalFeed(client, businessId),
  );
  if (res.ok) revalidatePath("/app/settings/ical");
  return res;
}
