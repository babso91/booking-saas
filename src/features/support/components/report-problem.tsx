"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useRef, useState } from "react";

import { callAction, type UiError } from "@/features/auth/client/call-action";
import { ErrorNotice } from "@/features/auth/components/error-notice";
import { useDashboardPreviewAction } from "@/features/dashboard/preview-context";
import { reportProblemAction } from "@/features/support/actions/report-problem";

const MIN = 3;
const MAX = 4000;

// The Studio keeps its own light colours over any universe; her space
// follows its appearance (light or dark) through its tokens.
const TONES = {
  studio: {
    root: "mt-8 border-t border-black/10 pt-4",
    trigger: "text-black/60 hover:text-black",
    field:
      "border-black/15 bg-white focus:border-black focus-visible:outline-[#2B3BFF]",
    hint: "text-black/55",
    send: "bg-[#141414] text-white disabled:bg-black/10 disabled:text-black/60",
    cancel: "hover:bg-black/5",
  },
  app: {
    root: "",
    trigger: "text-ink-soft hover:text-ink",
    field:
      "border-line bg-paper-raised text-ink focus:border-ink focus-visible:outline-ink",
    hint: "text-ink-muted",
    send: "bg-ink text-paper disabled:bg-line disabled:text-ink-muted",
    cancel: "text-ink hover:bg-ink/5",
  },
} as const;

/**
 * « Signaler un problème » (Higani point 213): she writes what is wrong,
 * where she is; it is mailed to the Higani team with who she is (the
 * server adds it). It opens in place, under what she tapped; what she
 * wrote is kept until it is sent.
 */
export function ReportProblem({
  where,
  tone = "studio",
}: {
  where: string;
  tone?: keyof typeof TONES;
}) {
  const style = TONES[tone];
  const id = useId();
  const preview = useDashboardPreviewAction();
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

  // A preview of her space (sample data): nothing is sent from it.
  if (preview) return null;
  return (
    <div className={style.root}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-form`}
        onClick={() => (open ? close() : setOpen(true))}
        className={`min-h-11 cursor-pointer text-left text-[13.5px] underline underline-offset-4 ${style.trigger}`}
      >
        Un souci ? Signaler un problème
      </button>
      <div id={`${id}-form`}>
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
                        aria-describedby={`${id}-hint`}
                        placeholder="Ce que tu faisais, ce que tu attendais, ce qui s’est passé."
                        // 16px: a phone does not zoom into the field.
                        className={`w-full resize-y rounded-xl border px-3 py-2.5 text-[16px] leading-snug outline-none focus-visible:outline-2 focus-visible:outline-offset-2 ${style.field}`}
                      />
                    </label>
                    <p
                      id={`${id}-hint`}
                      className={`text-[12.5px] leading-snug ${style.hint}`}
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
                        className={`h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold disabled:cursor-default ${style.send}`}
                      >
                        {sending ? "Envoi…" : "Envoyer"}
                      </button>
                      <button
                        type="button"
                        onClick={close}
                        className={`h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${style.cancel}`}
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
