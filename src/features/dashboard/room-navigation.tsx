"use client";

import Link from "next/link";
import type { Route } from "next";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  ViewTransition,
  type ReactNode,
} from "react";
import type { AgendaView } from "@/features/agenda/client/dates";
import { stretchBetween } from "./room-indicator-motion";
import type { DashboardSection } from "./sections";

type Position = { anchor: string; view: AgendaView | null; cancelled: boolean };
type Mark = { rect: DOMRect; at: number };
const Positions = createContext<{
  owner: string;
  position: Position | null;
  marks: Map<string, Mark>;
  remember: (position: Position) => void;
} | null>(null);
const Owner = createContext("");

// This layout survives page navigation, but never a change of membership.
// Keeps the calendar bookmark and the geometry of the departing indicator.
export function NavigationSession({
  owner,
  children,
}: {
  owner: string;
  children: ReactNode;
}) {
  const [position, remember] = useState<Position | null>(null);
  const [marks] = useState(() => new Map<string, Mark>());
  const session = useMemo(
    () => ({ owner, position, remember, marks }),
    [owner, position, marks],
  );
  return <Positions.Provider value={session}>{children}</Positions.Provider>;
}
export const NavigationOwner = Owner.Provider;
export function useAgendaPosition() {
  const owner = useContext(Owner);
  const session = useContext(Positions);
  return owner === session?.owner ? session : null;
}

/** Each track draws one indicator. Its previous on-screen bounds survive a
 * route change so a new selection can start at the departing tab's position. */
export function RoomIndicator({ lane }: { lane: string }) {
  const marks = useAgendaPosition()?.marks;
  const marker = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = marker.current;
    if (!element || !marks) return;
    const box = element.getBoundingClientRect();
    const visible = box.width > 0 && box.height > 0;
    const previous = visible ? marks.get(lane) : undefined;
    if (visible) marks.delete(lane);
    const motion =
      element.closest<HTMLElement>("[data-motion]")?.dataset.motion;
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const mayAnimate =
      motion === "standard" &&
      typeof element.animate === "function" &&
      !preference?.matches;
    let animation: Animation | undefined;
    if (
      previous &&
      performance.now() - previous.at < 200 &&
      mayAnimate &&
      (Math.abs(box.x - previous.rect.x) > 1 ||
        Math.abs(box.y - previous.rect.y) > 1)
    ) {
      const vertical = lane === "classique-rail" || lane === "carnet-tabs";
      animation = element.animate(
        stretchBetween(previous.rect, box, vertical ? "y" : "x"),
        {
          id: "pro-room-indicator",
          duration: 340,
          easing: "cubic-bezier(.32, .02, .14, 1)",
        },
      );
    }
    const respectMotion = (event: MediaQueryListEvent) => {
      if (event.matches) animation?.cancel();
    };
    if (animation) preference?.addEventListener("change", respectMotion);

    return () => {
      preference?.removeEventListener("change", respectMotion);
      const live = element.getBoundingClientRect();
      const rect = live.width && live.height ? live : box;
      if (rect.width && rect.height)
        marks.set(lane, { rect, at: performance.now() });
      animation?.cancel();
    };
  }, [lane, marks]);

  return (
    <span
      ref={marker}
      aria-hidden="true"
      className="pro-room-indicator"
      data-lane={lane}
    />
  );
}

export function RoomLink({
  section,
  current,
  lane,
  href,
  className,
  children,
}: {
  section: DashboardSection;
  current: DashboardSection;
  lane: string;
  href: Route;
  className?: string;
  children: ReactNode;
}) {
  const active = current === section;
  return (
    <Link
      href={href}
      data-room-link=""
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {active && <RoomIndicator lane={lane} />}
      {lane === "studio" || lane === "classique-rail" ? (
        <span className="pro-room-label">{children}</span>
      ) : (
        children
      )}
    </Link>
  );
}

function transitionName(owner: string, part: string) {
  return "pro-room-" + owner.replaceAll(":", "-") + "-" + part;
}

export function RoomContent({
  section,
  children,
}: {
  section: DashboardSection;
  children: ReactNode;
}) {
  const owner = useContext(Owner);
  if (!ViewTransition || (section !== "agenda" && section !== "today"))
    return children;
  return (
    <ViewTransition
      name={transitionName(owner, "body")}
      default="none"
      share={"pro-room-" + section}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-room={section}>
        {children}
      </div>
    </ViewTransition>
  );
}

/** The same person's name travels from her directory row to the heading and back. */
export function ClientNameTransition({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  const owner = useContext(Owner);
  if (!ViewTransition || !owner) return children;
  return (
    <ViewTransition
      name={transitionName(owner, "client-" + id)}
      default="none"
      share="pro-room-glide"
    >
      {children}
    </ViewTransition>
  );
}
