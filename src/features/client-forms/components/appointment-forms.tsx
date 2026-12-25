"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { useHeightTween } from "@/components/ui/motion";
import { Notice } from "@/components/ui/notice";
import {
  requestKeyFor,
  type RequestKey,
} from "@/features/agenda/client/request-id";
import type { AgendaAppointmentDto } from "@/features/agenda/data/agenda";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { shortDate, timeOf } from "@/features/client-hub/client/format";
import { hubAppointmentPath } from "@/features/client-hub/links";
import type { ClientRecordDto } from "@/features/crm/types";
import { useClientWords } from "@/features/experience/studio/wording";
import {
  buildSmsUri,
  buildWhatsAppUrl,
} from "@/features/travel-zones/lib/quick-contact";

import { answerWords, typeset } from "../engine";
import { useFormsActions } from "../forms-actions";
import type { ProFormAssignmentDto, VisitFormsDto } from "../types";
import styles from "./forms.module.css";

const link =
  "inline-flex min-h-11 w-fit cursor-pointer items-center gap-1.5 text-left text-[14px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink disabled:cursor-default disabled:opacity-50";

const says: Record<ProFormAssignmentDto["status"], string> = {
  assigned: "En attente de sa réponse",
  submitted: "Réponse reçue, à lire",
  under_review: "Réponse reçue, à lire",
  completed: "Réponse lue",
  expired: "Pas rempli avant le rendez-vous",
  revoked: "Plus demandé",
};

/**
 * The questions of one visit, on the professional's side: one is sent, the
 * client is told by hand (no e-mail leaves for it), then the answers are read
 * exactly as they were given.
 */
