"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useHeightTween } from "@/components/ui/motion";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientActions } from "@/features/crm/client/client-actions";
import type { PhoneSuggestionDto } from "@/features/crm/schemas/phone-suggestion";
import type { ClientRecordDto } from "@/features/crm/types";

import { CrmError } from "./crm-error";

const dayGiven = (at: string, timeZone: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    timeZone,
  }).format(new Date(at));

/**
 * The number given while booking online, when it is not the one on the
 * record: nothing is copied until the pro says so, and a number ignored is
 * never proposed again. A failed read shows nothing: the file stands without.
 */
export function PhoneSuggestion({
  clientId,
  phone,
  timezone,
  onAccepted,
}: {
  clientId: string;
  /** The record's own number, that accepting would replace. */
  phone: string | null;
  timezone: string;
  onAccepted: (record: ClientRecordDto) => void;
}) {
  const {
    getClientPhoneSuggestionAction,
    getClientRecordAction,
    acceptClientPhoneSuggestionAction,
    dismissClientPhoneSuggestionAction,
  } = useClientActions();
  const [given, setGiven] = useState<PhoneSuggestionDto | null>(null);
  const [run, setRun] = useState(0);
  const [pending, setPending] = useState<"accept" | "dismiss" | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [said, setSaid] = useState("");
  const busy = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useHeightTween(box, given?.sourceId ?? null);

  // Read again when the record's number changes: it may answer the proposal.
  useEffect(() => {
    let current = true;
    void callAction(() => getClientPhoneSuggestionAction({ clientId })).then(
      (result) => {
        if (current) setGiven(result.ok ? result.data : null);
      },
    );
    return () => {
      current = false;
    };
  }, [clientId, phone, run, getClientPhoneSuggestionAction]);

  async function answer(kind: "accept" | "dismiss") {
    if (busy.current || !given) return;
    busy.current = true;
    setPending(kind);
    setError(null);
    try {
      // The version is read now: the file may have been open for a while.
      const record = await callAction(() =>
        getClientRecordAction({ clientId }),
      );
      if (!record.ok) return setError(record.error);
      const input = {
        clientId,
        sourceId: given.sourceId,
        expectedVersion: record.data.version,
      };
      if (kind === "accept") {
        const result = await callAction(() =>
          acceptClientPhoneSuggestionAction(input),
        );
        if (!result.ok) return failed(result.error);
        setSaid("Numéro ajouté à la fiche.");
        setGiven(null);
        onAccepted(result.data);
      } else {
        const result = await callAction(() =>
          dismissClientPhoneSuggestionAction(input),
        );
        if (!result.ok) return failed(result.error);
        setSaid("Ce numéro ne sera plus proposé.");
        setGiven(null);
      }
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  function failed(reason: UiError) {
    setError(reason);
    // Answered elsewhere, or a newer number since: what is true is read again.
    if (
      reason.code === "phone_suggestion_stale" ||
      reason.code === "stale_client"
    )
      setRun((value) => value + 1);
  }

  return (
    // Its own space below, so an empty answer leaves none behind.
    <div ref={box} className="-mb-4">
      {given ? (
        <section
          aria-label="Numéro donné en réservant"
          className="mb-4 flex flex-col gap-4 rounded-3xl border border-line bg-paper-raised px-5 py-5 motion-safe:animate-rise sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="text-[14px] text-ink-muted">
              Numéro donné en réservant, le {dayGiven(given.givenAt, timezone)}
            </p>
            <p className="mt-0.5 text-[24px] leading-tight font-semibold wrap-anywhere text-ink tabular-nums">
              {given.phone}
            </p>
            {phone ? (
              <p className="mt-1 text-[14px] text-ink-soft">
                Sur la fiche : <span className="tabular-nums">{phone}</span>
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              size="md"
              state={pending === "accept" ? "loading" : "idle"}
              disabled={pending === "dismiss"}
              onClick={() => void answer("accept")}
            >
              {phone ? "Remplacer sur la fiche" : "Ajouter à la fiche"}
            </Button>
            <Button
              size="md"
              variant="ghost"
              state={pending === "dismiss" ? "loading" : "idle"}
              disabled={pending === "accept"}
              onClick={() => void answer("dismiss")}
            >
              Ignorer
            </Button>
          </div>
        </section>
      ) : null}
      {error ? (
        <div className="pb-4">
          <CrmError error={error}>
            Le numéro n’a pas pu être enregistré. Vérifie la connexion puis
            réessaie.
          </CrmError>
        </div>
      ) : null}
      <p className="sr-only" role="status">
        {said}
      </p>
    </div>
  );
}
