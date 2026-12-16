"use server";

import { z } from "zod";

import { runBusinessAction } from "@/features/businesses/actions/run-business-action";
import {
  createGroupQuote,
  listGroupQuotes,
  revokeGroupQuote,
} from "@/features/group-quotes/data";
import {
  createGroupQuoteSchema,
  revokeGroupQuoteSchema,
} from "@/features/group-quotes/schemas";

export async function createGroupQuoteAction(input: unknown) {
  return runBusinessAction(
    createGroupQuoteSchema,
    input,
    ({ client, businessId }, data) =>
      createGroupQuote(client, businessId, data),
  );
}

export async function listGroupQuotesAction() {
  return runBusinessAction(z.undefined(), undefined, ({ client, businessId }) =>
    listGroupQuotes(client, businessId),
  );
}

export async function revokeGroupQuoteAction(input: unknown) {
  return runBusinessAction(
    revokeGroupQuoteSchema,
    input,
    ({ client, businessId }, data) =>
      revokeGroupQuote(client, businessId, data.quoteId),
  );
}
