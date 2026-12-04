"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { FULL_INSET, insetOf, markReturn, triggerOf } from "../engine/origin";

import type { ShowcaseGroup } from "../catalog/model";
import type { SiteConfig } from "../engine/config";
import type { UsualHours } from "../practical";
import type { ReviewPage } from "@/features/reviews/model";

import {
  CLIENT_VIEW_PATH,
  FRAME_ESCAPE,
  FRAME_READY,
  FRAME_SHOW,
  fromOwnWindow,
  type FrameShow,
} from "./client-view-protocol";
import { useClientWords } from "./wording";

const DEVICES = {
  phone: { label: "Téléphone", width: 390, height: 844 },
  desktop: { label: "Ordinateur", width: 1280, height: 800 },
} as const;
type Device = keyof typeof DEVICES;

/**
 * « Comme mes clientes » (Higani points 122, 123): her page as her
 * clients will see it, on a phone or a computer, with her real services,
 * hours and photos, in a frame of the real width (its own layout, not a
 * narrowed one). She can walk her whole page and booking: the booking
 * stops before anything is booked. It follows her edits as she makes them.
 */
export function ClientView({
  config,
  catalog,
  hours,
  reviews,
  what,
  unsaved = false,
  openService,
  openBooking = false,
  onClose,
}: {
  config: SiteConfig;
  catalog: ShowcaseGroup[];
  hours: UsualHours[] | null;
  reviews: ReviewPage | null;
  /** What is shown: her draft or her page online. */
  what: string;
  /** A service not saved yet (point 43): opened on her services. */
  unsaved?: boolean;
  /** A saved service, its booking opened at once. */
  openService?: string;
  openBooking?: boolean;
  onClose: () => void;
}) {
  const { client } = useClientWords();
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [device, setDevice] = useState<Device>("phone");
  const [space, setSpace] = useState({ width: 0, height: 0 });

  const send = useCallback(() => {
    const message: FrameShow = {
      type: FRAME_SHOW,
      config,
      catalog,
      hours,
      reviews,
      unsaved,
      openService,
      openBooking,
    };
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [config, catalog, hours, reviews, unsaved, openService, openBooking]);

  // Ready, the frame asks; then each edit is sent as she makes it.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (fromOwnWindow(event, frame.current?.contentWindow, FRAME_READY))
        send();
    };
    window.addEventListener("message", onMessage);
    send();
    return () => window.removeEventListener("message", onMessage);
  }, [send]);

  // It grows out of « Simuler le parcours cliente », and gives the focus back
  // to it (ringed) when it closes: she finds where she was.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const opener = triggerOf(null);
    const box = opener?.getBoundingClientRect();
    if (box && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      root.current?.animate(
        [{ clipPath: insetOf(box) }, { clipPath: FULL_INSET }],
        {
          duration: 420,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        },
      );
    return () => markReturn(opener);
  }, []);

  // Over a form (on <body>): what is behind cannot be reached.
  useEffect(() => {
    const view = root.current;
    if (view?.parentElement !== document.body) return;
    const behind = [...document.body.children].filter(
      (node) => node !== view && !node.hasAttribute("inert"),
    );
    behind.forEach((node) => node.setAttribute("inert", ""));
    return () => behind.forEach((node) => node.removeAttribute("inert"));
  }, []);

  // The phone's Back (Android's button, the iPhone's swipe, the browser
  // arrow) closes it too, as her booking does: one same-page entry while
  // it is open. Closed here, Back goes over that entry and over those her
  // booking inside added after it (Higani 75), then the simulation closes.
  const [entry] = useState(() => `sim-${Math.random().toString(36).slice(2)}`);
  const leaving = useRef(false);
  const closed = useRef(false);
  // Her studio's entry before this one: Back returns there, whatever her
  // page inside added (or is already taking back, closing her booking).
  const before = useRef<string | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const finish = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    closeRef.current();
  }, []);
  const dismiss = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (window.history.state?.higaniSimulation !== entry) return finish();
    const inside = entriesInside(frame.current?.contentWindow);
    const navigation = topNavigation();
    if (navigation && before.current) {
      const back = navigation.traverseTo(before.current);
      back.committed.catch(() => finish());
      back.finished.catch(() => {});
    } else window.history.go(-1 - inside);
    // Closed once that Back lands (a removed frame may lose its entries,
    // and the count with them); never left open if it does not come.
    window.setTimeout(finish, 600);
  }, [entry, finish]);
  useEffect(() => {
    if (window.history.state?.higaniSimulation !== entry) {
      before.current = topNavigation()?.currentEntry?.key ?? null;
      window.history.pushState(
        { ...window.history.state, higaniSimulation: entry },
        "",
        window.location.href,
      );
    }
    const back = () => {
      if (window.history.state?.higaniSimulation === entry) return;
      leaving.current = true;
      finish();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [entry, finish]);

  // Escape closes it, here or from inside her page (which says so).
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // First here, and only here: over a form, its own keys wait.
      if (event.key === "Escape" || event.key === "Tab")
        event.stopImmediatePropagation();
      if (event.key === "Escape") dismiss();
    };
    const onMessage = (event: MessageEvent) => {
      if (fromOwnWindow(event, frame.current?.contentWindow, FRAME_ESCAPE))
        dismiss();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("message", onMessage);
    };
  }, [dismiss]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () =>
      setSpace({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const title = unsaved
    ? "Prévisualisation"
    : `Simulation du parcours ${client}`;
  const size = DEVICES[device];
  const scale =
    space.width && space.height
      ? Math.min(
          1,
          (space.width - 24) / size.width,
          (space.height - 24) / size.height,
        )
      : 1;

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[80] flex flex-col bg-[#1B1B1A] text-white"
      style={{ fontFamily: "var(--font-lab-sans)" }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
        {/* Its own line on a phone, beside the controls on a computer. */}
        <div className="min-w-0 basis-full md:basis-0 md:flex-1">
          <p className="text-[15px] font-semibold">{title}</p>
          <p className="text-[12.5px] leading-snug text-white/65">
            {unsaved
              ? `${what}. Rien n’est enregistré ni réservé.`
              : `${what}, avec tes vraies prestations. Tu peux tout essayer : rien n’est réservé.`}
          </p>
        </div>
        <div
          role="group"
          aria-label="Appareil"
          className="flex flex-1 rounded-full bg-white/10 p-1 md:flex-none"
        >
          {(Object.keys(DEVICES) as Device[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={device === id}
              onClick={() => setDevice(id)}
              className={`h-9 flex-1 cursor-pointer rounded-full px-3 text-[13px] font-semibold md:flex-none ${device === id ? "bg-white text-[#141414]" : "text-white/75"}`}
            >
              {DEVICES[id].label}
            </button>
          ))}
        </div>
        <button
          ref={close}
          type="button"
          onClick={dismiss}
          className="h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold ring-1 ring-white/30 hover:bg-white/10"
        >
          Fermer
        </button>
      </div>
      {/* Clipped, never scrolled: Safari would move them to a field focused
          inside the scaled frame, and lose its head. */}
      <div ref={box} className="relative min-h-0 flex-1 overflow-clip">
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-clip rounded-[18px] bg-white shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]"
          style={{ width: size.width * scale, height: size.height * scale }}
        >
          <iframe
            ref={frame}
            src={CLIENT_VIEW_PATH}
            // With its response's policy (next.config.ts): it cannot book.
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            title={`Ta page, sur ${device === "phone" ? "un téléphone" : "un ordinateur"}`}
            onLoad={send}
            className="origin-top-left border-0"
            style={{
              width: size.width,
              height: size.height,
              transform: `scale(${scale})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * How many history entries her page inside added after the simulation's
 * own (her booking open, a step), and from now on it ignores the Back
 * about to go over them (it would answer with a step back and a new entry).
 */
function entriesInside(inner: Window | null | undefined): number {
  if (!inner) return 0;
  try {
    inner.addEventListener(
      "popstate",
      (event) => event.stopImmediatePropagation(),
      true,
    );
    // The Navigation API counts them all; without it, her open booking's one.
    const { navigation } = inner as Window & {
      navigation?: { currentEntry?: { index: number } | null };
    };
    return (
      navigation?.currentEntry?.index ??
      (inner.history.state?.higaniBooking ? 1 : 0)
    );
  } catch {
    return 0;
  }
}

type TopNavigation = {
  currentEntry: { key: string } | null;
  traverseTo(key: string): {
    committed: Promise<unknown>;
    finished: Promise<unknown>;
  };
};
function topNavigation(): TopNavigation | undefined {
  return (window as Window & { navigation?: TopNavigation }).navigation;
}
