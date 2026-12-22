"use client";

import Link, { useLinkStatus } from "next/link";
import type { Route } from "next";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  ViewTransition,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { AgendaView } from "@/features/agenda/client/dates";
import {
  useSelectionIndicator,
  type SelectionPositions,
} from "./room-indicator-motion";
import { DashboardContinuity, useRoomArrival } from "./route-continuity";
import type { DashboardSection } from "./sections";

type Position = { anchor: string; view: AgendaView | null; cancelled: boolean };
const Positions = createContext<{
  owner: string;
  position: Position | null;
  marks: SelectionPositions;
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
  const [marks] = useState<SelectionPositions>(() => new Map());
  const session = useMemo(
    () => ({ owner, position, remember, marks }),
    [owner, position, marks],
  );
  return (
    <Positions.Provider value={session}>
      <DashboardContinuity>{children}</DashboardContinuity>
    </Positions.Provider>
  );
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
  const axis = lane === "classique-rail" || lane === "carnet-tabs" ? "y" : "x";
  const marker = useSelectionIndicator(marks, lane, axis, "pro-room-indicator");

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
    <RoomNavigationLink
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
    </RoomNavigationLink>
  );
}

function clearTouchPress(event: PointerEvent<HTMLAnchorElement>) {
  if (event.isPrimary && event.pointerType === "touch") {
    event.currentTarget.removeAttribute("data-room-pressed");
  }
}

export function RoomNavigationLink({
  children,
  ...props
}: ComponentProps<typeof Link<Route>>) {
  return (
    <Link
      {...props}
      onPointerDown={(event) => {
        // On touchscreens, :active can wait to distinguish a tap from a scroll.
        if (event.isPrimary && event.pointerType === "touch") {
          event.currentTarget.setAttribute("data-room-pressed", "");
        }
      }}
      onPointerUp={clearTouchPress}
      onPointerCancel={clearTouchPress}
      onLostPointerCapture={clearTouchPress}
    >
      {children}
      <RoomLinkFeedback />
    </Link>
  );
}

function RoomLinkFeedback() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      data-room-feedback=""
      data-pending={pending ? "" : undefined}
    />
  );
}

function transitionName(owner: string, part: string) {
  return "pro-room-" + owner.replaceAll(":", "-") + "-" + part;
}

export function RoomContent({
  section,
  instant,
  detailKey,
  children,
}: {
  section: DashboardSection;
  instant?: boolean;
  detailKey?: string;
  children: ReactNode;
}) {
  const owner = useContext(Owner);
  const ref = useRoomArrival(section, instant, detailKey);
  const body = (
    <div
      ref={ref}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      data-room={section}
    >
      {children}
    </div>
  );
  // A deep-linked sheet animates separately. Page snapshots paint above its portal.
  if (
    !ViewTransition ||
    instant ||
    (section !== "agenda" && section !== "today")
  )
    return body;
  return (
    <ViewTransition
      name={transitionName(owner, "body")}
      default="none"
      share={"pro-room-" + section}
    >
      {body}
    </ViewTransition>
  );
}
