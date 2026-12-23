"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import { DashboardLogo } from "@/features/appearance/components/dashboard-media-provider";
import { NotificationBell } from "../components/booking-notifications";

import { RoomLink, RoomIndicator } from "../room-navigation";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { PublicLink } from "@/components/shared/public-link";
import { Sheet } from "@/components/ui/sheet";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { ReportProblem } from "@/features/support/components/report-problem";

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
  { section: "clients", label: "Clientes" },
  { section: "services", label: "Prestations" },
  { section: "loyalty", label: "Fidélité" },
];

const ribbon = tabs.slice(0, 3);

const settings: { section: DashboardSection; label: string }[] = [
  { section: "forms", label: "Fiches pré-RDV" },
  { section: "autofill", label: "Remplissage" },
  { section: "hours", label: "Horaires" },
  { section: "travel", label: "Déplacements" },
  { section: "calendar", label: "Google Calendar" },
  { section: "site", label: "Mon site" },
  { section: "appearance", label: "Apparence" },
  { section: "subscription", label: "Abonnement" },
];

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
  const inSettings = settings.some((item) => item.section === current);
  const inMore = inSettings || current === "services" || current === "loyalty";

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
              {tab.label}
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
            {tab.label}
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

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={business.name}
        description="Ton espace professionnel"
      >
        <div className="flex flex-col gap-3">
          <ul className={styles.index}>
            {/* In the tabs on a computer; on a phone, here. */}
            {tabs.slice(3).map((tab) => (
              <li key={tab.section} className={styles.phoneOnly}>
                <Link
                  href={sectionHref[tab.section]}
                  onClick={() => setOpen(false)}
                  aria-current={current === tab.section ? "page" : undefined}
                >
                  {tab.label}
                </Link>
              </li>
            ))}
            {settings.map((item) => (
              <li key={item.section}>
                <Link
                  href={sectionHref[item.section]}
                  onClick={() => setOpen(false)}
                  aria-current={current === item.section ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <PublicLink slug={business.slug} className="mt-2" />
          <ReportProblem tone="app" where="Espace pro · menu" />
          <SignOutButton />
        </div>
      </Sheet>
    </div>
  );
}
