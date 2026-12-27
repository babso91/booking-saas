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
/** The tile of « Plus » she tapped, and the menu it was in. */
type RoomTrail = {
  section: string;
  tile: HTMLElement;
  from: DOMRect;
  menu: string;
};
type Continuity = {
  getRoomTrail: () => RoomTrail | undefined;
  finishRoomTrail: () => void;
  visitRoom: (room: Room) => Room | undefined;
  getClientTrail: () => ClientTrail | undefined;
  finishClientVisit: (trail: ClientTrail, returning?: DOMRect) => void;
};
const Context = createContext<Continuity | null>(null);
const roomOrder = Object.keys(sectionHref) as DashboardSection[];

export function canMove(element: HTMLElement) {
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
  const roomTrailRef = useRef<RoomTrail>(undefined);
  const continuity = useMemo<Continuity>(
    () => ({
      getRoomTrail: () => roomTrailRef.current,
      finishRoomTrail() {
        roomTrailRef.current = undefined;
      },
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
    // The menu is a portal: its clicks still come through here.
    const tile =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-room-origin]")
        : null;
    // Any other tap leaves another way: its trail is not this one.
    roomTrailRef.current = undefined;
    if (tile) {
      const sheet = tile.closest("[data-sheet]");
      roomTrailRef.current = {
        section: tile.dataset.roomOrigin!,
        tile: tile.cloneNode(true) as HTMLElement,
        from: tile.getBoundingClientRect(),
        menu: sheet ? getComputedStyle(sheet).backgroundColor : "",
      };
    }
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

/**
 * The tile she tapped becomes the room: the menu falls away around it, it
 * opens to the room's size, and its name goes to the room's title. Drawn
 * inside the room, so under the bar; transforms and opacity only.
 */
function openFromTile(room: HTMLElement, trail: RoomTrail, onOpen: () => void) {
  const box = room.getBoundingClientRect();
  const height = Math.min(box.bottom, window.innerHeight) - box.top;
  if (!box.width || height <= 0) return onOpen();
  const { from } = trail;
  const layer = document.createElement("div");
  layer.className = "room-opening";
  layer.setAttribute("aria-hidden", "true");
  layer.inert = true;
  const part = (kind: string) => {
    const element = document.createElement("div");
    element.dataset.part = kind;
    return layer.appendChild(element);
  };
  const menu = part("menu");
  const plate = part("plate");
  const name = part("name");
  for (const element of [menu, plate])
    Object.assign(element.style, {
      top: `${box.top}px`,
      left: `${box.left}px`,
      width: `${box.width}px`,
      height: `${height}px`,
    });
  menu.style.backgroundColor = trail.menu;
  Object.assign(name.style, {
    top: `${from.top}px`,
    left: `${from.left}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  });
  name.append(...trail.tile.cloneNode(true).childNodes);
  room.append(layer);
  const heading = room.querySelector("h1");
  const title = heading?.getBoundingClientRect();
  const label = name.querySelector("span")?.getBoundingClientRect();
  let travel = "none";
  if (heading && title?.width && label?.width) {
    // From the label's left edge to the title's, growing towards its size.
    name.style.transformOrigin = `${label.left - from.left}px ${label.top + label.height / 2 - from.top}px`;
    travel = `translate(${title.left - label.left}px, ${title.top + title.height / 2 - label.top - label.height / 2}px) scale(${Math.min(2, parseFloat(getComputedStyle(heading).fontSize) / 13)})`;
  }
  const time = {
    id: "pro-room-opening",
    duration: 440,
    fill: "both",
  } as const;
  const easing = "cubic-bezier(.3,.6,.1,1)";
  const open = 0.58;
  const moves = [
    // Whole until the plate covers it: the room never shows half through.
    menu.animate(
      [
        { opacity: 1 },
        { opacity: 1, offset: open },
        { opacity: 0, offset: open },
        { opacity: 0 },
      ],
      time,
    ),
    plate.animate(
      [
        {
          transform: `translate(${from.left - box.left}px, ${from.top - box.top}px) scale(${from.width / box.width}, ${from.height / height})`,
          opacity: 1,
          easing,
        },
        { transform: "none", opacity: 1, offset: open },
        { transform: "none", opacity: 0 },
      ],
      time,
    ),
    name.animate(
      [
        { transform: "none", opacity: 1, easing },
        { transform: travel, opacity: 1, offset: open },
        { transform: travel, opacity: 0 },
      ],
      time,
    ),
  ];
  // Its icon is already on « Plus »: only the name goes to the title.
  const icon = name.querySelector("svg");
  if (icon)
    moves.push(
      icon.animate(
        [{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }],
        time,
      ),
    );
  const clear = () => {
    moves.forEach((move) => move.cancel());
    layer.remove();
  };
  moves[1]!.onfinish = () => {
    clear();
    onOpen();
  };
  return clear;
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
    const trail = continuity.getRoomTrail();
    if (trail?.section === section && !instant && canMove(element))
      return openFromTile(element, trail, continuity.finishRoomTrail);
    if (!previous || previous.key === key || instant || !canMove(element))
      return;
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
