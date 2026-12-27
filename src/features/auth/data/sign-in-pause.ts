import "server-only";

import { headers } from "next/headers";

import { trustedClientIp } from "@/lib/client-identity";
import { AppException } from "@/lib/errors";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * Checks a password under the growing pause of supabase/migrations/
 * 20270114100000_sign_in_pause.sql. Throws `rate_limited` with
 * `retryAfterSeconds` while it lasts, whether the account exists or not.
 *
 * When the pause itself cannot be read (no trusted address, the database
 * away), she may still sign in: Supabase Auth keeps its own limit.
 */
export async function withSignInPause(
  email: string,
  check: () => Promise<void>,
): Promise<void> {
  let admin: ReturnType<typeof createAdminSupabaseClient>;
  let ip: string;
  let wait: number;
  try {
    admin = createAdminSupabaseClient();
    ip = trustedClientIp({ headers: await headers() });
    const { data, error } = await admin.rpc("sign_in_begin", {
      p_email: email,
      p_client_ip: ip,
    });
    if (error) throw error;
    wait = data;
  } catch (error) {
    console.error("Sign-in pause unavailable", error);
    return check();
  }
  if (wait > 0) {
    throw new AppException("rate_limited", { retryAfterSeconds: wait });
  }

  const settle = async (proven: boolean) => {
    const { error } = await admin.rpc("sign_in_settle", {
      p_email: email,
      p_client_ip: ip,
      p_proven: proven,
    });
    if (error) console.error("Sign-in attempt not settled", error);
  };

  try {
    await check();
  } catch (error) {
    const code = error instanceof AppException ? error.code : "internal";
    // Auth says "not confirmed" only once the password is right.
    if (code !== "invalid_credentials")
      await settle(code === "email_not_confirmed");
    throw error;
  }
  await settle(true);
}