export function AppointmentForms({
  appointment,
  timeZone,
  businessName,
  ahead,
}: {
  appointment: AgendaAppointmentDto;
  timeZone?: string;
  businessName?: string;
  /** Confirmed and not begun: something can still be asked. */
  ahead: boolean;
}) {
  const actions = useFormsActions();
  const { theClient } = useClientWords();
  const [data, setData] = useState<VisitFormsDto | null>(null);
  const [unread, setUnread] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const [run, setRun] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  /** The ones to send are shown, when there are several. */
  const [choosing, setChoosing] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  /** Her space is still closed: what to open before sending. */
  const [closed, setClosed] = useState<{
    versionId: string;
    email: string | null;
    withdrawn: boolean;
  } | null>(null);
  const key = useRef<RequestKey | null>(null);
  const box = useRef<HTMLElement>(null);
  useHeightTween(
    box,
    `${reading}:${choosing}:${closed?.versionId}:${data?.assignments.map(({ version }) => version)}`,
  );

  const appointmentId = appointment.id;
  const clientId = appointment.client.id;
  useEffect(() => {
    let live = true;
    void callAction(() => actions.readVisitFormsAction({ appointmentId })).then(
      (result) => {
        if (!live) return;
        setBusy(null);
        if (result.ok) setData(result.data);
        // A teammate has no part in the forms: nothing to say about them.
        setUnread(!result.ok && result.error.code !== "permission_denied");
      },
    );
    return () => {
      live = false;
    };
  }, [actions, appointmentId, run]);

  /** One change, sent once whatever the network does, then read again. */
  async function change(
    what: string,
    call: (requestId: string) => Promise<{ ok: true } | { ok: false }>,
  ) {
    const sent = requestKeyFor(key.current, what);
    key.current = sent;
    const result = await callAction(
      () => call(sent.id) as ReturnType<typeof actions.assignVisitFormAction>,
    );
    if (result.ok) key.current = null;
    else setError(result.error);
    if (result.ok || result.error.code !== "network") setRun((n) => n + 1);
    else setBusy(null);
    return result.ok;
  }

  async function send(versionId: string, email?: string) {
    if (busy) return;
    setBusy(versionId);
    setError(null);
    if (email) {
      const opened = await callAction(() =>
        actions.setClientHubAccessAction({
          clientId,
          granted: true,
          expectedEmail: email,
        }),
      );
      if (!opened.ok) {
        // Another address meanwhile: never opened for one that was not shown.
        setClosed(null);
        setError(opened.error);
        setBusy(null);
        return;
      }
    } else {
      const [record, access] = await Promise.all([
        callAction(() => actions.getClientRecordAction({ clientId })),
        callAction(() => actions.getClientHubAccessAction({ clientId })),
      ]);
      const failed = [record, access].find((result) => !result.ok);
      if (failed && !failed.ok) setError(failed.error);
      else if (record.ok && access.ok && !access.data.granted)
        setClosed({
          versionId,
          email: record.data.email,
          withdrawn: access.data.withdrawn,
        });
      if (!record.ok || !access.ok || !access.data.granted) {
        setBusy(null);
        return;
      }
    }
    setClosed(null);
    setChoosing(false);
    await change(`send:${versionId}`, (requestId) =>
      actions.assignVisitFormAction({
        appointmentId,
        templateVersionId: versionId,
        requestId,
      }),
    );
  }

  const act = (
    item: ProFormAssignmentDto,
    kind: "revokeVisitFormAction" | "reviewVisitFormAction",
  ) => {
    if (busy) return;
    setBusy(item.assignmentId);
    setError(null);
    void change(`${kind}:${item.assignmentId}:${item.version}`, (requestId) =>
      actions[kind]({
        assignmentId: item.assignmentId,
        expectedVersion: item.version,
        requestId,
      }),
    );
  };

  const items = data?.assignments ?? [];
  const toSend = ahead
    ? (data?.templates.filter(
        ({ title }) =>
          !items.some(
            (item) => item.title === title && item.status !== "revoked",
          ),
      ) ?? [])
    : [];
  if (unread && !data)
    return (
      <p className="text-[14px] text-ink-soft">
        Les questions de ce rendez-vous n’ont pas pu être lues.{" "}
        <button
          type="button"
          className={link}
          onClick={() => setRun((n) => n + 1)}
        >
          Les relire
        </button>
      </p>
    );
  if (!error && !items.length && !toSend.length) return null;
  const copy = error && describeError(error);
  const waiting = items.some(({ status }) => status === "assigned");

  return (
    <section
      ref={box}
      aria-label="Questionnaires"
      className="flex flex-col gap-3"
    >
      <h3 className="text-[15px] font-semibold text-ink">
        Questions avant le rendez-vous
      </h3>
      {copy ? (
        <Notice
          tone={error.code === "network" ? "offline" : "error"}
          title={copy.title}
          action={
            <button
              type="button"
              className={link}
              onClick={() => {
                setError(null);
                setRun((n) => n + 1);
              }}
            >
              Actualiser
            </button>
          }
        >
          {copy.message}
        </Notice>
      ) : null}

      {items.map((item) => {
        const toRead = ["submitted", "under_review"].includes(item.status);
        const open = reading === item.assignmentId;
        return (
          <article key={item.assignmentId} className={styles.sheet}>
            <div className={styles.slipHead}>
              <h4>{item.title}</h4>
              <p data-new={toRead || undefined}>{says[item.status]}</p>
              {item.status === "assigned" && ahead ? (
                <button
                  type="button"
                  className={link}
                  disabled={busy !== null}
                  onClick={() => act(item, "revokeVisitFormAction")}
                >
                  Ne plus le demander
                </button>
              ) : null}
              {item.submission ? (
                <button
                  type="button"
                  className={link}
                  aria-expanded={open}
                  onClick={() => setReading(open ? null : item.assignmentId)}
                >
                  {open ? "Refermer" : "Lire les réponses"}
                </button>
              ) : null}
            </div>
            {open && item.submission ? (
              <>
                <dl className={styles.answers}>
                  {item.submission.fields.map((field) => {
                    const answer = item.submission!.answers.find(
                      ({ fieldId }) => fieldId === field.id,
                    );
                    return answer ? (
                      <div key={field.id}>
                        <dt>{typeset(field.label)}</dt>
                        <dd>
                          {field.type === "attestation" ? (
                            <>
                              <CheckIcon size={16} className="mt-1 shrink-0" />
                              <span>
                                {typeset(`« ${answer.attestedText} »`)}
                                {answer.attestedAt && timeZone ? (
                                  <small>
                                    Coché le{" "}
                                    {shortDate(answer.attestedAt, timeZone)} à{" "}
                                    {timeOf(answer.attestedAt, timeZone)}
                                  </small>
                                ) : null}
                              </span>
                            </>
                          ) : (
                            answerWords(field, answer.value)
                          )}
                        </dd>
                      </div>
                    ) : null;
                  })}
                </dl>
                {toRead ? (
                  <div className={styles.sheetFoot}>
                    <Button
                      size="md"
                      fullWidth
                      state={busy === item.assignmentId ? "loading" : "idle"}
                      onClick={() => act(item, "reviewVisitFormAction")}
                    >
                      C’est lu
                    </Button>
                  </div>
                ) : null}
              </>
            ) : null}
          </article>
        );
      })}

      {waiting && ahead ? (
        <Tell
          clientId={clientId}
          businessName={businessName}
          path={hubAppointmentPath(data!.businessId, appointmentId)}
        />
      ) : null}

      {closed ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4 text-[14.5px] leading-relaxed text-ink-soft">
          {closed.withdrawn ? (
            <p>
              Tu as fermé l’espace en ligne de {theClient}. Pour lui envoyer des
              questions, ouvre-le de nouveau depuis sa fiche.
            </p>
          ) : closed.email ? (
            <>
              <p>
                On répond depuis son espace en ligne, avec un code reçu à{" "}
                <b className="wrap-anywhere text-ink">{closed.email}</b>. Est-ce
                bien son adresse ?
              </p>
              <p>
                L’espace montre aussi ses rendez-vous et ses points, jamais tes
                notes.
              </p>
              <Button
                size="md"
                state={busy ? "loading" : "idle"}
                onClick={() => void send(closed.versionId, closed.email!)}
              >
                Ouvrir son espace et envoyer
              </Button>
            </>
          ) : (
            <p>
              Il manque son adresse e-mail : c’est elle qui permet de répondre
              en ligne. Ajoute-la à sa fiche, puis reviens ici.
            </p>
          )}
          <div className="flex flex-wrap gap-x-5">
            {closed.withdrawn || !closed.email ? (
              <Link href={`/app/clients/${clientId}`} className={link}>
                Ouvrir sa fiche
              </Link>
            ) : null}
            <button
              type="button"
              className={link}
              onClick={() => setClosed(null)}
            >
              Pas maintenant
            </button>
          </div>
        </div>
      ) : toSend.length && !choosing && (toSend.length > 1 || items.length) ? (
        <Button
          variant="secondary"
          size="md"
          fullWidth
          onClick={() => setChoosing(true)}
        >
          Envoyer {items.length ? "un autre" : "un"} questionnaire
        </Button>
      ) : (
        toSend.map(({ templateVersionId, title }) => (
          <Button
            key={templateVersionId}
            variant="secondary"
            size="md"
            fullWidth
            state={busy === templateVersionId ? "loading" : "idle"}
            disabled={busy !== null && busy !== templateVersionId}
            onClick={() => void send(templateVersionId)}
            className="h-auto min-h-11 py-2 wrap-anywhere"
          >
            {typeset(`Envoyer « ${title} »`)}
          </Button>
        ))
      )}
    </section>
  );
}

