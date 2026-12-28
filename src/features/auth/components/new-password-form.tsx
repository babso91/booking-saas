"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { PasswordField } from "@/components/ui/password-field";
import type { ActionResult } from "@/lib/errors";
import { useDoor } from "@/features/auth/door/door";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import {
  firstFieldErrors,
  PASSWORD_MIN_LENGTH,
  signUpSchema,
  type FieldErrors,
} from "@/features/auth/schemas";

import { AuthHeading } from "./auth-heading";
import { ErrorNotice } from "./error-notice";

const passwordOnly = signUpSchema.pick({ password: true });

/** She holds the mailbox of this account: she chooses its password. */
export function NewPasswordForm({
  title,
  intro,
  action,
  labels,
  failure,
}: {
  title: ReactNode;
  intro: ReactNode;
  action: (input: {
    password: string;
  }) => Promise<ActionResult<{ next: Route }>>;
  labels: { submit: string; loading: string; success: string };
  /** The way out when the link itself is no good. */
  failure: ReactNode;
}) {
  const door = useDoor();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<"password">>({});
  const [formError, setFormError] = useState<UiError | null>(null);
  const [state, setState] = useState<ButtonState>("idle");
  const [shakeKey, setShakeKey] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;

    const parsed = passwordOnly.safeParse({ password });
    if (!parsed.success) {
      setFieldErrors(firstFieldErrors<"password">(parsed.error));
      setShakeKey((key) => key + 1);
      passwordRef.current?.focus();
      return;
    }

    setFormError(null);
    setState("loading");
    door?.wait();
    const result = await callAction(() => action(parsed.data));
    if (!result.ok) {
      setState("idle");
      door?.calm();
      if (result.error.code === "validation_error") {
        setFieldErrors({
          password: `Mot de passe trop simple : au moins ${PASSWORD_MIN_LENGTH} caractères variés.`,
        });
        setShakeKey((key) => key + 1);
        passwordRef.current?.focus();
        return;
      }
      setFormError(result.error);
      return;
    }

    setState("success");
    const destination = result.data.next;
    if (door) {
      router.prefetch(destination);
      door.open(() => router.replace(destination));
    } else window.setTimeout(() => router.replace(destination), 450);
  }

  return (
    <div className="flex flex-col gap-9">
      <AuthHeading title={title}>{intro}</AuthHeading>

      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex animate-rise flex-col gap-5 [animation-delay:60ms]"
      >
        {formError ? (
          <ErrorNotice
            error={formError}
            action={
              [
                "network",
                "internal",
                "rate_limited",
                "session_revocation_failed",
              ].includes(formError.code)
                ? undefined
                : failure
            }
          />
        ) : null}

        <PasswordField
          ref={passwordRef}
          label="Nouveau mot de passe"
          name="password"
          autoComplete="new-password"
          enterKeyHint="go"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (fieldErrors.password) setFieldErrors({});
          }}
          error={fieldErrors.password}
          hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères.`}
          showStrength
          shakeKey={shakeKey}
          disabled={state === "success"}
        />

        <Button
          type="submit"
          fullWidth
          state={state}
          loadingLabel={labels.loading}
          successLabel={labels.success}
          icon={<ArrowRightIcon size={18} />}
          className="mt-1"
        >
          {labels.submit}
        </Button>

        <p className="sr-only" role="status" aria-live="polite">
          {state === "loading"
            ? labels.loading
            : state === "success"
              ? `${labels.success}. On t’emmène dans ton espace.`
              : ""}
        </p>
      </form>
    </div>
  );
}
