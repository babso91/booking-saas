"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { Crystal } from "@/features/appearance/optics/crystal";
import { DashboardLogo } from "@/features/appearance/components/dashboard-media-provider";
import { NotificationBell } from "./booking-notifications";

import { RoomLink, RoomIndicator } from "../room-navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

import { SpaceMenu } from "./space-menu";
import type { DashboardSection } from "../sections";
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
  { section: "clients", label: "Clients" },
  { section: "services", label: "Prestations", wide: true },
  { section: "loyalty", label: "Fidélité", wide: true },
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
  const { Clients } = useClientWords();
  // Her living day fills every room (see AppearanceFrame).
  const day = useDayTones();
  // On her colour, the other rooms need all their ink.
  const away = day ? "text-paper" : "text-paper/75 hover:text-paper";
  const inBar = dock.find((item) => item.section === current);
  const inMore = !inBar;
  const inMobileMore = !inBar || Boolean(inBar.wide);

  return (
    <div
      className="glass-ground flex h-dvh flex-col overflow-clip bg-paper text-ink"
      style={day ? { backgroundImage: "none" } : undefined}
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
            {item.section === "clients" ? Clients : item.label}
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

      <SpaceMenu
        open={open}
        onClose={() => setOpen(false)}
        business={business}
        current={current}
        services="md:hidden"
      />
    </div>
  );
}
