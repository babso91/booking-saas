"use client";

import Link from "next/link";
import type { Route } from "next";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  ViewTransition,
  type ReactNode,
} from "react";
import type { AgendaView } from "@/features/agenda/client/dates";
import {
  useSelectionIndicator,
  type SelectionPositions,
} from "./room-indicator-motion";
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
  instant,
  children,
}: {
  section: DashboardSection;
  instant?: boolean;
  children: ReactNode;
}) {
  const owner = useContext(Owner);
  // A deep-linked sheet animates separately. Page snapshots paint above its portal.
  if (
    !ViewTransition ||
    instant ||
    (section !== "agenda" && section !== "today")
  )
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
