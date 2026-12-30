"use client";

import { DateJump } from "@/features/agenda/components/date-jump";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type MouseEvent,
} from "react";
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
import { BookingNotifications } from "../components/booking-notifications";
import { StudioToday } from "../components/studio-today";
import { EcrinAgendaPreview } from "../ecrin/ecrin-agenda-preview";
import { EcrinToday } from "../ecrin/ecrin-today";
import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENT, type ClientTerm } from "@/features/wording/model";
import { DashboardPreviewActions } from "../preview-context";
import { NavigationSession } from "../room-navigation";
import { areaIdentityKey } from "../area-identity";
import { ClassiqueToday } from "@/features/dashboard/classique/classique-today";
import { ClientActionsContext } from "@/features/crm/client/client-actions";
import { ClientProfile } from "@/features/crm/components/client-profile";
import { CrmImportClient } from "@/features/crm-import-server/components/crm-import-client";
import { ClientDirectory } from "@/features/crm/components/client-directory";
import { parseDirectoryQuery } from "@/features/crm/client/directory-state";
import type { DirectoryClientDto } from "@/features/crm/types";
import { PaymentSettingsContext } from "@/features/client-payments/payment-settings-actions";
import { PaymentsRoom } from "@/features/money/components/payments-room";
import { MoneyRoom } from "@/features/money/components/money-room";
import { OffersRoom } from "@/features/money/components/offers-room";
import { TodayMoney } from "@/features/money/components/today-money";
import { VisitActionsContext } from "@/features/agenda/client/visit-actions";
import { LoyaltyActionsContext } from "@/features/loyalty/client/loyalty-actions";
import { LoyaltySettings } from "@/features/loyalty/components/loyalty-settings";
import { EmailsRoom } from "@/features/notifications/look/studio/emails-room";
import { EmailLookActionsContext } from "@/features/notifications/look/studio/look-actions";
import { AutofillStudio } from "@/features/autofill/components/autofill-studio";
import { FormsRoom } from "@/features/client-forms/components/forms-room";
import { FormsActionsContext } from "@/features/client-forms/forms-actions";
import { MoneyActionsContext } from "@/features/money/money-actions";
import { OffersActionsContext } from "@/features/money/offers-actions";
import { CatalogActionsContext } from "@/features/services/client/catalog-actions";
import { ServicesManager } from "@/features/services/components/services-manager";
import { PreviewAddClient } from "./preview-add";
import { sampleCatalogActions } from "./sample-catalog";
import { samplePaymentActions, samplePayments } from "./sample-payments";
import { sampleMoney, sampleRefunds } from "./sample-money";
import { sampleLoyaltyActions } from "./sample-loyalty";
import { sampleRequests } from "./sample-requests";
import { RequestActionsContext } from "@/features/booking-requests/client/request-actions";
import { RequestsInbox } from "@/features/booking-requests/components/requests-inbox";
import { RequestsWaiting } from "@/features/booking-requests/components/requests-waiting";
import { sampleForms } from "./sample-forms";
import { PageStopBox } from "@/features/platform-billing/components/page-stop-box";
import { pageStop, type Summary } from "@/features/platform-billing/model";
import { allowHttp } from "./allow-http";
import { sampleEmails } from "./sample-emails";
import { sampleOffers } from "./sample-offers";
import { sampleVisitActions } from "./sample-visit-actions";
import { sampleImport } from "./sample-import";
import { sampleFileActions } from "./sample-file";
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
  requests: "demandes",
  appearance: "apparence",
  clients: "clientes",
  services: "prestations",
  money: "argent",
  payments: "paiement",
  offers: "offres",
  forms: "questionnaires",
  loyalty: "fidelite",
  emails: "emails",
  autofill: "attente",
} as const;
type Room = keyof typeof rooms;
const SAMPLE_BUSINESS = {
  id: "apercu",
  name: "Atelier Maëlys",
  slug: "atelier-maelys",
};

