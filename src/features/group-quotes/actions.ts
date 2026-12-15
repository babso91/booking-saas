"use server";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import {
  encodeSignedQuoteToken,
  groupQuoteDraftSchema,
} from "@/features/group-quotes/signing";

export async function createSignedQuoteLinkAction(input: unknown) {
  return runBusinessAction(
    groupQuoteDraftSchema,
    input,
    async ({ client, businessId }, draft) => {
      const { data: business, error } = await client
        .from("businesses")
        .select("name, slug")
        .eq("id", businessId)
        .single();

      if (error || !business) {
        throw new Error("Établissement introuvable.");
      }

      const issuedAt = new Date();
      const expiresAt = new Date(
        issuedAt.getTime() + draft.validDays * 24 * 60 * 60 * 1000,
      );

      const token = encodeSignedQuoteToken({
        v: 1,
        businessName: business.name,
        businessSlug: business.slug,
        issuedAt: issuedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        draft,
      });

      return {
        token,
        path: `/devis/${token}`,
        expiresAt: expiresAt.toISOString(),
      };
    },
  );
}
