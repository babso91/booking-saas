"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextAreaField, TextField } from "@/components/ui/field";
import { CheckIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { formatDuration } from "@/features/agenda/client/dates";
import { euros } from "@/features/money/model";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { civilDate } from "@/features/client-hub/client/format";
import { canMove } from "@/features/dashboard/route-continuity";
import { useClientWords } from "@/features/experience/studio/wording";
import room from "@/features/money/components/money.module.css";
import {
  parsePriceCents,
  priceInput,
} from "@/features/services/client/service-form";
import { cn } from "@/lib/cn";

import { useRequestActions } from "../client/request-actions";
import type {
  BookingRequestDto,
  BookingRequestStatus,
} from "../schemas/request";
import styles from "./requests.module.css";

const HOUR = 3_600_000;

/** Unanswered past its hour: closed, even before the clock has said so. */
const statusAt = (
  request: BookingRequestDto,
  now: number,
): BookingRequestStatus =>
  request.status === "pending" &&
  request.expiresAt &&
  Date.parse(request.expiresAt) <= now
    ? "expired"
    : request.status;

const answered = {
  approved: "Acceptée",
  declined: "Refusée",
  expired: "Sans réponse",
} as const;

/** "Demandes": who waits for a yes, the most urgent first. */
export function RequestsInbox({
  initialRequests,
  timezone,
  now: serverNow,
}: {
  initialRequests: BookingRequestDto[];
  timezone: string;
  now: number;
}) {
  const look = useDashboardStyle();
  const actions = useRequestActions();
  const { clients } = useClientWords();
  const [requests, setRequests] = useState(initialRequests);
  const [now, setNow] = useState(serverNow);
  const [busy, setBusy] = useState<string | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Her device's clock may be wrong: the server's hour, plus what passed.
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(
      () => setNow(serverNow + performance.now() - start),
      20_000,
    );
    return () => clearInterval(timer);
  }, [serverNow]);

  async function read() {
    const result = await callAction(() => actions.listBookingRequestsAction());
    if (result.ok) setRequests(result.data);
  }

  // Back on the page: new requests, and photos whose links have lapsed.
  const wake = useEffectEvent(() => {
    if (document.visibilityState === "visible" && !busy) void read();
  });
  useEffect(() => {
    const onWake = () => wake();
    document.addEventListener("visibilitychange", onWake);
    return () => document.removeEventListener("visibilitychange", onWake);
  }, []);

  async function answer(
    request: BookingRequestDto,
    send: () => Promise<{ ok: true } | { ok: false; error: UiError }>,
    next: Partial<BookingRequestDto>,
    text: string,
  ) {
    if (busy) return;
    setBusy(request.id);
    setError(null);
    setSaid(null);
    const result = await send();
    if (!result.ok) {
      setError(result.error);
      if (result.error.code !== "network") await read();
      setBusy(null);
      return;
    }
    // The outline is drawn, long enough to be seen.
    if (
      next.status === "approved" &&
      heading.current &&
      canMove(heading.current)
    ) {
      setTaken(request.id);
      await new Promise((done) => setTimeout(done, 420));
      setTaken(null);
    }
    setRequests((all) =>
      all.map((item) => (item.id === request.id ? { ...item, ...next } : item)),
    );
    setSaid(text);
    // The visit it became, among others.
    await read();
    setBusy(null);
    // The card she was on is gone: back up, where the answer is said.
    const title = heading.current;
    title?.focus({ preventScroll: true });
    title?.closest(`.${room.scroll}`)?.scrollTo?.({
      top: 0,
      behavior: canMove(title) ? "smooth" : "auto",
    });
  }

  const accept = (
    request: BookingRequestDto,
    terms: { durationMinutes: number; priceCents: number; note: string },
  ) =>
    answer(
      request,
      () =>
        callAction(() =>
          actions.approveBookingRequestAction({
            bookingRequestId: request.id,
            durationMinutes: terms.durationMinutes,
            priceCents: terms.priceCents,
            proResponseNote: terms.note.trim() || undefined,
          }),
        ),
      {
        status: "approved",
        approvedStartsAt: request.requestedStartsAt,
        approvedDurationMinutes: terms.durationMinutes,
        approvedPriceCents: terms.priceCents,
        proResponseNote: terms.note.trim() || null,
      },
      `C’est oui pour ${request.client.displayName}. Le rendez-vous est dans ton agenda.`,
    );

  const decline = (request: BookingRequestDto, reason: string) =>
    answer(
      request,
      () =>
        callAction(() =>
          actions.declineBookingRequestAction({
            bookingRequestId: request.id,
            reason: reason.trim() || undefined,
          }),
        ),
      { status: "declined", declineReason: reason.trim() || null },
      `C’est non pour ${request.client.displayName}. Le créneau est de nouveau libre.`,
    );

  const waiting = requests
    .filter((request) => statusAt(request, now) === "pending")
    .sort((a, b) => (a.expiresAt ?? "").localeCompare(b.expiresAt ?? ""));
  const past = requests.filter(
    (request) => statusAt(request, now) !== "pending",
  );
  const copy = error ? describeError(error) : null;

  return (
    <div data-look={look} className={cn(room.room, styles[look])}>
      <div
        className={room.scroll}
        tabIndex={0}
        role="region"
        aria-label="Demandes"
      >
        <div className={room.page}>
          <header className={room.head}>
            <h1 ref={heading} tabIndex={-1} className="outline-none">
              Demandes
            </h1>
          </header>
          <div className={cn(room.lists, styles.lists)}>
            <div aria-live="polite" className="empty:hidden">
              {said ? (
                <p className={room.said}>
                  <CheckIcon size={18} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1">{said}</span>
                </p>
              ) : null}
            </div>
            {copy ? (
              <Notice
                tone={error?.code === "network" ? "offline" : "error"}
                title={copy.title}
              >
                {copy.message}
              </Notice>
            ) : null}

            <section
              aria-labelledby="requests-waiting"
              className={cn(room.list, styles.open)}
            >
              <h2 id="requests-waiting">
                À valider
                {waiting.length ? <span>{waiting.length}</span> : null}
              </h2>
              {waiting.length ? (
                <div className={styles.waiting}>
                  {waiting.map((request) => (
                    <Request
                      key={request.id}
                      request={request}
                      timezone={timezone}
                      now={now}
                      busy={busy === request.id}
                      disabled={busy !== null}
                      taken={taken === request.id}
                      onAccept={(terms) => void accept(request, terms)}
                      onDecline={(reason) => void decline(request, reason)}
                      onPhoto={setPhoto}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.nothing}>
                  <p>
                    {past.length
                      ? "Personne n’attend ta réponse. La prochaine demande arrivera ici, et tu recevras un e-mail."
                      : `Tu peux choisir de valider toi-même avant qu’un rendez-vous soit confirmé. Active-le sur une prestation : tes ${clients} t’envoient alors une demande, avec des photos si tu veux.`}
                  </p>
                  {past.length ? null : (
                    <Link href="/app/services">Choisir une prestation</Link>
                  )}
                </div>
              )}
            </section>

            {past.length ? (
              <section aria-labelledby="requests-past" className={room.list}>
                <h2 id="requests-past">Déjà traitées</h2>
                <ul>
                  {past.map((request) => (
                    <Past
                      key={request.id}
                      request={request}
                      status={statusAt(request, now) as keyof typeof answered}
                      timezone={timezone}
                      open={opened === request.id}
                      onToggle={() =>
                        setOpened(opened === request.id ? null : request.id)
                      }
                    />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </div>
      <Sheet
        open={photo !== null}
        onClose={() => setPhoto(null)}
        title="Photo reçue"
        placement="center"
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private link, valid a few minutes
          <img
            src={photo}
            alt="Photo reçue, en grand"
            className="mx-auto max-h-[72dvh] w-auto max-w-full rounded-2xl"
          />
        ) : null}
      </Sheet>
    </div>
  );
}

const inZone = (
  iso: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone, ...options }).format(
    new Date(iso),
  );
const clockTime = (iso: string, timeZone: string) =>
  inZone(iso, timeZone, { hour: "2-digit", minute: "2-digit" });
const longDay = (iso: string, timeZone: string) =>
  inZone(iso, timeZone, { weekday: "long", day: "numeric", month: "long" });

function Request({
  request,
  timezone,
  now,
  busy,
  disabled,
  taken,
  onAccept,
  onDecline,
  onPhoto,
}: {
  request: BookingRequestDto;
  timezone: string;
  now: number;
  busy: boolean;
  disabled: boolean;
  taken: boolean;
  onAccept: (terms: {
    durationMinutes: number;
    priceCents: number;
    note: string;
  }) => void;
  onDecline: (reason: string) => void;
  onPhoto: (url: string) => void;
}) {
  const { client, travel } = request;
  const [mode, setMode] = useState<"answer" | "adjust" | "decline">("answer");
  const [price, setPrice] = useState(() =>
    priceInput(request.requestedPriceCents),
  );
  const [minutes, setMinutes] = useState(() =>
    String(request.requestedDurationMinutes),
  );
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const cents = parsePriceCents(price);
  const tooMuch = cents !== null && cents > request.requestedPriceCents;
  const length = /^\d{1,3}$/.test(minutes.trim()) ? Number(minutes) : NaN;
  const badLength = !(length >= 5 && length <= 720);
  const money = (value: number) => euros(value, request.currency);
  const lowered = cents !== null && cents < request.requestedPriceCents;
  const invalid = cents === null || tooMuch || badLength;
  const title = `request-${request.id}`;

  return (
    <article
      aria-labelledby={title}
      data-taken={taken || undefined}
      className={styles.request}
    >
      <div className={styles.said}>
        <div className={styles.top}>
          <p className={styles.when}>
            <b>{clockTime(request.requestedStartsAt, timezone)}</b>
            <span>{longDay(request.requestedStartsAt, timezone)}</span>
          </p>
          <p className={styles.price}>
            {lowered && !invalid ? (
              <s>{money(request.requestedPriceCents)}</s>
            ) : null}
            <b>{money(invalid ? request.requestedPriceCents : cents)}</b>
            {formatDuration(
              badLength ? request.requestedDurationMinutes : length,
            )}
            {travel?.feeCents ? (
              <span className="block">
                + {money(travel.feeCents)} de déplacement
              </span>
            ) : null}
          </p>
        </div>
        <div className={styles.who}>
          <h3 id={title} className={styles.name}>
            {client.displayName}
          </h3>
          <p>
            {request.serviceName}
            {request.options.map((option) => (
              <span key={option.optionId}> · {option.label}</span>
            ))}
          </p>
          {travel ? (
            <p>
              Chez la personne : {travel.address}, {travel.postalCode}
              {travel.city ? `\u00a0${travel.city}` : ""}
            </p>
          ) : null}
          <p className={styles.contact}>
            {client.phone ? (
              <a href={`tel:${client.phone.replace(/\s/g, "")}`}>
                {client.phone}
              </a>
            ) : null}
            <a href={`mailto:${client.email}`}>{client.email}</a>
          </p>
        </div>
        {request.projectBrief ? (
          <p className={styles.brief}>{request.projectBrief}</p>
        ) : null}
        <Photos request={request} onPhoto={onPhoto} />
      </div>

      <div className={styles.side}>
        <Clock request={request} now={now} timezone={timezone} />
        {mode === "decline" ? (
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              onDecline(reason);
            }}
          >
            <TextAreaField
              label={`Un mot pour ${client.firstName}`}
              optional
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              hint="Il part avec ta réponse, par e-mail."
              placeholder="Par exemple : je ne propose pas ce type de travail."
            />
            <div className={styles.answers}>
              <Button
                type="submit"
                variant="danger"
                state={busy ? "loading" : "idle"}
                loadingLabel="Envoi…"
                disabled={disabled}
              >
                Refuser la demande
              </Button>
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => setMode("answer")}
              >
                Retour
              </Button>
            </div>
          </form>
        ) : (
          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (invalid) return setMode("adjust");
              onAccept({ durationMinutes: length, priceCents: cents, note });
            }}
          >
            {mode === "adjust" ? (
              <>
                <div className={styles.pair}>
                  <TextField
                    label="Prix (€)"
                    inputMode="decimal"
                    autoComplete="off"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    error={
                      cents === null
                        ? "Écris un prix, par exemple 40 ou 40,50."
                        : tooMuch
                          ? `${money(request.requestedPriceCents)} au plus : c’est le prix annoncé.`
                          : undefined
                    }
                  />
                  <TextField
                    label="Durée (min)"
                    inputMode="numeric"
                    autoComplete="off"
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                    error={badLength ? "Entre 5 et 720 minutes." : undefined}
                  />
                </div>
                <TextAreaField
                  label="Note pour toi"
                  optional
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={1000}
                  hint="Elle reste entre toi et ton équipe."
                />
              </>
            ) : null}
            <div className={styles.answers}>
              <Button
                type="submit"
                state={taken ? "success" : busy ? "loading" : "idle"}
                loadingLabel="Un instant…"
                successLabel="Accepté"
                disabled={disabled || (mode === "adjust" && invalid)}
              >
                Accepter
              </Button>
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() => setMode("decline")}
              >
                Refuser
              </Button>
            </div>
            {mode === "answer" ? (
              <button
                type="button"
                className={styles.adjust}
                disabled={disabled}
                onClick={() => setMode("adjust")}
              >
                Baisser le prix ou changer la durée
              </button>
            ) : null}
          </form>
        )}
      </div>
    </article>
  );
}