const sampleTrial = (endsAtMs: number): Summary => {
  const endsAt = new Date(endsAtMs).toISOString();
  return {
    plan: "core",
    cadence: "monthly",
    state: "active",
    revision: 1,
    renewsAt: null,
    graceUntil: null,
    cancellation: null,
    upcomingAppointments: 0,
    bookingStopsAt: endsAt,
    trial: { state: "running", endsAt, chargesImmediately: false },
    pending: null,
  };
};

/** The real file over invented data, one per customer. */
function ClientFile({ client }: { client: DirectoryClientDto }) {
  const [actions] = useState(() => sampleFileActions(client));
  return (
    <ClientActionsContext value={actions}>
      <ClientProfile clientId={client.id} scope={SAMPLE_IDENTITY} />
    </ClientActionsContext>
  );
}

const sampleAutofill: NonNullable<
  ComponentProps<typeof AutofillStudio>["actions"]
> = {
  setWaitlistEnabled: async () => ({ ok: true, data: { enabled: true } }),
  estimateCampaign: async () => ({
    ok: true,
    data: { estimateId: "apercu", eligibleCount: 14, estimatedUnits: 14 },
  }),
  scheduleCampaign: async () => ({ ok: true, data: {} }),
};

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
  const [term, setTerm] = useState(CLIENT);
  const saveTerm = useCallback(async (input: unknown) => {
    const { clientTerm } = input as { clientTerm: ClientTerm };
    setTerm(clientTerm);
    return { ok: true as const, data: clientTerm };
  }, []);
  const [adding, setAdding] = useState(false);
  const directory = useMemo(
    () => ({
      read: readSampleClients(clients),
      onCreate: () => setAdding(true),
    }),
    [clients],
  );
  const [importing] = useState(() =>
    sampleImport(clients.map(({ email }) => email)),
  );
  const [catalog] = useState(sampleCatalogActions);
  const [money] = useState(sampleMoney);
  const [payments] = useState(() => samplePaymentActions(query.get("stripe")));
  const [offers] = useState(() =>
    sampleOffers(query.get("offres") !== "aucune"),
  );
  const [forms] = useState(() =>
    sampleForms(query.get("questionnaires") !== "aucun"),
  );
  const [requests] = useState(() =>
    sampleRequests(query.get("demandes") !== "aucune"),
  );
  const [loyalty] = useState(() =>
    sampleLoyaltyActions(query.get("fidelite") !== "aucune"),
  );
  const [emails] = useState(sampleEmails);
  const [visitActions] = useState(sampleVisitActions);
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
  // ?essai=9: that many free days left (0: the page stopped).
  const freeDays = query.get("essai");
  const stop =
    freeDays === null
      ? null
      : pageStop(sampleTrial(now + Number(freeDays) * 86_400_000), now);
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
      iconColor,
      barColor,
      tabColor,
      dateNavigation,
    } = finish;
    const optics = {
      material,
      transparency,
      bend,
      reflections,
      quality,
      glassColor,
      iconColor,
      barColor,
      tabColor,
      dateNavigation,
    };
    if (Object.values(optics).some((v) => v))
      url.searchParams.set("verre", JSON.stringify(optics));
    else url.searchParams.delete("verre");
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
        : style === "carnet"
          ? CarnetToday
          : ClassiqueToday;
  const Agenda =
    style === "studio"
      ? StudioAgendaPreview
      : style === "ecrin"
        ? EcrinAgendaPreview
        : CarnetAgendaPreview;
  return (
    <ClientTermProvider term={term} save={saveTerm}>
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
                  <ClientFile key={client.id} client={client} />
                ) : clientId === "import" ? (
                  <CrmImportClient sample={importing} />
                ) : current === "clients" ? (
                  <ClientDirectory
                    key={clients.length}
                    canRename
                    canExport
                    initial={parseDirectoryQuery({})}
                    scope={SAMPLE_IDENTITY}
                    sample={directory}
                  />
                ) : current === "requests" ? (
                  <RequestActionsContext value={requests.actions}>
                    <RequestsInbox
                      initialRequests={requests.list()}
                      timezone="Europe/Paris"
                      now={now}
                    />
                  </RequestActionsContext>
                ) : current === "services" ? (
                  <CatalogActionsContext value={catalog}>
                    <ServicesManager
                      scope={SAMPLE_IDENTITY}
                      slug="atelier-maelys"
                    />
                  </CatalogActionsContext>
                ) : current === "money" ? (
                  <MoneyActionsContext value={money.actions}>
                    <MoneyRoom
                      key={query.get("visit")}
                      initial={money.book()}
                      refunds={sampleRefunds}
                      timezone="Europe/Paris"
                      visitId={query.get("visit") ?? undefined}
                    />
                  </MoneyActionsContext>
                ) : current === "payments" ? (
                  <PaymentSettingsContext value={payments}>
                    <PaymentsRoom
                      initial={samplePayments(query.get("stripe"))}
                      businessName="Atelier Maëlys"
                      email="maelys@example.com"
                    />
                  </PaymentSettingsContext>
                ) : current === "offers" ? (
                  <OffersActionsContext value={offers.actions}>
                    <OffersRoom initial={offers.book()} slug="atelier-maelys" />
                  </OffersActionsContext>
                ) : current === "forms" ? (
                  <FormsActionsContext value={forms.actions}>
                    <FormsRoom initial={forms.list()} />
                  </FormsActionsContext>
                ) : current === "loyalty" ? (
                  <LoyaltyActionsContext value={loyalty}>
                    <LoyaltySettings
                      business={{ id: "apercu", name: "Atelier Maëlys" }}
                    />
                  </LoyaltyActionsContext>
                ) : current === "autofill" ? (
                  <AutofillStudio
                    initialWaitlistEnabled={false}
                    actions={sampleAutofill}
                  />
                ) : current === "emails" ? (
                  <LoyaltyActionsContext value={loyalty}>
                    <EmailLookActionsContext value={emails}>
                      <EmailsRoom
                        business={SAMPLE_BUSINESS}
                        today={SAMPLE_TODAY}
                      />
                    </EmailLookActionsContext>
                  </LoyaltyActionsContext>
                ) : current === "today" ? (
                  <>
                    {stop ? <PageStopBox stop={stop} /> : null}
                    {query.get("demandes") === "attente" ? (
                      <RequestsWaiting count={2} />
                    ) : null}
                    <Today
                      {...sampleToday}
                      money={<TodayMoney {...money.book()} />}
                    />
                  </>
                ) : style === "classique" ? (
                  <ClassiquePreview
                    key={date}
                    date={date}
                    onDetail={setDetail}
                  />
                ) : (
                  <FormsActionsContext value={forms.actions}>
                    <VisitActionsContext value={visitActions}>
                      <Agenda
                        key={date + (rdv ?? "")}
                        {...previewAgenda}
                        initialVisitId={rdv ?? undefined}
                      />
                    </VisitActionsContext>
                  </FormsActionsContext>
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
    </ClientTermProvider>
  );
}

function ClassiquePreview({
  date,
  onDetail,
}: {
  date: string;
  onDetail: (message: string) => void;
}) {
  const { anchor, setAnchor } = useSamplePosition(date, "day");
  return (
    <>
      <header className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <h1
            className="font-display text-3xl first-letter:uppercase"
            aria-live="polite"
          >
            {formatFullDate(anchor)}
          </h1>
          <DateJump compact date={anchor} onApply={setAnchor} />
        </div>
        <AgendaDayStrip
          style="classique"
          anchor={anchor}
          today={SAMPLE_TODAY}
          onSelect={setAnchor}
        />
      </header>
      <TimeGrid
        days={[anchor]}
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
