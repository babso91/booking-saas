"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { Crystal } from "@/features/appearance/optics/crystal";
import { DashboardLogo } from "@/features/appearance/components/dashboard-media-provider";
import { NotificationBell } from "@/features/dashboard/components/booking-notifications";

import {
  NavigationOwner,
  RoomContent,
  RoomIndicator,
  RoomLink,
} from "@/features/dashboard/room-navigation";
import { useState, type ReactNode } from "react";

import { NavigationTabs } from "@/features/dashboard/components/navigation-tabs";
import { PublicLink } from "@/components/shared/public-link";
import {
  BellIcon,
  CalendarIcon,
  CalendarSyncIcon,
  CardIcon,
  ClockIcon,
  CoinsIcon,
  GiftIcon,
  GlobeIcon,
  MailIcon,
  MessageIcon,
  NoteIcon,
  PaletteIcon,
  PinIcon,
  SparkIcon,
  TagIcon,
  UserIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { SpaceMenu } from "@/features/dashboard/components/space-menu";
import { ReportProblem } from "@/features/support/components/report-problem";
import { SectionTip } from "@/features/dashboard/section-tip";
import { StudioShell } from "@/features/dashboard/components/studio-shell";
import {
  areaIdentityKey,
  type AreaIdentity,
} from "@/features/dashboard/area-identity";
import { CarnetShell } from "@/features/dashboard/carnet/carnet-shell";
import { EcrinShell } from "@/features/dashboard/ecrin/ecrin-shell";
import type { DashboardSection } from "@/features/dashboard/sections";
import { cn } from "@/lib/cn";

type Business = { name: string; slug: string };
type Section = DashboardSection;

const CALENDAR_SETTINGS = "/app/settings/calendar";
const CLIENTS = "/app/clients";
const SERVICES = "/app/services";
const HOURS = "/app/settings/hours";
const TRAVEL = "/app/settings/travel";
const LOYALTY = "/app/loyalty";
const FORMS = "/app/forms";
const EMAILS = "/app/settings/emails";
const AUTOFILL = "/app/autofill";
const SITE = "/app/site";
const APPEARANCE = "/app/settings/appearance";

type ShellProps = {
  business: Business;
  /** The section on screen (aria-current and highlight). */
  current?: Section;
  instantRoom?: boolean;
  detailKey?: string;
  children: ReactNode;
};

/**
 * The area of one identity. The page renders it with the identity its guard
 * resolved, on every render (navigation, refresh): when the session now holds
 * another membership, the frame and the whole page under it start again from
 * nothing. React keeps a component's state while the same type stays at the
 * same place, and Next keeps the page's components across a refresh or a
 * change of address on the same page: the key is what says it is no longer
 * the same area. The previous one's state (data read, services, open panels,
 * forms, unfolded notes) is dropped with it, and its answers still on their
 * way land in components that are gone. Within one identity — another date,
 * another style, another page — nothing is reset by this.
 */
export function AppShell({
  identity,
  ...props
}: ShellProps & {
  /** From the page's guard (requireReadyBusiness), never from the client. */
  identity: AreaIdentity;
}) {
  const owner = areaIdentityKey(identity);
  return (
    <NavigationOwner key={owner} value={owner}>
      <AreaFrame {...props}>
        <RoomContent
          key={props.current ?? "agenda"}
          section={props.current ?? "agenda"}
          instant={props.instantRoom}
          detailKey={props.detailKey}
        >
          {props.children}
        </RoomContent>
      </AreaFrame>
      <NavigationTabs
        current={props.current ?? "agenda"}
        business={props.business}
        instant={props.instantRoom}
      />
      <SectionTip key={props.current} section={props.current ?? "agenda"} />
    </NavigationOwner>
  );
}

/**
 * Professional area frame, in her style. Classique — desktop: compact
 * sidebar; phones and tablets: a top bar and a bottom tab bar within thumb
 * reach (not a squeezed sidebar). Studio: its own frame (StudioShell).
 */
function AreaFrame({ business, current = "agenda", children }: ShellProps) {
  const item = (section: Section) =>
    cn(
      "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors",
      current === section
        ? "font-semibold text-ink"
        : "text-ink-soft hover:text-ink",
    );

  const inAccount =
    current === "requests" ||
    current === "calendar" ||
    current === "forms" ||
    current === "emails" ||
    current === "hours" ||
    current === "travel" ||
    current === "loyalty" ||
    current === "money" ||
    current === "payments" ||
    current === "offers" ||
    current === "autofill" ||
    current === "site" ||
    current === "appearance";
  const [accountOpen, setAccountOpen] = useState(false);
  const { Clients } = useClientWords();
  const style = useDashboardStyle();

  if (style === "carnet")
    return (
      <CarnetShell business={business} current={current}>
        {children}
      </CarnetShell>
    );

  if (style === "ecrin")
    return (
      <EcrinShell business={business} current={current}>
        {children}
      </EcrinShell>
    );

  if (style === "studio")
    return (
      <StudioShell business={business} current={current}>
        {children}
      </StudioShell>
    );

  return (
    <div className="glass-ground flex h-dvh flex-col overflow-hidden bg-paper lg:flex-row">
      <aside
        className="glass-dock hidden w-60 shrink-0 flex-col gap-8 border-r border-line bg-paper-raised px-4 py-6 lg:flex"
        data-room-track=""
        data-native-navigation=""
        aria-label="Navigation principale"
      >
        <Crystal kind="dock" />
        <div className="flex items-center justify-between gap-2">
          <DashboardLogo
            className="h-10 w-auto max-w-[9rem] object-contain"
            fallback={
              <span className="min-w-0 truncate px-2 font-display text-[22px] leading-tight text-ink">
                {business.name}
              </span>
            }
          />
          <NotificationBell />
        </div>
        <nav className="flex flex-col gap-1">
          <RoomLink
            lane="classique-rail"
            section="today"
            current={current}
            href="/app/today"
            className={item("today")}
          >
            <ClockIcon size={18} /> Aujourd’hui
          </RoomLink>
          <RoomLink
            lane="classique-rail"
            section="agenda"
            current={current}
            href="/app"
            className={item("agenda")}
          >
            <CalendarIcon size={18} /> Agenda
          </RoomLink>
          <RoomLink
            section="requests"
            current={current}
            lane="classique-rail"
            href="/app/requests"
            className={item("requests")}
          >
            <MessageIcon size={18} /> À valider
          </RoomLink>
          <RoomLink
            section="clients"
            current={current}
            lane="classique-rail"
            href={CLIENTS}
            className={item("clients")}
          >
            <UsersIcon size={18} /> {Clients}
          </RoomLink>
          <RoomLink
            section="services"
            current={current}
            lane="classique-rail"
            href={SERVICES}
            className={item("services")}
          >
            <SparkIcon size={18} /> Prestations
          </RoomLink>
          <RoomLink
            section="money"
            current={current}
            lane="classique-rail"
            href="/app/money"
            className={item("money")}
          >
            <CoinsIcon size={18} /> Argent reçu
          </RoomLink>
          <RoomLink
            section="payments"
            current={current}
            lane="classique-rail"
            href="/app/settings/payments"
            className={item("payments")}
          >
            <CardIcon size={18} /> Paiement en ligne
          </RoomLink>
          <RoomLink
            section="offers"
            current={current}
            lane="classique-rail"
            href="/app/offers"
            className={item("offers")}
          >
            <TagIcon size={18} /> Offres et codes
          </RoomLink>
          <RoomLink
            section="loyalty"
            current={current}
            lane="classique-rail"
            href={LOYALTY}
            className={item("loyalty")}
          >
            <GiftIcon size={18} /> Fidélité
          </RoomLink>
          <RoomLink
            section="forms"
            current={current}
            lane="classique-rail"
            href={FORMS}
            className={item("forms")}
          >
            <NoteIcon size={18} /> Questionnaires
          </RoomLink>
          <RoomLink
            section="emails"
            current={current}
            lane="classique-rail"
            href={EMAILS}
            className={item("emails")}
          >
            <MailIcon size={18} /> E-mails
          </RoomLink>
          <RoomLink
            section="autofill"
            current={current}
            lane="classique-rail"
            href={AUTOFILL}
            className={item("autofill")}
          >
            <BellIcon size={18} /> Liste d’attente
          </RoomLink>
          <RoomLink
            section="hours"
            current={current}
            lane="classique-rail"
            href={HOURS}
            className={item("hours")}
          >
            <ClockIcon size={18} /> Horaires
          </RoomLink>
          <RoomLink
            section="travel"
            current={current}
            lane="classique-rail"
            href={TRAVEL}
            className={item("travel")}
          >
            <PinIcon size={18} /> Déplacements
          </RoomLink>
          <RoomLink
            section="calendar"
            current={current}
            lane="classique-rail"
            href={CALENDAR_SETTINGS}
            className={item("calendar")}
          >
            <CalendarSyncIcon size={18} /> Google Calendar
          </RoomLink>
          <RoomLink
            section="site"
            current={current}
            lane="classique-rail"
            href={SITE}
            className={item("site")}
          >
            <GlobeIcon size={18} /> Mon site
          </RoomLink>
          <RoomLink
            section="appearance"
            current={current}
            lane="classique-rail"
            href={APPEARANCE}
            className={item("appearance")}
          >
            <PaletteIcon size={18} /> Apparence
          </RoomLink>
          <RoomLink
            section="subscription"
            current={current}
            lane="classique-rail"
            href="/app/abonnement"
            className={item("subscription")}
          >
            <CardIcon size={18} /> Abonnement
          </RoomLink>
        </nav>
        <div className="mt-auto flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4">
          <p className="truncate font-display text-[20px] leading-tight text-ink">
            {business.name}
          </p>
          <PublicLink slug={business.slug} />
          <ReportProblem tone="app" where="Espace pro · menu" />
          <SignOutButton />
        </div>
      </aside>

      <header className="glass-surface flex h-14 shrink-0 items-center justify-between border-b border-line bg-paper-raised px-4 pt-[env(safe-area-inset-top)] lg:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          <DashboardLogo />
          <span className="truncate font-display text-[22px] leading-tight text-ink">
            {business.name}
          </span>
        </span>
        <NotificationBell />
      </header>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>

      <nav
        data-room-track=""
        data-native-navigation=""
        aria-label="Navigation principale"
        className="glass-dock grid shrink-0 grid-cols-5 border-t border-line bg-paper-raised pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <Crystal kind="dock" />
        <RoomLink
          lane="classique-dock"
          section="today"
          current={current}
          href="/app/today"
          className={cn(
            "flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]",
            current === "today" ? "font-semibold text-ink" : "text-ink-soft",
          )}
        >
          <ClockIcon size={21} /> Aujourd’hui
        </RoomLink>
        <RoomLink
          lane="classique-dock"
          section="agenda"
          current={current}
          href="/app"
          className={cn(
            "flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]",
            current === "agenda" ? "font-semibold text-ink" : "text-ink-soft",
          )}
        >
          <CalendarIcon size={21} /> Agenda
        </RoomLink>
        <RoomLink
          section="clients"
          current={current}
          lane="classique-dock"
          href={CLIENTS}
          className={cn(
            "flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]",
            current === "clients" ? "font-semibold text-ink" : "text-ink-soft",
          )}
        >
          <UsersIcon size={21} />{" "}
          <span className="max-w-full truncate px-0.5">{Clients}</span>
        </RoomLink>
        <RoomLink
          section="services"
          current={current}
          lane="classique-dock"
          href={SERVICES}
          className={cn(
            "flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]",
            current === "services" ? "font-semibold text-ink" : "text-ink-soft",
          )}
        >
          <SparkIcon size={21} /> Prestations
        </RoomLink>
        <button
          type="button"
          data-room-link=""
          aria-current={inAccount ? "page" : undefined}
          onClick={() => setAccountOpen(true)}
          className={cn(
            "flex h-16 cursor-pointer flex-col items-center justify-center gap-1 text-[11.5px]",
            inAccount ? "font-semibold text-ink" : "text-ink-soft",
          )}
        >
          {inAccount && <RoomIndicator lane="classique-dock" />}
          <UserIcon size={21} /> Compte
        </button>
      </nav>

      <SpaceMenu
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        business={business}
        current={current}
      />
    </div>
  );
}
