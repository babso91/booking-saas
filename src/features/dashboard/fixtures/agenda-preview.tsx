"use client";

import { DateJump } from "@/features/agenda/components/date-jump";
import {
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from "react";
import { Sheet } from "@/components/ui/sheet";
import { shiftAnchor, visibleRange } from "@/features/agenda/client/dates";
import { restrictToDays } from "@/features/agenda/client/layout";
import { zoneOf } from "@/features/agenda/client/zone";
import { AppointmentDetails } from "@/features/agenda/components/appointment-details";
import {
  AppointmentForm,
  type ServicesState,
} from "@/features/agenda/components/appointment-form";
import { BlockForm } from "@/features/agenda/components/block-form";
import type {
  AgendaAppointmentDto,
  AgendaBlockDto,
  AgendaDto,
} from "@/features/agenda/data/agenda";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { addDaysToLocalDate } from "@/lib/time/local-date";
import type { StudioAgendaProps, StudioView } from "../agenda/studio-agenda";
import { useSamplePosition } from "./use-sample-position";

export type AgendaPreviewProps = {
  week: AgendaDto;
  date: string;
  now: number;
  initialView: StudioView;
  initialVisitId?: string;
};

type PreviewPanel =
  | { kind: "visit"; visit: AgendaAppointmentDto }
  | { kind: "edit"; visit: AgendaAppointmentDto }
  | { kind: "create"; date: string; time: string }
  | { kind: "block"; date: string; time: string }
  | { kind: "editBlock"; block: AgendaBlockDto };

export function AgendaPreview({
  week: opened,
  date,
  now,
  initialView,
  initialVisitId,
  Presentation,
}: AgendaPreviewProps & { Presentation: ComponentType<StudioAgendaProps> }) {
  const wide = useMediaQuery("(min-width: 768px)") ?? true;
  const [week, setWeek] = useState(opened);
  const {
    view,
    setView,
    anchor,
    setAnchor,
    includeCancelled,
    setIncludeCancelled,
  } = useSamplePosition(date, initialView);
  // A sheet never opens in the server's page: `&rdv=` waits for the browser.
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [panel, setPanel] = useState<PreviewPanel | null>(() => {
    const visit = week.appointments.find(
      (appointment) => appointment.id === initialVisitId,
    );
    return visit ? { kind: "visit", visit } : null;
  });
  const shown = wide ? view : "day";
  const { days } = visibleRange(shown, anchor);
  const data = restrictToDays(week, days);
  const sample = useMemo(() => {
    const clients = new Map(
      week.appointments.map(({ client }) => [
        client.id,
        { ...client, email: null, phone: null },
      ]),
    );
    const services = new Map(
      week.appointments.map(({ service, durationMinutes, priceCents }) => [
        service.id,
        { ...service, durationMinutes, priceCents },
      ]),
    );
    const catalog: ServicesState = {
      status: "ready",
      data: {
        services: [...services.values()],
        bufferMinutes: 0,
        currency: week.appointments[0]?.currency ?? "EUR",
      },
    };
    return { clients: [...clients.values()], catalog, zone: zoneOf(week) };
  }, [week]);

  const close = () => setPanel(null);
  const heading =
    panel?.kind === "edit"
      ? "Modifier le rendez-vous"
      : panel?.kind === "create"
        ? "Nouveau rendez-vous"
        : panel?.kind === "block"
          ? "Bloquer un créneau"
          : panel?.kind === "editBlock"
            ? "Modifier le créneau"
            : "Rendez-vous";
  return (
    <Presentation
      view={shown}
      wide={wide}
      onView={setView}
      days={days}
      anchor={anchor}
      today={week.today}
      data={
        days.some((day) =>
          week.workingHours.days.some((entry) => entry.date === day),
        )
          ? includeCancelled
            ? data
            : {
                ...data,
                appointments: data.appointments.filter(
                  (visit) => visit.status !== "cancelled",
                ),
              }
          : null
      }
      nowMs={now}
      loading={false}
      includeCancelled={includeCancelled}
      onIncludeCancelled={setIncludeCancelled}
      onShift={(direction) =>
        setAnchor(
          direction === 7 || direction === -7
            ? addDaysToLocalDate(anchor, direction)
            : shiftAnchor(shown, anchor, direction),
        )
      }
      onToday={() => setAnchor(week.today)}
      onSelectDay={setAnchor}
      onNewAppointment={() =>
        setPanel({ kind: "create", date: anchor, time: "09:00" })
      }
      onNewBlock={() =>
        setPanel({ kind: "block", date: anchor, time: "09:00" })
      }
      onOpenAppointment={(visit) => setPanel({ kind: "visit", visit })}
      onOpenBlock={(block) => setPanel({ kind: "editBlock", block })}
      onCreateAt={(day, time) => setPanel({ kind: "create", date: day, time })}
      dateJump={<DateJump compact date={anchor} onApply={setAnchor} />}
      banners={null}
      panels={
        <Sheet
          open={inBrowser && panel !== null}
          onClose={close}
          title={heading}
          description={
            panel && panel.kind !== "visit"
              ? "Formulaire d’aperçu avec données fictives. Enregistrement désactivé."
              : undefined
          }
        >
          {panel?.kind === "visit" && (
            <AppointmentDetails
              key={`${panel.visit.id}:${panel.visit.version}`}
              appointment={panel.visit}
              zone={sample.zone}
              onEdit={() => setPanel({ kind: "edit", visit: panel.visit })}
              onUpdated={(visit) => {
                setWeek({
                  ...week,
                  appointments: week.appointments.map((item) =>
                    item.id === visit.id ? visit : item,
                  ),
                });
                setPanel({ kind: "visit", visit });
              }}
              onRefresh={async () => null}
              onRepeated={() => {}}
              frozenNow={now}
            />
          )}
          {panel && (panel.kind === "edit" || panel.kind === "create") && (
            <AppointmentForm
              mode={
                panel.kind === "edit"
                  ? { kind: "edit", appointment: panel.visit }
                  : { kind: "create", date: panel.date, time: panel.time }
              }
              services={sample.catalog}
              sampleClients={sample.clients}
              zone={sample.zone}
              onSaved={close}
              onCancel={() =>
                panel.kind === "edit"
                  ? setPanel({ kind: "visit", visit: panel.visit })
                  : close()
              }
            />
          )}
          {panel && (panel.kind === "block" || panel.kind === "editBlock") && (
            <BlockForm
              mode={
                panel.kind === "editBlock"
                  ? { kind: "edit", block: panel.block }
                  : { kind: "create", date: panel.date, time: panel.time }
              }
              preview
              zone={sample.zone}
              onSaved={close}
              onDeleted={close}
              onCancel={close}
            />
          )}
        </Sheet>
      }
    />
  );
}
