"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { PublicLink } from "@/components/shared/public-link";
import {
  BellIcon,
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
  StarIcon,
  TagIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Crystal } from "@/features/appearance/optics/crystal";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { ReportProblem } from "@/features/support/components/report-problem";
import { cn } from "@/lib/cn";

import { sectionHref, type DashboardSection } from "../sections";

// Everything that is not in the bar, on one screen under the thumb: her
// public page first (the address she gives out), then her rooms by what they
// are for. One menu for every style, so no room is missing from one of them.

type Room = {
  section: DashboardSection;
  label: string;
  Icon: typeof GiftIcon;
};

const groups: { title: string; rooms: Room[] }[] = [
  {
    title: "Tes journées",
    rooms: [
      { section: "requests", label: "À valider", Icon: MessageIcon },
      { section: "hours", label: "Horaires", Icon: ClockIcon },
      { section: "travel", label: "Déplacements", Icon: PinIcon },
      {
        section: "calendar",
        label: "Google Calendar",
        Icon: CalendarSyncIcon,
      },
    ],
  },
  {
    title: "Ta clientèle",
    rooms: [
      { section: "loyalty", label: "Fidélité", Icon: GiftIcon },
      { section: "forms", label: "Questionnaires", Icon: NoteIcon },
      { section: "emails", label: "E-mails", Icon: MailIcon },
      { section: "autofill", label: "Liste d’attente", Icon: BellIcon },
    ],
  },
  {
    title: "Ton argent",
    rooms: [
      { section: "money", label: "Argent reçu", Icon: CoinsIcon },
      { section: "payments", label: "Paiement en ligne", Icon: CardIcon },
      { section: "offers", label: "Offres et codes", Icon: TagIcon },
    ],
  },
  {
    title: "Ton espace",
    rooms: [
      { section: "site", label: "Mon site", Icon: GlobeIcon },
      { section: "appearance", label: "Apparence", Icon: PaletteIcon },
      { section: "subscription", label: "Abonnement", Icon: StarIcon },
    ],
  },
];

/** The icon of each room of this menu: « Plus » wears it while she is there. */
export const menuRoomIcons: Partial<Record<DashboardSection, Room["Icon"]>> =
  Object.fromEntries(
    groups.flatMap(({ rooms }) => rooms.map((r) => [r.section, r.Icon])),
  );

export function SpaceMenu({
  business,
  current,
  services,
  ...sheet
}: {
  business: { name: string; slug: string };
  current: DashboardSection;
  /** The bar has no « Prestations » below this width: it is then here. */
  services?: "md:hidden" | "min-[900px]:hidden";
} & Pick<
  React.ComponentProps<typeof Sheet>,
  "open" | "onClose" | "returnFocus"
>) {
  const { open, onClose } = sheet;
  // The menu waits for the room: closing on the tap would show the page she
  // is leaving again. It goes away with that page, or here in a preview.
  const [going, setGoing] = useState<DashboardSection>();
  const leave = () => {
    setGoing(undefined);
    onClose();
  };
  const close = useRef(leave);
  const here = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    close.current = leave;
  });
  useEffect(() => {
    if (going === current) close.current();
  }, [going, current]);
  useEffect(() => {
    if (open) here.current?.scrollIntoView?.({ block: "center" });
  }, [open]);
  const room = ({ section, label, Icon }: Room, className?: string) => (
    <Link
      key={section}
      href={sectionHref[section]}
      aria-current={current === section ? "page" : undefined}
      ref={current === section ? here : undefined}
      data-room-origin={section}
      data-going={going === section ? "" : undefined}
      onClick={(event) => {
        if (current === section) return leave();
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        setGoing(section);
      }}
      className={cn(
        "menu-room flex min-w-0 flex-col justify-between gap-3 px-2.5 py-3 text-[13px] leading-tight font-medium text-ink transition-colors hover:bg-accent-soft/60 focus-visible:-outline-offset-2 active:bg-accent-soft aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-strong",
        className ?? "min-h-[78px]",
      )}
    >
      <Icon size={21} className="shrink-0 text-accent-strong" />
      <span className="wrap-anywhere">{label}</span>
    </Link>
  );
  return (
    <Sheet {...sheet} onClose={leave} title={business.name}>
      <div className="flex flex-col gap-5">
        <PublicLink slug={business.slug} />
        <nav
          aria-label="Toutes les rubriques"
          aria-busy={going ? true : undefined}
          className="flex flex-col gap-5"
        >
          {services ? (
            <div
              className={cn(
                "glass-surface overflow-hidden rounded-2xl border border-line bg-paper",
                services,
              )}
            >
              <Crystal kind="card" />
              {room(
                { section: "services", label: "Prestations", Icon: SparkIcon },
                cn(
                  "min-h-14 !flex-row items-center !justify-start !px-3.5",
                  services,
                ),
              )}
            </div>
          ) : null}
          {groups.map(({ title, rooms }) => (
            <section key={title} className="flex flex-col gap-2">
              <h3 className="font-display text-[19px] leading-tight text-ink">
                {title}
              </h3>
              <div
                className={cn(
                  "glass-surface grid divide-x divide-line overflow-hidden rounded-2xl border border-line bg-paper",
                  // Four rooms make a square, not a row and one left alone.
                  rooms.length % 2 === 0
                    ? "grid-cols-2 [&>:nth-of-type(even)]:border-e-0 [&>:nth-of-type(n+3)]:border-t [&>:nth-of-type(n+3)]:border-line"
                    : "grid-cols-3",
                )}
              >
                <Crystal kind="card" />
                {rooms.map((item) => room(item))}
              </div>
            </section>
          ))}
        </nav>
        <div className="flex flex-col gap-3">
          <ReportProblem tone="app" where="Espace pro · menu" />
          <SignOutButton />
        </div>
      </div>
    </Sheet>
  );
}