/** Nothing leaves on its own for a form: the message is ready, sent by hand. */
function Tell({
  clientId,
  businessName,
  path,
}: {
  clientId: string;
  businessName?: string;
  path: string;
}) {
  const { getClientRecordAction } = useFormsActions();
  const { theClient } = useClientWords();
  const [record, setRecord] = useState<ClientRecordDto | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    void callAction(() => getClientRecordAction({ clientId })).then(
      (result) => {
        if (live && result.ok) setRecord(result.data);
      },
    );
    return () => {
      live = false;
    };
  }, [clientId, getClientRecordAction]);

  // Only shown once the visit was read: the address is the one in use here.
  const url = window.location.origin + path;
  const message = `Bonjour${record?.firstName ? ` ${record.firstName}` : ""}, j’ai quelques questions avant votre rendez-vous${businessName ? ` avec ${businessName}` : ""}. Vous pouvez y répondre ici : ${url}`;
  const whatsApp = buildWhatsAppUrl(record?.phone, message);
  const sms = buildSmsUri(record?.phone, message);

  return (
    <div className="text-[14px] leading-relaxed text-ink-soft">
      <p>
        Aucun e-mail ne part tout seul : préviens {theClient}, le message est
        déjà écrit.
      </p>
      <div className="flex flex-wrap items-center gap-x-5">
        {whatsApp ? (
          <a href={whatsApp} target="_blank" rel="noopener" className={link}>
            WhatsApp
          </a>
        ) : null}
        {sms ? (
          <a href={sms} className={link}>
            SMS
          </a>
        ) : null}
        <button
          type="button"
          className={link}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied("yes");
            } catch {
              setCopied("failed");
            }
          }}
        >
          {copied === "yes" ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
          {copied === "yes" ? "Lien copié" : "Copier le lien"}
        </button>
      </div>
      {copied === "failed" ? (
        <p role="status" className="wrap-anywhere select-all text-ink">
          {url}
        </p>
      ) : null}
    </div>
  );
}