function Clock({
  request,
  now,
  timezone,
}: {
  request: BookingRequestDto;
  now: number;
  timezone: string;
}) {
  if (!request.expiresAt) return null;
  const end = Date.parse(request.expiresAt);
  const left = end - now;
  const share = left / Math.max(1, end - Date.parse(request.createdAt));
  const today = civilDate(new Date(now).toISOString(), timezone);
  const day = civilDate(request.expiresAt, timezone);
  return (
    <p className={styles.clock} data-soon={left < 3 * HOUR || undefined}>
      <span>
        <b>
          Encore{" "}
          {left >= HOUR
            ? `${Math.floor(left / HOUR)} h`
            : `${Math.max(1, Math.ceil(left / 60_000))} min`}{" "}
          pour répondre.
        </b>{" "}
        Le créneau est gardé jusqu’à{" "}
        {day === today ? "" : `${longDay(request.expiresAt, timezone)}, `}
        {clockTime(request.expiresAt, timezone)}.
      </span>
      <i
        aria-hidden="true"
        style={
          {
            "--left": Math.min(1, Math.max(0, share)),
          } as React.CSSProperties
        }
      />
    </p>
  );
}

function Photos({
  request,
  onPhoto,
}: {
  request: BookingRequestDto;
  onPhoto: (url: string) => void;
}) {
  if (!request.photos.length) return null;
  return (
    <div className={styles.photos}>
      {request.photos.map(({ id, signedUrl }, index) =>
        signedUrl ? (
          <button key={id} type="button" onClick={() => onPhoto(signedUrl)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private link, valid a few minutes */}
            <img
              src={signedUrl}
              alt={`Agrandir la photo ${index + 1} de ${request.client.displayName}`}
            />
          </button>
        ) : (
          <span key={id}>Photo illisible</span>
        ),
      )}
    </div>
  );
}

