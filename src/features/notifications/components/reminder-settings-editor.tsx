"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { CrmError } from "@/features/crm/components/crm-error";
import { useClientWords } from "@/features/experience/studio/wording";
import { setReminderChannelAction } from "../actions";

type Channel = "email" | "sms";

const channels = [
  {
    channel: "email",
    title: "Rappel par e-mail",
    text: "Envoyé quand le rendez-vous a une adresse e-mail.",
  },
  {
    channel: "sms",
    title: "Rappel par SMS",
    text: "Envoyé aux mobiles français, si ton abonnement comprend des SMS.",
  },
] as const satisfies { channel: Channel; title: string; text: string }[];

export function ReminderSettingsEditor({
  businessId,
  initial,
}: {
  businessId: string;
  initial: Record<Channel, boolean>;
}) {
  const id = useId();
  const { clients } = useClientWords();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState<Channel | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const busy = useRef(false);

  async function toggle(channel: Channel) {
    if (busy.current) return;
    busy.current = true;
    const enabled = !saved[channel];
    setPending(channel);
    setError(null);
    setDone(null);
    try {
      const result = await callAction(() =>
        setReminderChannelAction({ businessId, channel, enabled }),
      );
      if (!result.ok) setError(result.error);
      else {
        setSaved({
          email: result.data.emailRemindersEnabled,
          sms: result.data.smsRemindersEnabled,
        });
        setDone(
          `Rappels par ${channel === "email" ? "e-mail" : "SMS"} ${enabled ? "activés" : "coupés"}.`,
        );
      }
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  return (
    <div className="flex justify-start">
      <Button size="md" variant="secondary" onClick={() => setOpen(true)}>
        Rappels automatiques
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          if (!busy.current) setOpen(false);
        }}
        title="Rappels automatiques"
        placement="center"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[14px] leading-relaxed text-ink-soft">
            La veille du rendez-vous à 18 h, tes {clients} reçoivent un rappel.
            Choisis comment.
          </p>
          <ul className="flex flex-col divide-y divide-line">
            {channels.map(({ channel, title, text }) => (
              <li key={channel}>
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span
                      id={`${id}-${channel}`}
                      className="text-[15px] font-semibold text-ink"
                    >
                      {title}
                    </span>
                    <span
                      id={`${id}-${channel}-text`}
                      className="text-[13.5px] leading-snug text-ink-muted"
                    >
                      {text}
                    </span>
                  </span>
                  <Switch
                    aria-labelledby={`${id}-${channel}`}
                    aria-describedby={`${id}-${channel}-text`}
                    // Moves at once; goes back if the server refuses.
                    checked={saved[channel] !== (pending === channel)}
                    disabled={pending !== null}
                    onChange={() => void toggle(channel)}
                  />
                </label>
              </li>
            ))}
          </ul>
          <p className="text-[13px] leading-relaxed text-ink-muted">
            Si tu coupes un rappel, ceux qui ne sont pas encore partis ne
            partiront pas. Les e-mails de confirmation, de modification et
            d’annulation continuent.
          </p>
          {error ? (
            <CrmError error={error}>
              Le réglage n’a pas pu être enregistré. Vérifie la connexion puis
              réessaie.
            </CrmError>
          ) : null}
          {done ? <Notice tone="success">{done}</Notice> : null}
        </div>
      </Sheet>
    </div>
  );
}
