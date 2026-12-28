"use client";

import Link from "next/link";

import { completeInvitationAction } from "@/features/auth/actions/auth";

import { NewPasswordForm } from "./new-password-form";

/**
 * After the link sent to her address (an account existed already for it):
 * she chooses her password, and her invitation is activated.
 */
export function InvitationPasswordForm() {
  return (
    <NewPasswordForm
      title="Choisis ton mot de passe."
      intro="Ton adresse est confirmée. Choisis le mot de passe de ton compte, puis on prépare ton espace."
      action={completeInvitationAction}
      labels={{
        submit: "Activer mon invitation",
        loading: "Activation…",
        success: "Invitation activée",
      }}
      failure={
        <Link
          href="/login"
          className="text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
        >
          Me connecter
        </Link>
      }
    />
  );
}
