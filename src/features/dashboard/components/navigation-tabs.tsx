"use client";

import Link from "next/link";
import {
  useId,
  useRef,
  useState,
  ViewTransition,
  type CSSProperties,
} from "react";
import { PublicLink } from "@/components/shared/public-link";
import { RoomNavigationLink } from "../room-navigation";
import {
  BellIcon,
  CalendarIcon,
  CardIcon,
  ClockIcon,
  UsersIcon,
  SparkIcon,
  MenuIcon,
  PaletteIcon,
  GiftIcon,
  CalendarSyncIcon,
  GlobeIcon,
  NoteIcon,
  PinIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useDashboardStyle } from "@/features/appearance/components/appearance-provider";
import { useFinish } from "@/features/appearance/components/finish-provider";
import type { Finish } from "@/features/appearance/finish";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { ReportProblem } from "@/features/support/components/report-problem";
import { sectionHref, type DashboardSection } from "../sections";

const main = [
  { section: "today", label: "Aujourd’hui", Icon: ClockIcon },
  { section: "agenda", label: "Agenda", Icon: CalendarIcon },
  { section: "clients", label: "Clientes", Icon: UsersIcon },
  { section: "services", label: "Prestations", Icon: SparkIcon },
] as const;
const more = [
  { section: "appearance", label: "Apparence", Icon: PaletteIcon },
  { section: "hours", label: "Horaires", Icon: ClockIcon },
  { section: "travel", label: "Déplacements", Icon: PinIcon },
  { section: "loyalty", label: "Fidélité", Icon: GiftIcon },
  { section: "forms", label: "Fiches pré-RDV", Icon: NoteIcon },
  { section: "autofill", label: "Remplissage", Icon: BellIcon },
  { section: "calendar", label: "Google Calendar", Icon: CalendarSyncIcon },
  { section: "site", label: "Mon site", Icon: GlobeIcon },
  { section: "subscription", label: "Abonnement", Icon: CardIcon },
] as const;

export function TabShape({ kind }: { kind: Finish["tabs"] }) {
  const id = useId()
    .replaceAll(":", "")
    .replaceAll("«", "")
    .replaceAll("»", "");
  return (
    <svg
      viewBox="0 0 80 60"
      className="tab-shape"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {kind === "original" && (
        <rect
          x="8"
          y="13"
          width="64"
          height="38"
          rx="18"
          fill="currentColor"
          opacity=".27"
        />
      )}
      {kind === "wave" && (
        <>
          <g className="tab-wave-standard">
            <path
              d="M0 51 C20 51 23 34 40 34 S60 51 80 51"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.7"
            />
            <path
              d="M0 51 C20 51 23 34 40 34 S60 51 80 51 L80 60 H0Z"
              fill="currentColor"
              opacity=".2"
            />
          </g>
          <g className="tab-wave-glass">
            <defs>
              <linearGradient id={id} x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".36" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".04" />
              </linearGradient>
            </defs>
            <path
              d="M0 56 C17 56 15 10 29 6 C34 3 46 3 51 6 C65 10 63 56 80 56 Z"
              fill={`url(#${id})`}
            />
            <path
              className="tab-wave-edge"
              d="M-400 56 H0 C17 56 15 10 29 6 C34 3 46 3 51 6 C65 10 63 56 80 56 H480"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </>
      )}
      {kind === "beam" && (
        <>
          <defs>
            <linearGradient
              id={id}
              x2="0"
              y2="1"
              gradientUnits="objectBoundingBox"
            >
              <stop stopColor="currentColor" stopOpacity=".68" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M29 4 H51 L74 49 H6Z" fill={"url(#" + id + ")"} />
          <rect
            x="28"
            y="2"
            width="24"
            height="3.3"
            rx="1.6"
            fill="currentColor"
          />
        </>
      )}
      {kind === "orbit" && (
        <>
          <defs>
            <linearGradient id={id} x2="0.75" y2="1">
              <stop stopColor="var(--nav-orbit-light, var(--signature))" />
              <stop offset="1" stopColor="var(--signature)" />
            </linearGradient>
          </defs>
          <path
            d="M7 7 Q15 7 19 18 C25 34 55 34 61 18 Q65 7 73 7"
            fill="none"
            stroke="currentColor"
            opacity=".65"
            strokeWidth="1.15"
          />
          <circle
            cx="40"
            cy="9"
            r="17"
            fill={`url(#${id})`}
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M29 3 Q34 -4 41 -4"
            fill="none"
            stroke="white"
            strokeOpacity=".76"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      )}
      {kind === "rise" && (
        <>
          <path
            d="M0 12 C14 12 16 -6 40 -6 S66 12 80 12 V39 Q40 51 0 39Z"
            fill="var(--nav-base)"
          />
          <path
            d="M0 12 C14 12 16 -6 40 -6 S66 12 80 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle cx="40" cy="13" r="15" fill="currentColor" opacity=".16" />
        </>
      )}
    </svg>
  );
}

export function NavigationTabs({
  current,
  business,
  owner,
  instant,
}: {
  current: DashboardSection;
  business: { name: string; slug: string };
  owner: string;
  instant?: boolean;
}) {
  const { finish } = useFinish();
  const style = useDashboardStyle();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (finish.tabs === "original") return null;
  const position = main.findIndex((item) => item.section === current);
  const slot = position === -1 || open ? main.length : position;
  const marker = (
    <span aria-hidden="true" className="tab-marker">
      <TabShape kind={finish.tabs} />
    </span>
  );
  return (
    <>
      <nav
        className="format-tabs"
        data-format={finish.tabs}
        aria-label="Navigation principale"
        style={{ "--tab-center": slot * 20 + 10 + "%" } as CSSProperties}
      >
        <span className="tab-base liquid-rail" aria-hidden="true" />
        {!instant && typeof ViewTransition !== "undefined" ? (
          <ViewTransition
            name={"pro-tabs-" + owner.replace(/[^a-z0-9-]/gi, "-")}
            share="pro-room-glide"
            default="none"
          >
            {marker}
          </ViewTransition>
        ) : (
          marker
        )}
        {main.map(({ section, label, Icon }, i) => (
          <RoomNavigationLink
            key={section}
            href={
              section === "today" && style === "classique"
                ? "/app?focus=jour"
                : sectionHref[section]
            }
            aria-current={current === section ? "page" : undefined}
            data-selected={slot === i ? "" : undefined}
          >
            <Icon size={19} />
            <span>{label}</span>
          </RoomNavigationLink>
        ))}
        <button
          type="button"
          ref={trigger}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-current={position === -1 ? "page" : undefined}
          data-selected={slot === 4 ? "" : undefined}
        >
          <MenuIcon size={19} />
          <span>Plus</span>
        </button>
      </nav>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        returnFocus={trigger}
        title={business.name}
      >
        <div className="grid gap-2">
          {more.map(({ section, label, Icon }) => (
            <Link
              className="glass-surface flex min-h-12 items-center gap-3 rounded-2xl border border-line px-4 font-medium"
              key={section}
              href={sectionHref[section]}
              aria-current={current === section ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <Icon size={20} />
              {label}
            </Link>
          ))}
          <PublicLink slug={business.slug} />
          <ReportProblem tone="app" where="Espace pro · menu" />
          <SignOutButton />
        </div>
      </Sheet>
    </>
  );
}
