import "server-only";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { moneyBookSchema, type MoneyBook } from "./model";

/** Her book for one month (this one by default). The owner's alone. */
export async function readMoneyBook(
  client: AppSupabaseClient,
  businessId: string,
  month?: string,
): Promise<MoneyBook> {
  const { data, error } = await client.rpc("money_book", {
    p_business_id: businessId,
    p_month: month,
  });
  if (error) throw databaseException(error);
  const book = moneyBookSchema.safeParse(data);
  if (!book.success) throw new AppException("internal", { cause: book.error });
  return book.data;
}
