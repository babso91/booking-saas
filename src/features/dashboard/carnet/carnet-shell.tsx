"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { Crystal } from "@/features/appearance/optics/crystal";
import { DashboardLogo } from "@/features/appearance/components/dashboard-media-provider";
import { NotificationBell } from "../components/booking-notifications";

import { RoomLink, RoomIndicator } from "../room-navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { SpaceMenu } from "../components/space-menu";
import type { DashboardSection } from "../sections";
import { sectionHref } from "../sections";
import styles from "./carnet.module.css";

// The Carnet frame: one sheet of her book on the desk, the pages under it, a
// running head, index tabs on its edge; on a phone, a ribbon of words. Words,
// not icons. Same rooms, same words as the other styles.

type Business = { name: string; slug: string };

const tabs: { section: DashboardSection; label: string }[] = [
  { section: "today", label: "Aujourd’hui" },
  { section: "agenda", label: "Agenda" },
  { section: "clients", label: "Clients" },
  { section: "services", label: "Prestations" },
  { section: "loyalty", label: "Fidélité" },
];

const ribbon = tabs.slice(0, 3);

/** A new appointment, from anywhere: the agenda's own form opens there. */
const NOTE_HREF = { pathname: "/app", query: { noter: "1" } } as const;

export function CarnetShell({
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
  const inSettings = !tabs.some((item) => item.section === current);
  const inMore = !ribbon.some((item) => item.section === current);

  return (
    <div data-carnet-frame="" className={`glass-ground ${styles.desk}`}>
      <div className={`glass-paper ${styles.sheet}`}>
        <header className={styles.head}>
          <Link href={sectionHref.today} className={styles.studio}>
            <span className="flex items-center gap-2">
              <DashboardLogo />
              <span className="truncate">{business.name}</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell />
            {/* The agenda has its own, where the day or week is known. */}
            {current === "agenda" ? null : (
              <Link href={NOTE_HREF} className={styles.new}>
                <span aria-hidden="true">+</span>
                <span className={styles.newLong}>Noter un rendez-vous</span>
                <span className={styles.newShort}>
                  Noter<span className="sr-only"> un rendez-vous</span>
                </span>
              </Link>
            )}
          </div>
        </header>

        <main className={styles.main}>{children}</main>

        <nav
          data-native-navigation=""
          data-room-track=""
          aria-label="Navigation principale"
          className={styles.tabs}
        >
          {tabs.map((tab) => (
            <RoomLink
              key={tab.section}
              lane="carnet-tabs"
              section={tab.section}
              current={current}
              href={sectionHref[tab.section]}
              className={styles.tab}
            >
              {tab.section === "clients" ? Clients : tab.label}
            </RoomLink>
          ))}
          <button
            type="button"
            className={styles.tab}
            data-room-link=""
            aria-current={inSettings ? "page" : undefined}
            onClick={() => setOpen(true)}
          >
            {inSettings && <RoomIndicator lane="carnet-tabs" />}
            Réglages
          </button>
        </nav>
      </div>

      <nav
        data-native-navigation=""
        data-room-track=""
        aria-label="Navigation principale"
        className={`glass-dock ${styles.ribbon}`}
      >
        <Crystal kind="dock" />
        {ribbon.map((tab) => (
          <RoomLink
            key={tab.section}
            lane="carnet-ribbon"
            section={tab.section}
            current={current}
            href={sectionHref[tab.section]}
          >
            {tab.section === "clients" ? Clients : tab.label}
          </RoomLink>
        ))}
        <button
          type="button"
          data-room-link=""
          aria-current={inMore ? "page" : undefined}
          onClick={() => setOpen(true)}
        >
          {inMore && <RoomIndicator lane="carnet-ribbon" />}
          Plus
        </button>
      </nav>

      <SpaceMenu
        open={open}
        onClose={() => setOpen(false)}
        business={business}
        current={current}
        services="min-[900px]:hidden"
      />
    </div>
  );
}
