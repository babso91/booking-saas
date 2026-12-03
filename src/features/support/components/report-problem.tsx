"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { callAction, type UiError } from "@/features/auth/client/call-action";
import { ErrorNotice } from "@/features/auth/components/error-notice";
import { reportProblemAction } from "@/features/support/actions/report-problem";

const MIN = 3;
const MAX = 4000;

/**
 * « Signaler un problème » (Higani point 213): she writes what is wrong,
 * where she is; it is mailed to the Higani team with who she is (the
 * server adds it). It opens in place, under what she tapped; what she
 * wrote is kept until it is sent.
 */
export function ReportProblem({ where }: { where: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ready = message.trim().length >= MIN && !sending;
  const fieldError = error?.fieldErrors?.message?.[0];

  const close = () => {
    setOpen(false);
    setSent(false);
    setError(null);
    trigger.current?.focus();
  };

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setError(null);
    const result = await callAction(() =>
      reportProblemAction({ message: message.trim(), where }),
    );
    setSending(false);
    if (result.ok) {
      setMessage("");
      setSent(true);
    } else setError(result.error);
  };

  return (
    <div className="mt-8 border-t border-black/10 pt-4">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="signaler-un-probleme"
        onClick={() => (open ? close() : setOpen(true))}
        className="min-h-11 cursor-pointer text-[13.5px] text-black/60 underline underline-offset-4 hover:text-black"
      >
        Un souci ? Signaler un problème
      </button>
      <div id="signaler-un-probleme">
        <AnimatePresence initial={false}>
          {open ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              onAnimationComplete={() => {
                if (!sent) field.current?.focus({ preventScroll: true });
              }}
              className="overflow-hidden"
            >
              {/* Inner padding: a focus ring is never clipped. */}
              <div className="flex flex-col gap-3 p-1 pt-2">
                {sent ? (
                  <>
                    <p
                      role="status"
                      className="rounded-xl bg-[#E7F6EC] px-3 py-2.5 text-[13.5px] font-medium text-[#14532D]"
                    >
                      Merci, c’est envoyé. L’équipe Higani te répond par e-mail.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSent(false)}
                      className="min-h-11 cursor-pointer self-start text-[13.5px] font-semibold underline underline-offset-4"
                    >
                      Signaler autre chose
                    </button>
                  </>
                ) : (
                  <>
                    <label className="flex flex-col gap-1.5">
                      <span className="text-[14px] font-medium">
                        Ce qui ne va pas
                      </span>
                      <textarea
                        ref={field}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        rows={4}
                        maxLength={MAX}
                        aria-invalid={fieldError ? true : undefined}
                        aria-describedby="signaler-aide"
                        placeholder="Ce que tu faisais, ce que tu attendais, ce qui s’est passé."
                        // 16px: a phone does not zoom into the field.
                        className="w-full resize-y rounded-xl border border-black/15 bg-white px-3 py-2.5 text-[16px] leading-snug outline-none focus:border-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2B3BFF]"
                      />
                    </label>
                    <p
                      id="signaler-aide"
                      className="text-[12.5px] leading-snug text-black/55"
                    >
                      {fieldError ??
                        "Envoyé à l’équipe Higani avec le nom de ton établissement et l’adresse de ton compte, pour qu’on puisse te répondre."}
                    </p>
                    {error && !fieldError ? (
                      <ErrorNotice error={error} />
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void send()}
                        disabled={!ready}
                        className="h-11 cursor-pointer rounded-full bg-[#141414] px-4 text-[14px] font-semibold text-white disabled:cursor-default disabled:bg-black/10 disabled:text-black/60"
                      >
                        {sending ? "Envoi…" : "Envoyer"}
                      </button>
                      <button
                        type="button"
                        onClick={close}
                        className="h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold hover:bg-black/5"
                      >
                        Annuler
                      </button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
