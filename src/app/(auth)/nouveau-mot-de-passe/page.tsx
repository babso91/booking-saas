import type { Metadata, Viewport } from "next";

import { resetPasswordAction } from "@/features/auth/actions/auth";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { ResetPassword } from "@/features/auth/components/reset-password";
import { canResetPassword } from "@/features/auth/data/password-reset";

export const viewport: Viewport = { themeColor: "#090b11" };

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  robots: { index: false },
};

// Where the link of a forgotten password lands. The server never sees its
// `#token_hash`: the page is always shown, the action checks everything.
export default async function NewPasswordPage() {
  return (
    <AuthShell>
      <ResetPassword
        proven={await canResetPassword()}
        action={resetPasswordAction}
      />
    </AuthShell>
  );
}
