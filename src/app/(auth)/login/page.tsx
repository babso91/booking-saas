import type { Metadata, Viewport } from "next";

import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";

export const viewport: Viewport = { themeColor: "#090b11" };

export const metadata: Metadata = {
  title: "Connexion",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, invitation, oubli } = await searchParams;

  return (
    <AuthShell>
      <LoginForm
        callbackFailed={error === "auth_callback_failed"}
        forgotten={oubli === "1"}
        invitationToken={
          typeof invitation === "string" ? invitation : undefined
        }
      />
    </AuthShell>
  );
}
