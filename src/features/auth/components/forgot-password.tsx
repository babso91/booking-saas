"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { ArrowRightIcon, MailIcon } from "@/components/ui/icons";
import type { requestPasswordResetAction } from "@/features/auth/actions/auth";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useHumanCheck } from "@/features/auth/client/human-check";
import { useDoor } from "@/features/auth/door/door";
import { firstFieldErrors, signInSchema } from "@/features/auth/schemas";

import { AuthHeading } from "./auth-heading";
import { ErrorNotice } from "./error-notice";

const emailOnly = signInSchema.pick({ email: true });

/** Before another email can be asked for, in seconds. */
const AGAIN = 60;

/**
 * In the sign-in page itself, with the address she had typed. What it says is
 * the same whether an account exists or not.
 */
export function ForgotPassword({
  email: typed,
  request,
  onBack,
}: {
  email: string;
  request: typeof requestPasswordResetAction;
  onBack: (email: string) => void;
}) {
  const door = useDoor();
  const human = useHumanCheck();
  const [email, setEmail] = useState(typed);
  const [fieldError, setFieldError] = useState<string>();
  const [formError, setFormError] = useState<UiError | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [again, setAgain] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLDivElement>(null);

  // What she is told, or asked, is read out and one key away.
  useEffect(() => {
    if (sentTo) heading.current?.focus();
    else input.current?.focus();
  }, [sentTo]);
  useEffect(() => {
    if (!again) return;
    const timer = window.setTimeout(() => setAgain(again - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [again]);

  async function send() {
    if (sending) return;
    const parsed = emailOnly.safeParse({ email });
    if (!parsed.success) {
      setFieldError(firstFieldErrors<"email">(parsed.error).email);
      setShakeKey((key) => key + 1);
      input.current?.focus();
      return;
    }
    setFormError(null);
    setSending(true);
    const captchaToken = await human.prove();
    const result = await callAction(() =>
      request({ ...parsed.data, captchaToken }),
    );
    setSending(false);
    if (!result.ok) return setFormError(result.error);
    setSentTo(parsed.data.email);
    setAgain(AGAIN);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  const back = (
    <Button variant="ghost" size="md" onClick={() => onBack(email)}>
      Revenir à la connexion
    </Button>
  );

  if (sentTo) {
    return (
      <div className="flex flex-col gap-6 lg:gap-9">
        <div ref={heading} tabIndex={-1} className="outline-none">
          <AuthHeading
            title={
              <>
                Regarde <em className="block">ta boîte mail.</em>
              </>
            }
          >
            Si un compte existe pour{" "}
            <strong className="font-semibold [overflow-wrap:anywhere] text-ink">
              {sentTo}
            </strong>
            , un lien vient de partir. Il est valable une heure.
          </AuthHeading>
        </div>
        {formError ? <ErrorNotice error={formError} /> : null}
        <p className="text-[15px] leading-relaxed text-ink-soft">
          Rien après quelques minutes ? Regarde dans les spams, ou vérifie
          l’adresse.
        </p>
        {human.field}
        <div className="flex flex-col gap-2">
          <Button
            variant="secondary"
            fullWidth
            state={sending ? "loading" : "idle"}
            loadingLabel="Envoi…"
            disabled={again > 0}
            onClick={send}
          >
            {again > 0 ? `Renvoyer dans ${again} s` : "Renvoyer le lien"}
          </Button>
          <Button variant="ghost" size="md" onClick={() => setSentTo("")}>
            Changer d’adresse
          </Button>
          {back}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 lg:gap-9">
      <AuthHeading
        title={
          <>
            Ça arrive. <em className="block">On t’envoie un lien.</em>
          </>
        }
      />
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {formError ? <ErrorNotice error={formError} /> : null}
        <TextField
          ref={input}
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="toi@exemple.fr"
          leadingIcon={<MailIcon size={19} />}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            door?.typed(event.target.value, "");
            setFieldError(undefined);
          }}
          error={fieldError}
          shakeKey={shakeKey}
        />
        {human.field}
        <Button
          type="submit"
          fullWidth
          state={sending ? "loading" : "idle"}
          loadingLabel="Envoi…"
          icon={<ArrowRightIcon size={18} />}
        >
          M’envoyer le lien
        </Button>
        {back}
      </form>
    </div>
  );
}
