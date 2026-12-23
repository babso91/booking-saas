"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import { DashboardLogo } from "@/features/appearance/components/dashboard-media-provider";
import { NotificationBell } from "./booking-notifications";

import { RoomLink, RoomIndicator } from "../room-navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { PublicLink } from "@/components/shared/public-link";
import {
  BellIcon,
  CalendarSyncIcon,
  CardIcon,
  ChevronRightIcon,
  ClockIcon,
  GiftIcon,
  GlobeIcon,
  NoteIcon,
  PaletteIcon,
  PinIcon,
  SparkIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { ReportProblem } from "@/features/support/components/report-problem";
import { cn } from "@/lib/cn";

import type { DashboardSection } from "../sections";
import { dayRoom } from "../vivante/tones";
import { useDayTones } from "../vivante/use-day-tones";
import { initialsOf, sectionHref } from "../sections";

// The Studio frame of the professional area: her name as a wordmark on top,
// a dock floating at the bottom within thumb reach, the rest of her area in
// one sheet. Same rooms and same words as the Classique frame, only set
// differently: switching style never loses her.

type Business = { name: string; slug: string };

const dock: { section: DashboardSection; label: string; wide?: boolean }[] = [
  { section: "today", label: "Aujourd’hui" },
  { section: "agenda", label: "Agenda" },
  { section: "clients", label: "Clientes" },
  { section: "services", label: "Prestations", wide: true },
  { section: "loyalty", label: "Fidélité", wide: true },
];

const more: {
  section: DashboardSection;
  label: string;
  icon: typeof GiftIcon;
  phoneOnly?: boolean;
}[] = [
  // In the dock from md; on a phone, here.
  {
    section: "services",
    label: "Prestations",
    icon: SparkIcon,
    phoneOnly: true,
  },
  { section: "loyalty", label: "Fidélité", icon: GiftIcon, phoneOnly: true },
  { section: "forms", label: "Fiches pré-RDV", icon: NoteIcon },
  { section: "autofill", label: "Remplissage", icon: BellIcon },
  { section: "hours", label: "Horaires", icon: ClockIcon },
  { section: "travel", label: "Déplacements", icon: PinIcon },
  { section: "calendar", label: "Google Calendar", icon: CalendarSyncIcon },
  { section: "site", label: "Mon site", icon: GlobeIcon },
  { section: "appearance", label: "Apparence", icon: PaletteIcon },
  { section: "subscription", label: "Abonnement", icon: CardIcon },
];

export function StudioShell({
  business,
  current,
  children,
}: {
  business: Business;
  current: DashboardSection;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Her living day fills the room it opens, up to the bell.
  const day = useDayTones();
  const room = day ? dayRoom(day) : undefined;
  // On her colour, the other rooms need all their ink.
  const away = room ? "text-paper" : "text-paper/75 hover:text-paper";
  const inMore = more.some(
    (item) => item.section === current && !item.phoneOnly,
  );

  const inMobileMore = more.some((item) => item.section === current);

  return (
    <div
      className="glass-ground flex h-dvh flex-col overflow-clip bg-paper text-ink"
      style={room}
    >
      <header className="flex shrink-0 items-center justify-between gap-4 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-3 lg:px-10 lg:pt-5">
        <Link
          href={sectionHref.today}
          className="font-expanded flex min-w-0 items-center gap-2.5 text-[17px] font-black tracking-tight text-ink uppercase lg:text-[19px]"
        >
          <DashboardLogo />
          <span className="truncate">
            {business.name}
            <span className="text-accent">.</span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <NotificationBell />
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`${initialsOf(business.name)}, ${business.name} : réglages et compte`}
            aria-current={inMore ? "page" : undefined}
            className="font-expanded grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-[13px] font-extrabold text-paper focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-accent"
          >
            {initialsOf(business.name)}
          </button>
        </div>
      </header>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+84px)]">
        {children}
      </main>

      <nav
        data-native-navigation=""
        data-room-track=""
        aria-label="Navigation principale"
        className="glass-studio-dock fixed bottom-[calc(env(safe-area-inset-bottom)+12px)] left-1/2 z-30 flex max-w-[calc(100vw-20px)] -translate-x-1/2 items-center gap-0.5 rounded-full bg-ink p-1.5 shadow-[0_18px_40px_-12px_rgb(var(--shadow-rgb)/0.55)]"
      >
        <Crystal kind="rail" />
        {dock.map((item) => (
          <RoomLink
            key={item.section}
            lane="studio"
            section={item.section}
            current={current}
            href={sectionHref[item.section]}
            className={cn(
              "h-11 items-center rounded-full px-2.5 text-[14px] font-bold whitespace-nowrap transition-colors min-[360px]:px-3.5 min-[360px]:text-[14.5px] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paper sm:px-4",
              item.wide ? "hidden md:flex" : "flex",
              current === item.section ? "text-paper" : away,
            )}
          >
            {item.label}
          </RoomLink>
        ))}
        <button
          type="button"
          data-room-link=""
          aria-current={inMobileMore ? "page" : undefined}
          onClick={() => setOpen(true)}
          className={cn(
            "flex h-11 cursor-pointer items-center rounded-full px-2.5 text-[14px] font-bold min-[360px]:px-3.5 min-[360px]:text-[14.5px] whitespace-nowrap focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paper md:hidden",
            inMobileMore ? "text-paper" : away,
          )}
        >
          {inMobileMore && <RoomIndicator lane="studio" />}
          <span className="pro-room-label">Plus</span>
        </button>
      </nav>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={business.name}
        description="Ton espace professionnel"
      >
        <div className="flex flex-col gap-3">
          {more.map((item) => (
            <Link
              key={item.section}
              href={sectionHref[item.section]}
              onClick={() => setOpen(false)}
              aria-current={current === item.section ? "page" : undefined}
              className={cn(
                "min-h-14 items-center gap-3 rounded-2xl border border-line bg-paper px-4 text-[15px] font-semibold text-ink transition-colors hover:border-line-strong",
                item.phoneOnly ? "flex md:hidden" : "flex",
              )}
            >
              <item.icon size={20} className="text-ink-soft" />
              <span className="flex-1">{item.label}</span>
              <ChevronRightIcon size={18} className="text-ink-muted" />
            </Link>
          ))}
          <PublicLink slug={business.slug} className="mt-2" />
          <ReportProblem tone="app" where="Espace pro · menu" />
          <SignOutButton />
        </div>
      </Sheet>
    </div>
  );
}