function Past({
  request,
  status,
  timezone,
  open,
  onToggle,
}: {
  request: BookingRequestDto;
  status: keyof typeof answered;
  timezone: string;
  open: boolean;
  onToggle: () => void;
}) {
  const id = `request-${request.id}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={room.line}
      >
        <span className={room.who}>
          <b>{request.client.displayName}</b>
          <span>
            {request.serviceName} ·{" "}
            {inZone(request.requestedStartsAt, timezone, {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </span>
        <span className={styles.status} data-status={status}>
          {answered[status]}
        </span>
      </button>
      <div
        id={id}
        className={room.fold}
        data-fold={open ? undefined : ""}
        inert={!open}
      >
        <div>
          <div className={styles.more}>
            <p>
              {euros(
                request.approvedPriceCents ?? request.requestedPriceCents,
                request.currency,
              )}
              {", "}
              {formatDuration(
                request.approvedDurationMinutes ??
                  request.requestedDurationMinutes,
              )}
              {request.projectBrief ? ` · ${request.projectBrief}` : ""}
            </p>
            {request.declineReason ? (
              <p>Ton mot : {request.declineReason}</p>
            ) : null}
            {request.proResponseNote ? (
              <p>Ta note : {request.proResponseNote}</p>
            ) : null}
            {status === "expired" ? (
              <p>
                Le délai est passé : le créneau s’est libéré et la personne est
                prévenue.
              </p>
            ) : null}
            {request.appointmentId ? (
              <Link
                href={{
                  pathname: "/app",
                  query: {
                    date: civilDate(
                      request.approvedStartsAt ?? request.requestedStartsAt,
                      timezone,
                    ),
                    rdv: request.appointmentId,
                  },
                }}
              >
                Voir le rendez-vous
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}
