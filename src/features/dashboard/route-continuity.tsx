"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useMemo,
  type MouseEvent,
  type ReactNode,
} from "react";
import { sectionHref, type DashboardSection } from "./sections";
import { useScrollBoundary } from "./scroll-boundary";

type Room = { key: string; section: DashboardSection; detail: boolean };
type ClientTrail = { id: string; from: DOMRect; returning?: DOMRect };
type Continuity = {
  visitRoom: (room: Room) => Room | undefined;
  getClientTrail: () => ClientTrail | undefined;
  finishClientVisit: (trail: ClientTrail, returning?: DOMRect) => void;
};
const Context = createContext<Continuity | null>(null);
const roomOrder = Object.keys(sectionHref) as DashboardSection[];

function canMove(element: HTMLElement) {
  return (
    typeof element.animate === "function" &&
    element.closest<HTMLElement>("[data-motion]")?.dataset.motion ===
      "standard" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function DashboardContinuity({ children }: { children: ReactNode }) {
  const dashboard = useRef<HTMLDivElement>(null);
  useScrollBoundary(dashboard);
  const roomRef = useRef<Room>(undefined);
  const clientTrailRef = useRef<ClientTrail>(undefined);
  const continuity = useMemo<Continuity>(
    () => ({
      visitRoom(room) {
        const previous = roomRef.current;
        roomRef.current = room;
        return previous;
      },
      getClientTrail: () => clientTrailRef.current,
      finishClientVisit(trail, returning) {
        if (clientTrailRef.current === trail) {
          clientTrailRef.current = returning
            ? { ...trail, returning }
            : undefined;
        }
      },
    }),
    [],
  );

  function remember(event: MouseEvent) {
    if (
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("a[data-client-origin]")
        : null;
    const id = link?.dataset.clientOrigin;
    const name = link?.querySelector("[data-client-anchor]");
    if (id && name) {
      clientTrailRef.current = { id, from: name.getBoundingClientRect() };
    }
  }

  return (
    <Context.Provider value={continuity}>
      <div ref={dashboard} className="contents" onClickCapture={remember}>
        {children}
      </div>
    </Context.Provider>
  );
}

export function useRoomArrival(
  section: DashboardSection,
  instant: boolean | undefined,
  detailKey: string | undefined,
) {
  const pathname = usePathname();
  const continuity = useContext(Context);
  const ref = useRef<HTMLDivElement>(null);
  const key = `${section}:${detailKey ?? pathname}`;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!continuity || !element) return;
    const detail = !!detailKey;
    const previous = continuity.visitRoom({ key, section, detail });
    if (!previous || previous.key === key || instant || !canMove(element))
      return;
    const paired = (value: DashboardSection) =>
      value === "today" || value === "agenda";
    if (paired(section) && paired(previous.section)) return;
    // Route shells can remount. The active tab and individual card carry
    // their own motion while the new page settles on a single live layer.
    const back =
      section === previous.section
        ? previous.detail && !detail
        : roomOrder.indexOf(section) < roomOrder.indexOf(previous.section);
    const animation = element.animate(
      [
        {
          clipPath: back ? "inset(0 14px 0 0)" : "inset(0 0 0 14px)",
          opacity: 0.9,
        },
        { clipPath: "inset(0)", opacity: 1 },
      ],
      {
        id: "pro-room-travel",
        duration: 180,
        easing: "cubic-bezier(.22,.77,.18,1)",
      },
    );
    return () => animation.cancel();
  }, [detailKey, instant, key, continuity, section]);
  return ref;
}

/** Move the same name into the profile when its data is ready. */
export function ClientNameTransition({
  id,
  detail = false,
  children,
}: {
  id: string;
  detail?: boolean;
  children: ReactNode;
}) {
  const continuity = useContext(Context);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const trail = continuity?.getClientTrail();
    if (!element || !continuity || !trail || trail.id !== id) return;
    if (!detail && !trail.returning) return;

    if (!detail) {
      const row = element.closest("a");
      row?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
      row?.focus({ preventScroll: true });
    }

    const to = element.getBoundingClientRect();
    const from = detail ? trail.from : trail.returning!;
    const settled = () => {
      element.removeAttribute("data-client-moving");
      if (!detail) continuity.finishClientVisit(trail);
    };
    let animation: Animation | undefined;
    if (
      from.width &&
      from.height &&
      to.width &&
      to.height &&
      canMove(element)
    ) {
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const scale = Math.max(0.55, Math.min(1.8, from.height / to.height));
      element.setAttribute("data-client-moving", "");
      animation = element.animate(
        [
          {
            transformOrigin: "top left",
            transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
          },
          { transformOrigin: "top left", transform: "none" },
        ],
        {
          id: "pro-client-travel",
          duration: 230,
          easing: "cubic-bezier(.22,.77,.18,1)",
        },
      );
    }
    if (animation) void animation.finished.then(settled, () => undefined);
    else if (!detail) queueMicrotask(settled);
    return () => {
      const position = element.getBoundingClientRect();
      animation?.cancel();
      element.removeAttribute("data-client-moving");
      if (detail) {
        continuity.finishClientVisit(trail, position.width ? position : to);
      }
    };
  }, [detail, id, continuity]);
  const Tag = detail ? "div" : "span";
  return (
    <Tag
      ref={(element) => {
        ref.current = element;
      }}
      data-client-anchor=""
      className="block min-w-0"
    >
      {children}
    </Tag>
  );
}
