"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import Link from "next/link";
import { useId, useRef, useState, type CSSProperties } from "react";
import { PublicLink } from "@/components/shared/public-link";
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
            <radialGradient id={id} cx=".32" cy=".2" r=".78">
              <stop stopColor="white" />
              <stop offset=".5" stopColor="var(--signature)" />
              <stop offset="1" stopColor="currentColor" />
            </radialGradient>
          </defs>
          <circle cx="40" cy="5" r="20" fill={`url(#${id})`} />
          <ellipse
            cx="40"
            cy="5"
            rx="29"
            ry="10"
            transform="rotate(-24 40 5)"
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
          />
        </>
      )}
      {kind === "rise" && (
        <>
          <path
            d="M0 0 C19 0 19 -16 40 -16 S61 0 80 0"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle
            cx="40"
            cy="8"
            r="18"
            fill="var(--signature)"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M28 5 Q31 -5 42 -5"
            fill="none"
            stroke="white"
            strokeOpacity=".8"
            strokeLinecap="round"
            strokeWidth="2"
          />
        </>
      )}
    </svg>
  );
}

// A single outline clips both the live glass and the opaque rail. At the
// outer tabs the shoulder flows straight into the corner instead of crossing it.
function railContour(slot: number, orbit: boolean) {
  const center = 43 + 86 * slot;
  const left = slot === 0;
  const right = slot === 4;
  // Keep the command sequence identical across all positions so the clip
  // and its specular edge can interpolate even on a jump from Plus to Today.
  if (orbit) {
    return [
      "M1 39",
      left
        ? "C1 28 4 21 8 21 H8 C17 21 13 47 43 47"
        : `C1 26 11 17 23 17 H${center - 44} C${center - 25} 17 ${center - 32} 47 ${center} 47`,
      right
        ? "C417 47 413 21 422 21 H422 C426 21 429 28 429 39"
        : `C${center + 32} 47 ${center + 25} 17 ${center + 44} 17 H407 C419 17 429 26 429 39`,
      "V51 A22 22 0 0 1 407 73 H23 A22 22 0 0 1 1 51 Z",
    ].join(" ");
  }
  return [
    "M1 39",
    left
      ? "C1 30 4 23 10 17 H10 C19 8 29 1 43 1"
      : `C1 26 11 17 23 17 H${center - 46} C${center - 24} 17 ${center - 23} 1 ${center} 1`,
    right
      ? "C401 1 411 8 420 17 H420 C426 23 429 30 429 39"
      : `C${center + 23} 1 ${center + 24} 17 ${center + 46} 17 H407 C419 17 429 26 429 39`,
    "V51 A22 22 0 0 1 407 73 H23 A22 22 0 0 1 1 51 Z",
  ].join(" ");
}

function ContouredRail({ slot, orbit }: { slot: number; orbit: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const contour = railContour(slot, orbit);
  return (
    <>
      <span
        className="tab-base liquid-rail"
        aria-hidden="true"
        style={{ clipPath: `url(#${id}-rail)` }}
      >
        <Crystal kind="rail" />
      </span>
      <svg
        className="rail-shell"
        viewBox="0 0 430 74"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={`${id}-rail`} clipPathUnits="objectBoundingBox">
            <path d={contour} transform={`scale(${1 / 430} ${1 / 74})`} />
          </clipPath>
          <linearGradient id={`${id}-light`} x2="0.08" y2="1">
            <stop stopColor="white" stopOpacity=".9" />
            <stop offset=".46" stopColor="currentColor" stopOpacity=".32" />
            <stop offset=".8" stopColor="white" stopOpacity=".24" />
            <stop offset="1" stopColor="white" stopOpacity=".48" />
          </linearGradient>
        </defs>
        <path
          d={contour}
          fill="none"
          stroke={`url(#${id}-light)`}
          strokeWidth="1.1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  );
}

const tabCenter = (index: number) => `${index * 20 + 10}%`;

export function NavigationTabs({
  current,
  business,
  instant,
}: {
  current: DashboardSection;
  business: { name: string; slug: string };
  instant?: boolean;
}) {
  const { finish } = useFinish();
  const style = useDashboardStyle();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (finish.tabs === "original") return null;
  const position = main.findIndex((item) => item.section === current);
  const slot = position === -1 || open ? main.length : position;
  const OrbitIcon = main[slot]?.Icon ?? MenuIcon;
  const marker = (
    <span aria-hidden="true" className="tab-marker">
      {finish.tabs === "rise" ? (
        <span className="rise-lens" />
      ) : finish.tabs === "orbit" ? (
        <span
          className="orbit-sphere"
          style={{ "--orbit-angle": `${-30 + slot * 4}deg` } as CSSProperties}
        >
          <OrbitIcon size={20} />
          <span className="orbit-ring" />
        </span>
      ) : (
        <TabShape kind={finish.tabs} />
      )}
    </span>
  );
  return (
    <>
      <nav
        className="format-tabs"
        data-format={finish.tabs}
        data-instant={instant ? "" : undefined}
        aria-label="Navigation principale"
        style={{ "--tab-center": tabCenter(slot) } as CSSProperties}
      >
        {finish.tabs === "rise" || finish.tabs === "orbit" ? (
          <ContouredRail slot={slot} orbit={finish.tabs === "orbit"} />
        ) : (
          <span className="tab-base liquid-rail" aria-hidden="true">
            <Crystal kind="rail" />
          </span>
        )}
        {marker}
        {main.map(({ section, label, Icon }, i) => (
          <Link
            key={section}
            href={
              section === "today" && style === "classique"
                ? "/app?focus=jour"
                : sectionHref[section]
            }
            aria-current={current === section ? "page" : undefined}
            style={{ "--tab-spot": tabCenter(i) } as CSSProperties}
            data-selected={slot === i ? "" : undefined}
          >
            <Icon size={19} />
            <span>{label}</span>
          </Link>
        ))}
        <button
          type="button"
          ref={trigger}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-current={position === -1 ? "page" : undefined}
          style={{ "--tab-spot": tabCenter(main.length) } as CSSProperties}
          data-selected={slot === main.length ? "" : undefined}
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
