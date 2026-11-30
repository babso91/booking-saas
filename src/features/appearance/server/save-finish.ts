"use server";

import { z } from "zod";
import { AppException, toAppError, type ActionResult } from "@/lib/errors";
import { currentSessionState } from "@/features/auth/data/guards";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { finishKey, finishOptions, type Finish } from "../finish";

const inputSchema = z
  .object({
    membershipId: z.uuid(),
    changes: finishOptions
      .partial()
      .strict()
      .refine((v) => Object.keys(v).length > 0),
  })
  .strict();

export async function saveFinish(input: unknown): Promise<ActionResult<null>> {
  try {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) throw new AppException("validation_error");
    const { membershipId, changes } = parsed.data;
    const session = await currentSessionState();
    if (
      session.status !== "ready" ||
      session.business.membershipId !== membershipId
    )
      throw new AppException("context_changed");
    const client = await createServerSupabaseClient();
    const data = Object.fromEntries(
      Object.entries(changes).map(([k, v]) => [
        finishKey(membershipId, k as keyof Finish),
        v,
      ]),
    );
    const { error } = await client.auth.updateUser({ data });
    if (error) throw new AppException("internal", { cause: error });
    return { ok: true, data: null };
  } catch (error) {
    return { ok: false, error: toAppError(error) };
  }
}
