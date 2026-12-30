"use client";

import Link, { useLinkStatus } from "next/link";
import type { Route } from "next";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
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
  bar: Map<"last", BarMove>;
  remember: (position: Position) => void;
} | null>(null);
const Owner = createContext("");
/** The room she tapped, from the tap until its page is there. */
const Going = createContext<{
  going: DashboardSection | undefined;
  setGoing: (section: DashboardSection | undefined) => void;
}>({ going: undefined, setGoing: () => {} });
/** Where the floating bar's marker was sent last, from page to page. */
export type BarMove = { from: number; to: number; at: number };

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
  const [bar] = useState(() => new Map<"last", BarMove>());
  const session = useMemo(
    () => ({ owner, position, remember, marks, bar }),
    [owner, position, marks, bar],
  );
  return (
    <Positions.Provider value={session}>
      <DashboardContinuity>{children}</DashboardContinuity>
    </Positions.Provider>
  );
}
export function NavigationOwner({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  const [going, setGoing] = useState<DashboardSection>();
  const room = useMemo(() => ({ going, setGoing }), [going]);
  return (
    <Owner.Provider value={value}>
      <Going.Provider value={room}>{children}</Going.Provider>
    </Owner.Provider>
  );
}
export const useGoingRoom = () => useContext(Going).going;

/** Inside a bar's link: the marker leaves on the tap, not when the server has
 * answered. Next takes the state back if she goes elsewhere meanwhile. */
export function GoingTo({ section }: { section: DashboardSection }) {
  const { pending } = useLinkStatus();
  const { setGoing } = useContext(Going);
  useLayoutEffect(() => {
    if (!pending) return;
    setGoing(section);
    return () => setGoing(undefined);
  }, [pending, section, setGoing]);
  return null;
}

export function useAgendaPosition() {
  const owner = useContext(Owner);
  const session = useContext(Positions);
  return owner === session?.owner ? session : null;
}

/** Each track draws one indicator. Its previous on-screen bounds survive a
 * route change so a new selection can start at the departing tab's position. */
export function RoomIndicator({
  lane,
  section,
}: {
  lane: string;
  /** Its room; without one, the menu's button. */
  section?: DashboardSection;
}) {
  const going = useGoingRoom();
  // One marker per track: it is already with the room she tapped.
  return going && going !== section ? null : <Marker lane={lane} />;
}

function Marker({ lane }: { lane: string }) {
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
  const going = useGoingRoom() === section;
  return (
    <Link
      href={href}
      data-room-link=""
      aria-current={active ? "page" : undefined}
      className={className}
    >
      <GoingTo section={section} />
      {(active || going) && <RoomIndicator lane={lane} section={section} />}
      {lane === "studio" || lane === "classique-rail" ? (
        <span className="pro-room-label">{children}</span>
      ) : (
        children
      )}
    </Link>
  );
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
  const ref = useRoomArrival(section, instant, detailKey);
  return (
    <div
      ref={ref}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      data-room={section}
    >
      {children}
    </div>
  );
}
