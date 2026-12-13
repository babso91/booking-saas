"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { callAction } from "@/features/auth/client/call-action";

import {
  getAppointmentTravelDetailsAction,
  markAppointmentEnRouteAction,
} from "../actions/travel";
import {
  buildEnRouteMessage,
  buildMapsDirectionsUrl,
  buildReminderMessage,
  buildSmsUri,
  buildWhatsAppUrl,
} from "../lib/quick-contact";
import { formatArrivalWindow } from "../lib/travel-matching";

export type FieldQuickActionsProps = {
  appointmentId: string;
  businessName: string;
  clientDisplayName: string;
  clientPhone?: string | null;
  serviceName: string;
  dateLabel: string;
  startTimeLabel: string;
  serviceAddress?: string | null;
  accessNotes?: string | null;
  arrivalWindowMinutes?: number;
  etaMinutes?: number;
  status: string;
  enRouteNotifiedAt?: string | null;
  /** When true, loads client phone & travel details from the server on mount. */
  lazyLoad?: boolean;
};

/**
 * Zero-cost 1-tap pro actions in the appointment drawer:
 * - "Je suis en route (~15 min)" via WhatsApp or native SMS (0€ SMS credit)
 * - "Rappel RDV" via WhatsApp or native SMS (0€ SMS credit)
 * - "Itinéraire GPS" (Google Maps universal link) when an address is attached
 */
export function FieldQuickActions({
  appointmentId,
  businessName,
  clientDisplayName,
  clientPhone: initialClientPhone,
  serviceName,
  dateLabel,
  startTimeLabel,
  serviceAddress: initialServiceAddress,
  accessNotes: initialAccessNotes,
  arrivalWindowMinutes: initialArrivalWindowMinutes = 0,
  etaMinutes = 15,
  status,
  enRouteNotifiedAt: initialEnRouteAt,
  lazyLoad = false,
}: FieldQuickActionsProps) {
  const [clientPhone, setClientPhone] = useState<string | null | undefined>(
    initialClientPhone,
  );
  const [serviceAddress, setServiceAddress] = useState<
    string | null | undefined
  >(initialServiceAddress);
  const [accessNotes, setAccessNotes] = useState<string | null | undefined>(
    initialAccessNotes,
  );
  const [arrivalWindowMinutes, setArrivalWindowMinutes] = useState<number>(
    initialArrivalWindowMinutes,
  );
  const [enRouteAt, setEnRouteAt] = useState<string | null>(
    initialEnRouteAt ?? null,
  );

  useEffect(() => {
    if (!lazyLoad) return;
    let cancelled = false;
    void callAction(() =>
      getAppointmentTravelDetailsAction({ appointmentId }),
    ).then((res) => {
      if (cancelled || !res.ok || !res.data) return;
      setClientPhone(res.data.clientPhone);
      setServiceAddress(res.data.serviceAddress);
      setAccessNotes(res.data.accessNotes);
      setArrivalWindowMinutes(res.data.arrivalWindowMinutes);
      setEnRouteAt(res.data.enRouteNotifiedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [appointmentId, lazyLoad]);

  const firstName = clientDisplayName.trim().split(/\s+/)[0] ?? "";
  const formattedTime =
    arrivalWindowMinutes > 0
      ? formatArrivalWindow(startTimeLabel, arrivalWindowMinutes)
      : startTimeLabel;

  const enRouteText = buildEnRouteMessage({
    clientFirstName: firstName,
    businessName,
    serviceName,
    etaMinutes,
  });

  const reminderText = buildReminderMessage({
    clientFirstName: firstName,
    businessName,
    serviceName,
    dateLabel,
    timeLabel: formattedTime,
  });

  const enRouteWa = buildWhatsAppUrl(clientPhone, enRouteText);
  const enRouteSms = buildSmsUri(clientPhone, enRouteText);
  const reminderWa = buildWhatsAppUrl(clientPhone, reminderText);
  const reminderSms = buildSmsUri(clientPhone, reminderText);
  const mapsUrl = buildMapsDirectionsUrl(serviceAddress);

  const hasAddress = Boolean(serviceAddress?.trim());
  const hasPhone = Boolean(enRouteWa || enRouteSms);

  if (!hasAddress && !hasPhone) {
    return null;
  }

  async function recordEnRouteTap() {
    if (status !== "confirmed") return;
    const res = await callAction(() =>
      markAppointmentEnRouteAction({ appointmentId }),
    );
    if (res.ok) {
      setEnRouteAt(res.data.enRouteNotifiedAt);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] font-semibold tracking-wide text-ink-muted uppercase">
          Terrain & contact rapide (0 €)
        </p>
        {enRouteAt ? (
          <span className="text-[12px] font-medium text-success-strong">
            Départ signalé
          </span>
        ) : null}
      </div>

      {hasAddress ? (
        <div className="flex flex-col gap-1 text-[14.5px]">
          <p className="font-medium text-ink">{serviceAddress}</p>
          {arrivalWindowMinutes > 0 ? (
            <p className="text-[13.5px] text-ink-soft">
              Fenêtre d’arrivée : {formattedTime}
            </p>
          ) : null}
          {accessNotes ? (
            <p className="whitespace-pre-line text-[13.5px] text-ink-muted">
              Accès : {accessNotes}
            </p>
          ) : null}
          {mapsUrl ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex w-fit items-center text-[13.5px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:text-ink-soft"
            >
              Ouvrir l’itinéraire GPS →
            </a>
          ) : null}
        </div>
      ) : null}

      {hasPhone && status === "confirmed" ? (
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex flex-wrap gap-2">
            {enRouteWa ? (
              <a
                href={enRouteWa}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void recordEnRouteTap()}
                className="flex-1"
              >
                <Button variant="secondary" size="md" fullWidth>
                  En route ~{etaMinutes} min (WhatsApp)
                </Button>
              </a>
            ) : null}
            {enRouteSms ? (
              <a href={enRouteSms} onClick={() => void recordEnRouteTap()}>
                <Button variant="ghost" size="md">
                  SMS
                </Button>
              </a>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {reminderWa ? (
              <a
                href={reminderWa}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1"
              >
                <Button variant="ghost" size="md" fullWidth>
                  Rappel RDV (WhatsApp)
                </Button>
              </a>
            ) : null}
            {reminderSms ? (
              <a href={reminderSms}>
                <Button variant="ghost" size="md">
                  Rappel SMS
                </Button>
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
