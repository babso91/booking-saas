import "server-only";

import { createHash } from "node:crypto";

import { cookies } from "next/headers";

import { sendRecovery } from "@/features/auth/data/credentials";
import { authException } from "@/features/auth/data/auth-errors";
import {
  currentSessionId,
  RECOVERY_PROOF_MAX_AGE_SECONDS,
} from "@/features/auth/data/session-proof";
import { AppException } from "@/lib/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// An email takes time to leave, an unknown address none: both wait this long.
const ANSWER_AFTER_MS = 2000;

/**
 * Sends her the link. Only what Auth decides before looking for the account
 * is told (it was not reached, too many requests from here, a robot); the rest, such
 * as an email sent less than a minute ago, would say that it exists.
 */
export async function requestPasswordReset(
  client: AppSupabaseClient,
  email: string,
  redirectTo: string,
  captchaToken?: string,
): Promise<void> {
  const [sent] = await Promise.allSettled([
    sendRecovery(client, email, redirectTo, captchaToken),
    new Promise((resolve) => setTimeout(resolve, ANSWER_AFTER_MS)),
  ]);
  if (sent.status === "fulfilled") return;

  const cause = (sent.reason as AppException).cause as
    { code?: string; status?: number } | undefined;
  if (
    cause?.code === "over_request_rate_limit" ||
    cause?.code === "captcha_failed" ||
    !cause?.status
  ) {
    throw sent.reason;
  }
  console.error("Password reset email not sent", cause.code ?? cause.status);
}

/** The session her link opened within the hour, or `reset_link_invalid`. */
async function requireResetSession(client: AppSupabaseClient): Promise<void> {
  const { data, error } = await client.auth.getUser();
  // Auth away is not a dead link: she keeps it, and tries again.
  if (error && (!error.status || error.status >= 500)) throw error;
  if (data.user?.email_confirmed_at) {
    const { amr } = await currentSessionId(client, data.user.id);
    const since = Date.now() / 1000 - RECOVERY_PROOF_MAX_AGE_SECONDS;
    // "recovery": through /auth/callback; "otp": the token itself. Either
    // way a link from her mailbox.
    const proven = amr.some(
      ({ method, timestamp }) =>
        (method === "recovery" || method === "otp") && timestamp >= since,
    );
    if (proven) return;
  }
  throw new AppException("reset_link_invalid");
}

// Which token this browser already used up: trying again after a failure
// further on goes on in its session, never in another account's.
const USED_COOKIE = "higani_reset";
const fingerprint = (tokenHash: string) =>
  createHash("sha256").update(tokenHash, "utf8").digest("hex");

/** Uses the token up, or finds the session its link opened. */
export async function openResetSession(
  client: AppSupabaseClient,
  tokenHash?: string,
): Promise<void> {
  if (!tokenHash) return requireResetSession(client);

  const jar = await cookies();
  if (jar.get(USED_COOKIE)?.value === fingerprint(tokenHash)) {
    return requireResetSession(client);
  }
  const { error } = await client.auth.verifyOtp({
    type: "recovery",
    token_hash: tokenHash,
  });
  if (error) {
    if (!error.status || error.status >= 500 || error.status === 429)
      throw authException(error);
    throw new AppException("reset_link_invalid");
  }
  jar.set(USED_COOKIE, fingerprint(tokenHash), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: RECOVERY_PROOF_MAX_AGE_SECONDS,
  });
}

/** For /nouveau-mot-de-passe: the form, or « ce lien n'est plus valable ». */
export async function canResetPassword(): Promise<boolean> {
  try {
    await requireResetSession(await createServerSupabaseClient());
    return true;
  } catch (error) {
    if (error instanceof AppException && error.code === "reset_link_invalid")
      return false;
    throw error;
  }
}
