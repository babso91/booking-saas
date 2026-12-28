"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { resetPasswordAction } from "@/features/auth/actions/auth";

import { AuthHeading } from "./auth-heading";
import { NewPasswordForm } from "./new-password-form";

const ANOTHER = { pathname: "/login", query: { oubli: "1" } } as const;

/**
 * From the link of her email: `#token_hash=…`, read once, taken out of the
 * address bar, and only spent when she sends her password (a mail robot that
 * opens the link spends nothing). `proven`: she came by /auth/callback
 * instead, with the session it opened.
 */
export function ResetPassword({
  proven,
  action,
}: {
  proven: boolean;
  action: typeof resetPasswordAction;
}) {
  // undefined: not read yet; null: the address held none.
  const [tokenHash, setTokenHash] = useState<string | null>();

  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get(
        "token_hash",
      );
      if (found) {
        const { pathname, search } = window.location;
        window.history.replaceState(
          window.history.state,
          "",
          pathname + search,
        );
      }
      setTokenHash((known) => found ?? known ?? null);
    };
    read();
    // Another link pasted in the same tab.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!proven && !tokenHash) {
    if (tokenHash === undefined) return null;
    return (
      <div className="flex flex-col gap-8">
        <AuthHeading
          title={
            <>
              Ce lien <em className="block">ne marche plus.</em>
            </>
          }
        >
          Il est valable une heure et ne sert qu’une fois. Demandes-en un
          nouveau, ça prend dix secondes.
        </AuthHeading>
        <Link
          href={ANOTHER}
          className="inline-flex h-14 w-full items-center justify-center rounded-2xl bg-ink text-base font-medium text-paper-raised transition-transform active:scale-[0.985]"
        >
          Recevoir un nouveau lien
        </Link>
      </div>
    );
  }

  return (
    <NewPasswordForm
      title={
        <>
          Nouveau départ. <em className="block">Choisis ton mot de passe.</em>
        </>
      }
      intro="Dès qu’il est enregistré, tes autres appareils sont déconnectés."
      action={({ password }) =>
        action({ password, ...(tokenHash ? { tokenHash } : {}) })
      }
      labels={{
        submit: "Enregistrer et entrer",
        loading: "Enregistrement…",
        success: "C’est enregistré",
      }}
      failure={
        <Link
          href={ANOTHER}
          className="text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4"
        >
          Recevoir un nouveau lien
        </Link>
      }
    />
  );
}
