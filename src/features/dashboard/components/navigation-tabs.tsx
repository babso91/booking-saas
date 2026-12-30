"use client";

import { useClientWords } from "@/features/experience/studio/wording";
import { Crystal } from "@/features/appearance/optics/crystal";
import Link from "next/link";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  CalendarIcon,
  ClockIcon,
  UsersIcon,
  SparkIcon,
  MenuIcon,
} from "@/components/ui/icons";
import { useFinish } from "@/features/appearance/components/finish-provider";
import type { Finish } from "@/features/appearance/finish";
import { menuRoomIcons, SpaceMenu } from "./space-menu";
import { GoingTo, useAgendaPosition, useGoingRoom } from "../room-navigation";
import { sectionHref, type DashboardSection } from "../sections";

const main = [
  { section: "today", label: "Aujourd’hui", Icon: ClockIcon },
  { section: "agenda", label: "Agenda", Icon: CalendarIcon },
  { section: "clients", label: "Clients", Icon: UsersIcon },
  { section: "services", label: "Prestations", Icon: SparkIcon },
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

/**
 * Every page draws its own bar. The new one starts where the last one sent its
 * marker, and takes the move up at the same moment: she sees one bar.
 */
function useCarriedSlot(slot: number, instant?: boolean) {
  const nav = useRef<HTMLElement>(null);
  const bar = useAgendaPosition()?.bar;
  const [carried, setCarried] = useState(() => {
    const last = instant ? undefined : bar?.get("last");
    if (!last) return undefined;
    if (last.to !== slot) return { from: last.to, at: undefined };
    return performance.now() - last.at < ROLL
      ? { from: last.from, at: last.at }
      : undefined;
  });
  const startedAt = useRef<number>(undefined);

  useLayoutEffect(() => {
    if (carried) {
      // The browser must have seen the old place, or nothing moves.
      visibleSlot(nav.current);
      startedAt.current = carried.at;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- before the first paint, on purpose: the second place is what starts the move
      setCarried(undefined);
      return;
    }
    if (startedAt.current === undefined) return;
    const elapsed = performance.now() - startedAt.current;
    startedAt.current = undefined;
    for (const move of nav.current?.getAnimations?.({ subtree: true }) ?? [])
      if (move instanceof CSSTransition) move.currentTime = elapsed;
  }, [carried]);

  useLayoutEffect(() => {
    const last = bar?.get("last");
    if (last?.to !== slot)
      bar?.set("last", {
        // Tapped again on its way: it leaves from where it is seen.
        from: visibleSlot(nav.current) ?? last?.to ?? slot,
        to: slot,
        at: performance.now(),
      });
  }, [bar, slot]);

  return { nav, shown: carried?.from ?? slot };
}
/** The longest move of the bar (--rail-motion). */
const ROLL = 320;

const tabCenter = (index: number) => `${index * 20 + 10}%`;

/** Where the marker is on screen now, between two tabs while it moves. */
function visibleSlot(nav: HTMLElement | null) {
  const center = nav
    ? parseFloat(getComputedStyle(nav).getPropertyValue("--tab-center"))
    : NaN;
  return Number.isNaN(center) ? undefined : (center - 10) / 20;
}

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
  const { Clients } = useClientWords();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const going = useGoingRoom();
  const position = main.findIndex((item) => item.section === current);
  const target = main.findIndex((item) => item.section === (going ?? current));
  const { nav, shown: slot } = useCarriedSlot(
    target === -1 || open ? main.length : target,
    instant,
  );
  if (finish.tabs === "original") return null;
  // In a room of the menu, « Plus » wears that room's icon.
  const MoreIcon = menuRoomIcons[current] ?? MenuIcon;
  const OrbitIcon = main[slot]?.Icon ?? MoreIcon;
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
        ref={nav}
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
            href={sectionHref[section]}
            aria-current={current === section ? "page" : undefined}
            style={{ "--tab-spot": tabCenter(i) } as CSSProperties}
            data-selected={slot === i ? "" : undefined}
            className="min-w-0"
          >
            <GoingTo section={section} />
            <Icon size={19} />
            <span className="block max-w-full truncate">
              {section === "clients" ? Clients : label}
            </span>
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
          <MoreIcon size={19} />
          <span>Plus</span>
        </button>
      </nav>
      <SpaceMenu
        open={open}
        onClose={() => setOpen(false)}
        business={business}
        current={current}
        returnFocus={trigger}
      />
    </>
  );
}
