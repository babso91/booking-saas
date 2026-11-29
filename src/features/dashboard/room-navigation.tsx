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
import type { DashboardSection } from "./sections";

type Position = { anchor: string; view: AgendaView | null; cancelled: boolean };
const Positions = createContext<{
  owner: string;
  position: Position | null;
  remember: (position: Position) => void;
} | null>(null);
const Owner = createContext("");

// This layout survives page navigation, but never a change of membership.
// Only the calendar position lives here: pages always read their own data.
export function NavigationSession({
  owner,
  children,
}: {
  owner: string;
  children: ReactNode;
}) {
  const [position, remember] = useState<Position | null>(null);
  const session = useMemo(
    () => ({ owner, position, remember }),
    [owner, position],
  );
  return <Positions.Provider value={session}>{children}</Positions.Provider>;
}
export const NavigationOwner = Owner.Provider;
export function useAgendaPosition() {
  const owner = useContext(Owner);
  const session = useContext(Positions);
  return owner === session?.owner ? session : null;
}

/** Snapshot the active link together with its label, so the travelling highlight
 * never covers the text. Keep the same native anchor for keyboard and history. */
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
  const owner = useContext(Owner);
  const paired = section === "today" || section === "agenda";
  const active = current === section;
  const link = (
    <Link
      href={href}
      data-room-link={paired ? "" : undefined}
      aria-current={active ? "page" : undefined}
      className={className}
    >
      {paired && active && (
        <span
          aria-hidden="true"
          className="pro-room-indicator"
          data-lane={lane}
        />
      )}
      {children}
    </Link>
  );
  return paired && active && ViewTransition ? (
    <ViewTransition
      name={transitionName(owner, lane)}
      default="none"
      share="pro-room-glide"
    >
      {link}
    </ViewTransition>
  ) : (
    link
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
