"use client";

import { animate } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type PointerEvent } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { ArrowRightIcon, MailIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { PasswordField } from "@/components/ui/password-field";
import {
  requestPasswordResetAction,
  signInAction,
} from "@/features/auth/actions/auth";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useHumanCheck } from "@/features/auth/client/human-check";
import {
  firstFieldErrors,
  signInSchema,
  type FieldErrors,
} from "@/features/auth/schemas";

import { useDoor } from "@/features/auth/door/door";
import doorStyles from "@/features/auth/door/door.module.css";
import { Pause, PAUSE } from "@/features/auth/door/pause";

import { AuthHeading } from "./auth-heading";
import { ErrorNotice } from "./error-notice";
import { ForgotPassword } from "./forgot-password";

type Field = "email" | "password";

/** What the sky says of each wrong password; after them, a pause. */
const REFUSALS = ["Nope.", "Toujours pas.", "Sérieux, bro\u00a0?", "Bruh."];

/** Filled by hand or by a password manager, which some browsers hide until a tap. */
function filled(input: HTMLInputElement | null) {
  if (!input) return false;
  if (input.value.trim()) return true;
  try {
    return input.matches(":autofill");
  } catch {
    return false;
  }
}

export function LoginForm({
  callbackFailed = false,
  forgotten = false,
  invitationToken,
  signIn = signInAction,
  requestReset = requestPasswordResetAction,
}: {
  callbackFailed?: boolean;
  /** Opens on the request for a new password. */
  forgotten?: boolean;
  /** From her invitation link: accepted once her password is proven. */
  invitationToken?: string;
  /** The preview answers its own. */
  signIn?: typeof signInAction;
  requestReset?: typeof requestPasswordResetAction;
}) {
  const router = useRouter();
  const [values, setValues] = useState({ email: "", password: "" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<UiError | null>(null);
  const [showCallbackError, setShowCallbackError] = useState(callbackFailed);
  const [state, setState] = useState<ButtonState>("idle");
  const [shakeKey, setShakeKey] = useState(0);
  const [forgot, setForgot] = useState(forgotten);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const door = useDoor();
  const human = useHumanCheck();
  const shyRef = useRef<HTMLDivElement>(null);
  const refusals = useRef(0);
  const [paused, setPaused] = useState(0);
  const dodges = useRef({ count: 0, right: false });
  const complete = Boolean(values.email.trim() && values.password);

  /** Steps aside, to the other end of its line. */
  function dodge() {
    const button = shyRef.current;
    if (!button || !door) return;
    door.missing();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    dodges.current.right = !dodges.current.right;
    const room = button.parentElement!.clientWidth - button.offsetWidth;
    animate(
      button,
      { x: dodges.current.right ? room : 0 },
      { type: "spring", bounce: 0.35, duration: 0.5 },
    );
  }

  // Under a mouse it goes before the click, three times at most: a game, never
  // a wall. A finger or the keyboard always reaches it.
  function handleApproach(event: PointerEvent) {
    if (event.pointerType !== "mouse" || state !== "idle") return;
    if (filled(emailRef.current) && filled(passwordRef.current)) return;
    if (dodges.current.count >= 3) return;
    dodges.current.count += 1;
    dodge();
  }

  function update(field: Field, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    door?.typed(next.email, next.password);
    if (next.email.trim() && next.password) {
      dodges.current = { count: 0, right: false };
      if (shyRef.current && !complete)
        animate(shyRef.current, { x: 0 }, { duration: 0.4, ease: "easeOut" });
    }
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;

    const parsed = signInSchema.safeParse(values);
    if (!parsed.success) {
      const errors = firstFieldErrors<Field>(parsed.error);
      setFieldErrors(errors);
      setShakeKey((key) => key + 1);
      if (!complete) dodge();
      (errors.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setFormError(null);
    setShowCallbackError(false);
    setState("loading");
    door?.wait();

    const captchaToken = await human.prove();
    const result = await callAction(() =>
      signIn({ ...parsed.data, invitationToken, captchaToken }),
    );

    if (!result.ok) {
      setState("idle");
      setFormError(result.error);
      if (result.error.code === "invalid_credentials") {
        setShakeKey((key) => key + 1);
        const word = REFUSALS[refusals.current++];
        if (word) {
          door?.refuse(word, 0.4 + refusals.current * 0.15);
          passwordRef.current?.select();
        } else {
          door?.away();
          setPaused(PAUSE);
        }
      } else if (result.error.retryAfterSeconds) {
        door?.away();
        setPaused(result.error.retryAfterSeconds);
      } else door?.calm();
      return;
    }

    // The server decides where this account goes ("/onboarding" or "/app");
    // the route guards confirm it on arrival.
    setState("success");
    const destination = result.data.next;
    if (door) {
      router.prefetch(destination);
      door.open(() => router.replace(destination));
    } else window.setTimeout(() => router.replace(destination), 450);
  }

  function resume() {
    refusals.current = 0;
    setPaused(0);
    setFormError(null);
    update("password", "");
    door?.calm();
    passwordRef.current?.focus();
  }

  if (forgot) {
    return (
      <ForgotPassword
        email={values.email}
        request={requestReset}
        onBack={(email) => {
          update("email", email);
          setFormError(null);
          setForgot(false);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 lg:gap-9">
      {paused ? <Pause seconds={paused} onEnd={resume} /> : null}
      <AuthHeading
        title={
          <>
            Bon retour. <em className="block">Tu es chez toi.</em>
          </>
        }
      />

      <form
        noValidate
        onSubmit={handleSubmit}
        className="flex animate-rise flex-col gap-5 [animation-delay:60ms]"
        aria-describedby={formError ? "login-error" : undefined}
      >
        {showCallbackError && !formError ? (
          <Notice tone="warning" title="Lien expiré ou déjà utilisé">
            Ce lien de confirmation ne fonctionne plus. Connecte-toi : si ton
            email n’est pas encore confirmé, on te le dira.
          </Notice>
        ) : null}

        {formError ? (
          <div id="login-error">
            <ErrorNotice
              error={formError}
              action={
                formError.code === "network" ? (
                  <button
                    type="submit"
                    className="cursor-pointer text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                  >
                    Réessayer
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : null}

        <TextField
          ref={emailRef}
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="toi@exemple.fr"
          leadingIcon={<MailIcon size={19} />}
          value={values.email}
          onChange={(event) => update("email", event.target.value)}
          error={fieldErrors.email}
          shakeKey={shakeKey}
          disabled={state === "success"}
        />

        <div className="flex flex-col gap-2">
          <PasswordField
            ref={passwordRef}
            label="Mot de passe"
            name="password"
            autoComplete="current-password"
            enterKeyHint="go"
            value={values.password}
            onChange={(event) => update("password", event.target.value)}
            error={fieldErrors.password}
            shakeKey={shakeKey}
            disabled={state === "success"}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setForgot(true)}
              className="-mr-2 cursor-pointer rounded-lg px-2 py-1.5 text-[14px] text-ink-soft underline-offset-4 hover:text-ink hover:underline"
            >
              Mot de passe oublié ?
            </button>
          </div>
        </div>

        {human.field}
        <div
          ref={shyRef}
          className={doorStyles.shy}
          data-shy={(door && !complete && state === "idle") || undefined}
          onPointerEnter={handleApproach}
        >
          <Button
            type="submit"
            fullWidth
            state={state}
            loadingLabel="Connexion…"
            successLabel="Bienvenue"
            icon={<ArrowRightIcon size={18} />}
            className="mt-1"
          >
            Se connecter
          </Button>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {state === "loading"
            ? "Connexion en cours"
            : state === "success"
              ? "Connexion réussie. Redirection vers ton espace."
              : ""}
        </p>
      </form>

      <p className="animate-rise text-center text-[15px] text-ink-soft [animation-delay:120ms]">
        Pas encore de compte ?{" "}
        <Link
          href={
            invitationToken
              ? { pathname: "/signup", query: { invitation: invitationToken } }
              : "/signup"
          }
          className="font-semibold text-ink underline decoration-line-strong decoration-1 underline-offset-4 transition-colors hover:decoration-ink"
        >
          Crée ton espace
        </Link>
      </p>
    </div>
  );
}
