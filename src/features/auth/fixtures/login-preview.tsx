"use client";

import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";

/** Password « faux »: refused; « pause »: the server's long wait. Anything else opens the preview's dashboard. */
const signIn = (async ({ password }: { password: string }) => {
  await new Promise((done) => setTimeout(done, 700));
  if (password === "pause")
    return {
      ok: false,
      error: { code: "rate_limited", message: "", retryAfterSeconds: 120 },
    };
  return password === "faux"
    ? { ok: false, error: { code: "invalid_credentials", message: "" } }
    : { ok: true, data: { next: "/apercu/dashboard" } };
}) as never;

const requestReset = (async () => {
  await new Promise((done) => setTimeout(done, 700));
  return { ok: true, data: { status: "sent" } };
}) as never;

export function LoginPreview() {
  return (
    <AuthShell>
      <LoginForm signIn={signIn} requestReset={requestReset} />
    </AuthShell>
  );
}
