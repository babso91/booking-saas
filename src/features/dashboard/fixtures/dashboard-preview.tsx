"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import { DateJump } from "@/features/agenda/components/date-jump";
import {
  startTransition,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Sheet } from "@/components/ui/sheet";
import { AgendaDayStrip } from "@/features/agenda/components/agenda-day-strip";
import { formatFullDate } from "@/features/agenda/client/dates";
import { AppShell } from "@/features/agenda/components/app-shell";
import { TimeGrid } from "@/features/agenda/components/time-grid";
import { serializeAppearance } from "@/features/appearance/appearance";
import { useAppearance } from "@/features/appearance/components/appearance-provider";
import { AppearanceSettings } from "@/features/appearance/components/appearance-settings";
import { useFinish } from "@/features/appearance/components/finish-provider";
import { StudioAgendaPreview } from "../agenda/studio-agenda-preview";
import { CarnetAgendaPreview } from "../carnet/carnet-agenda-preview";
import { CarnetToday } from "../carnet/carnet-today";
import { todayModel } from "../client/today-model";
import { DayBrief } from "../components/day-brief";
import { BookingNotifications } from "../components/booking-notifications";
import { StudioToday } from "../components/studio-today";
import { EcrinAgendaPreview } from "../ecrin/ecrin-agenda-preview";
import { EcrinToday } from "../ecrin/ecrin-today";
import { ClientNameTransition } from "../route-continuity";
import { DashboardPreviewActions } from "../preview-context";
import { NavigationSession } from "../room-navigation";
import { areaIdentityKey } from "../area-identity";
import { ClientDirectory } from "@/features/crm/components/client-directory";
import { parseDirectoryQuery } from "@/features/crm/client/directory-state";
import type { DirectoryClientDto } from "@/features/crm/types";
import { CatalogActionsContext } from "@/features/services/client/catalog-actions";
import { ServicesManager } from "@/features/services/components/services-manager";
import { PreviewAddClient } from "./preview-add";
import { sampleCatalogActions } from "./sample-catalog";
import { readSampleClients, sampleClients } from "./sample-clients";
import { useSamplePosition } from "./use-sample-position";
import { SAMPLE_IDENTITY } from "./sample-identity";
import { SAMPLE_TODAY, sampleWeek, sampleInstant } from "./sample-week";
import { sectionHref, type DashboardSection } from "../sections";

const now = Date.parse(sampleInstant(SAMPLE_TODAY, "14:05"));
const sampleToday = {
  firstName: "Maëlys",
  agenda: sampleWeek,
  date: SAMPLE_TODAY,
  serverNow: now,
  frozenNow: now,
};
const sampleNotifications = sampleWeek.appointments
  .filter((appointment) => appointment.localStartsAt >= `${SAMPLE_TODAY}T15:00`)
  .slice(0, 3)
  .map((appointment, index) => ({
    id: appointment.id,
    service: appointment.service.name,
    startsAt: appointment.localStartsAt,
    createdAt: `${SAMPLE_TODAY}T13:${50 - index * 10}`,
    read: index === 2,
  }));
const rooms = {
  today: "aujourdhui",
  agenda: "agenda",
  appearance: "apparence",
  clients: "clientes",
  services: "prestations",
} as const;
type Room = keyof typeof rooms;

/** A phone opens the preview over plain http, where browsers leave this out. */
function allowHttp() {
  if (typeof crypto.randomUUID === "function") return;
  crypto.randomUUID = () => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}

export function DashboardPreview() {
  const initialQuery = useSearchParams();
  const [query, setQuery] = useState(() => new URLSearchParams(initialQuery));
  useEffect(allowHttp, []);
  useEffect(() => {
    const restore = () => {
      const restored = new URLSearchParams(window.location.search);
      startTransition(() => setQuery(restored));
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const { appearance } = useAppearance();
  const { finish } = useFinish();
  const [clients, setClients] = useState(sampleClients);
  const [adding, setAdding] = useState(false);
  const directory = useMemo(
    () => ({
      read: readSampleClients(clients),
      onCreate: () => setAdding(true),
    }),
    [clients],
  );
  const [catalog] = useState(sampleCatalogActions);
  const [detail, setDetail] = useState<string | null>(null);
  const current =
    (Object.keys(rooms) as Room[]).find(
      (key) => rooms[key] === query.get("vue"),
    ) ?? "today";
  const date =
    sampleWeek.workingHours.days.find((day) => day.date === query.get("jour"))
      ?.date ?? SAMPLE_TODAY;
  const rdv = query.get("rdv");
  const clientId = current === "clients" ? query.get("fiche") : null;
  const client = clients.find(({ id }) => id === clientId);
  const names = Object.entries(sectionHref);
  // The URL captures the chosen material, colour and shape: it can be
  // bookmarked, refreshed, or copied without an account on the local instance.
  useEffect(() => {
    const url = new URL(window.location.href);
    const before = url.href;
    url.searchParams.set("apparence", serializeAppearance(appearance));
    url.searchParams.set("ouverture", finish.opening);
    url.searchParams.set("onglets", finish.tabs);
    url.searchParams.set("lumiere", finish.lighting);
    url.searchParams.set("fond", finish.backdrop);
    const {
      material,
      transparency,
      bend,
      reflections,
      quality,
      glassColor,
      dateNavigation,
    } = finish;
    const optics = {
      material,
      transparency,
      bend,
      reflections,
      quality,
      glassColor,
      dateNavigation,
    };
    if (Object.values(optics).some((v) => v !== undefined))
      url.searchParams.set("verre", JSON.stringify(optics));
    if (url.href !== before) window.history.replaceState(null, "", url);
  }, [appearance, finish]);

  function navigate(event: MouseEvent) {
    const target = event.target instanceof Element ? event.target : null;
    const link = target?.closest("a[href]");
    if (!link) return;
    const address = new URL(link.getAttribute("href")!, window.location.href);
    if (
      address.origin !== window.location.origin ||
      (!address.pathname.startsWith("/app") &&
        !address.pathname.startsWith("/apercu/") &&
        !address.pathname.startsWith("/s/"))
    )
      return;
    event.preventDefault();
    const clientPath = /^\/app\/clients\/([^/]+)$/.exec(address.pathname);
    const section = clientPath
      ? "clients"
      : address.pathname === "/app" &&
          address.searchParams.get("focus") === "jour"
        ? "today"
        : ((names.find(([, path]) => path === address.pathname)?.[0] ??
            (address.pathname.endsWith("/agenda") ? "agenda" : undefined)) as
            DashboardSection | undefined);
    if (!section || !(section in rooms)) {
      setDetail(
        "Cette rubrique se consulte dans ton espace professionnel. Ici, tu peux essayer l’agenda, l’accueil et les réglages d’apparence.",
      );
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("vue", rooms[section as Room]);
    if (clientPath?.[1]) url.searchParams.set("fiche", clientPath[1]);
    else url.searchParams.delete("fiche");
    for (const [from, to] of [
      ["date", "jour"],
      ["jour", "jour"],
      ["rdv", "rdv"],
    ] as const) {
      const value = address.searchParams.get(from);
      if (value) url.searchParams.set(to, value);
    }
    if (!address.searchParams.has("rdv")) url.searchParams.delete("rdv");
    if (url.href !== window.location.href) {
      window.history.pushState(null, "", url);
      startTransition(() => setQuery(url.searchParams));
    }
  }

  const previewAgenda = {
    week: sampleWeek,
    date,
    now,
    initialView: "day" as const,
  };
  const style = appearance.style;
  const Today =
    style === "studio"
      ? StudioToday
      : style === "ecrin"
        ? EcrinToday
        : CarnetToday;
  const Agenda =
    style === "studio"
      ? StudioAgendaPreview
      : style === "ecrin"
        ? EcrinAgendaPreview
        : CarnetAgendaPreview;
  return (
    <DashboardPreviewActions value={setDetail}>
      <div className="contents" onClickCapture={navigate}>
        <BookingNotifications sample={sampleNotifications}>
          <NavigationSession owner={areaIdentityKey(SAMPLE_IDENTITY)}>
            <AppShell
              identity={SAMPLE_IDENTITY}
              business={{ name: "Atelier Maëlys", slug: "atelier-maelys" }}
              current={current}
              instantRoom={current === "agenda" && !!rdv}
              detailKey={client?.id}
            >
              {current === "appearance" ? (
                <AppearanceSettings linkedPreview />
              ) : client ? (
                <section className="min-h-0 flex-1 overflow-y-auto">
                  <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-5">
                    <Link
                      prefetch={false}
                      href="/app/clients"
                      className="w-fit rounded-lg px-2 py-2 text-sm text-ink-soft hover:text-ink"
                    >
                      ← Clientes
                    </Link>
                    <header className="glass-surface rounded-[24px] border border-line bg-paper-raised p-5">
                      <Crystal />
                      <ClientNameTransition id={client.id} detail>
                        <h1 className="font-display text-4xl">
                          {client.displayName}
                        </h1>
                      </ClientNameTransition>
                    </header>
                    <h2 className="font-display text-2xl">Rendez-vous</h2>
                    {sampleWeek.appointments
                      .filter(
                        (visit) =>
                          visit.client.displayName === client.displayName,
                      )
                      .map((visit) => (
                        <Link
                          key={visit.id}
                          prefetch={false}
                          href={{
                            pathname: "/app",
                            query: {
                              date: visit.localStartsAt.slice(0, 10),
                              rdv: visit.id,
                            },
                          }}
                          className="glass-surface rounded-2xl border border-line bg-paper-raised p-4"
                        >
                          <Crystal />
                          <span className="block font-medium">
                            {visit.service.name}
                          </span>
                          <span className="text-sm text-ink-soft">
                            {formatFullDate(visit.localStartsAt.slice(0, 10))} ·{" "}
                            {visit.localStartsAt.slice(11, 16)}
                          </span>
                        </Link>
                      ))}
                  </div>
                </section>
              ) : current === "clients" ? (
                <ClientDirectory
                  key={clients.length}
                  initial={parseDirectoryQuery({})}
                  scope={SAMPLE_IDENTITY}
                  sample={directory}
                />
              ) : current === "services" ? (
                <CatalogActionsContext value={catalog}>
                  <ServicesManager
                    scope={SAMPLE_IDENTITY}
                    slug="atelier-maelys"
                  />
                </CatalogActionsContext>
              ) : style === "classique" ? (
                <ClassiquePreview
                  key={current + date}
                  todayRoom={current === "today"}
                  date={date}
                  onDetail={setDetail}
                />
              ) : current === "today" ? (
                <Today {...sampleToday} />
              ) : (
                <Agenda
                  key={date + (rdv ?? "")}
                  {...previewAgenda}
                  initialVisitId={rdv ?? undefined}
                />
              )}
            </AppShell>
          </NavigationSession>
        </BookingNotifications>
        <PreviewAddClient
          open={adding}
          onClose={() => setAdding(false)}
          onAdd={(item: DirectoryClientDto) =>
            setClients((items) => [item, ...items])
          }
        />
        <Sheet
          open={detail !== null}
          onClose={() => setDetail(null)}
          title="Aperçu"
        >
          <p className="wrap-anywhere">{detail}</p>
        </Sheet>
      </div>
    </DashboardPreviewActions>
  );
}

function ClassiquePreview({
  todayRoom,
  date,
  onDetail,
}: {
  todayRoom: boolean;
  date: string;
  onDetail: (message: string) => void;
}) {
  const { anchor, setAnchor } = useSamplePosition(date, "day", !todayRoom);
  const day = todayRoom ? SAMPLE_TODAY : anchor;
  return (
    <>
      {todayRoom ? (
        <DayBrief
          firstName="Maëlys"
          model={todayModel(sampleWeek, SAMPLE_TODAY, now)}
          showNext
          className="glass-surface m-4 rounded-2xl p-4"
        />
      ) : (
        <header className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <h1
              className="font-display text-3xl first-letter:uppercase"
              aria-live="polite"
            >
              {formatFullDate(day)}
            </h1>
            <DateJump compact date={day} onApply={setAnchor} />
          </div>
          <AgendaDayStrip
            style="classique"
            anchor={day}
            today={SAMPLE_TODAY}
            onSelect={setAnchor}
          />
        </header>
      )}
      <TimeGrid
        days={[day]}
        data={sampleWeek}
        today={SAMPLE_TODAY}
        nowMs={now}
        hourHeight={62}
        onOpenAppointment={(v) =>
          onDetail(v.client.displayName + " · " + v.service.name)
        }
        onOpenBlock={(b) => onDetail(b.reason ?? "Créneau bloqué")}
        onCreateAt={(_, time) => onDetail("Créneau à " + time)}
      />
    </>
  );
}
