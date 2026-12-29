"use client";

import { CrystalProvider } from "../optics/crystal";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from "react";
import { usePathname, useRouter } from "next/navigation";

import {
  getMyPreferencesAction,
  importDeviceAppearanceAction,
  saveMyPreferencesAction,
} from "@/features/preferences/actions/preferences";
import {
  PreferenceDriver,
  type SyncStatus,
} from "@/features/preferences/client/preference-driver";
import { renderableAppearance } from "@/features/preferences/model";
import type { AreaPreferences } from "@/features/preferences/server/area-preferences";

import {
  APPEARANCE_COOKIE,
  appearanceCss,
  DELIVERED_STYLES,
  paletteFor,
  type Appearance,
} from "../appearance";
import type { StyleId } from "../palettes";
import { FinishProvider, useFinish } from "./finish-provider";
import type { Finish } from "../finish";
import { ownColorsCss, type RoomColors } from "../own-colors";
import { dayRoom, dayTones } from "@/features/dashboard/vivante/tones";
import { recordSheetTrigger } from "@/components/ui/sheet-motion";
import { LiquidFilters } from "../optics/liquid-filters";
import { AccountNotice } from "./account-notice";
import { useDashboardMedia } from "./dashboard-media-provider";

// Her appearance, applied to the professional area. The server renders it
// from her account (the layout reads it), so the first paint is hers on every
// device; the CSS is generated from validated values only. <html> carries it
// too while she is in the area, for what is rendered on <body> (sheets,
// dialogs), and lets go when she leaves it.
//
// Her account decides and PreferenceDriver keeps this page in step with it
// (docs/MEMBER_PREFERENCES_CONTRACT.md § 6). A style received from elsewhere
// waits for her: see the driver. AppearanceProvider, without an account, is
// for the previews: choices live in the page only.

type AppearanceContext = {
  appearance: Appearance;
  /** Applies at once; the fields she did not touch stay what they are. */
  change: (patch: Partial<Appearance>) => void;
  /** Where her choices stand; null where nothing is kept (previews). */
  sync: SyncStatus | null;
  /** A choice made on this page reached her account. */
  savedHere: boolean;
  retry: () => void;
};

const Context = createContext<AppearanceContext | null>(null);

/** Nothing can be typed there, and the server draws it in her account's style. */
const TODAY = "/app/today";

function AppearanceFrame({
  value,
  children,
}: {
  value: AppearanceContext;
  children: ReactNode;
}) {
  const { appearance } = value;
  const { finish } = useFinish();
  const wallpaper = useDashboardMedia()?.images.wallpaper;
  const scenery =
    finish.backdrop === "photo" && !wallpaper ? "plain" : finish.backdrop;
  const image =
    appearance.mode === "glass" && scenery === "photo" && wallpaper
      ? `url("${wallpaper}")`
      : undefined;
  const css = useMemo(
    () => appearanceCss(appearance, finish.lighting),
    [appearance, finish.lighting],
  );
  // Her living day colours the whole area: its rooms, its bar, its sheets.
  const room = useMemo(() => {
    const day =
      appearance.style === "studio" &&
      dayTones(finish.opening, appearance.accent);
    const worn = day ? dayRoom(day) : null;
    const { style, ambiance, accent } = appearance;
    const glass = appearance.mode === "glass";
    const of = (light: "light" | "dark"): RoomColors =>
      worn
        ? {
            paper: worn["--paper"]!,
            paperRaised: worn["--paper-raised"]!,
            ink: worn["--ink"]!,
          }
        : paletteFor(style, ambiance, glass ? "glass" : light, accent, light);
    return (
      (worn
        ? `[data-appearance]{${Object.entries(worn)
            .map(([name, value]) => `${name}:${value}`)
            .join(";")}}`
        : "") +
      ownColorsCss(finish, { light: of("light"), dark: of("dark") }, glass)
    );
  }, [appearance, finish]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-appearance", "");
    root.toggleAttribute("data-glass", appearance.mode === "glass");
    root.setAttribute("data-tabs", finish.tabs);
    root.setAttribute("data-scenery", scenery);
    if (image) root.style.setProperty("--liquid-wallpaper", image);
    root.setAttribute("data-motion", appearance.motion);
    root.setAttribute("data-style", appearance.style);
    return () => {
      root.removeAttribute("data-appearance");
      root.removeAttribute("data-glass");
      root.removeAttribute("data-tabs");
      root.removeAttribute("data-scenery");
      root.style.removeProperty("--liquid-wallpaper");
      root.removeAttribute("data-motion");
      root.removeAttribute("data-style");
    };
  }, [
    appearance.mode,
    appearance.motion,
    appearance.style,
    finish.tabs,
    scenery,
    image,
  ]);

  return (
    <Context.Provider value={value}>
      <style>{css + room}</style>
      <div
        data-appearance=""
        onClickCapture={(event) => recordSheetTrigger(event.target)}
        onKeyDownCapture={() => recordSheetTrigger(null)}
        data-tabs={finish.tabs}
        data-scenery={scenery}
        data-theme={
          appearance.mode === "glass"
            ? [
                appearance.style,
                appearance.ambiance,
                appearance.accent,
                finish.lighting,
                scenery,
              ].join("-")
            : undefined
        }
        style={
          {
            "--liquid-wallpaper": image,
            "--liquid-card-fill": `${Math.max(
              finish.material === "tinted" ? 52 : 0,
              100 - (finish.transparency ?? 78),
            )}%`,
          } as CSSProperties
        }
        data-glass={appearance.mode === "glass" ? "" : undefined}
        data-motion={appearance.motion}
        data-style={appearance.style}
        className="contents"
      >
        {appearance.mode === "glass" && <LiquidFilters bend={finish.bend} />}
        <CrystalProvider
          finish={
            appearance.mode === "glass" && appearance.motion !== "none"
              ? finish
              : null
          }
        >
          {children}
        </CrystalProvider>
      </div>
    </Context.Provider>
  );
}

/** The previews: a fictional business, nothing kept. */
export function AppearanceProvider({
  initial,
  initialFinish,
  children,
}: {
  initial: Appearance;
  initialFinish?: Finish;
  children: ReactNode;
}) {
  const [appearance, setAppearance] = useState(initial);
  const change = useCallback(
    (patch: Partial<Appearance>) =>
      setAppearance((current) => ({ ...current, ...patch })),
    [],
  );
  const value = useMemo(
    () => ({
      appearance,
      change,
      sync: null,
      savedHere: false,
      retry: () => undefined,
    }),
    [appearance, change],
  );
  return (
    <FinishProvider initial={initialFinish}>
      <AppearanceFrame value={value}>{children}</AppearanceFrame>
    </FinishProvider>
  );
}

/** Forgets the old device's look: asked once, the answer is hers. */
function forgetDeviceAppearance() {
  document.cookie = `${APPEARANCE_COOKIE}=; Path=/app; Max-Age=0; SameSite=Lax`;
}

/** The professional area, for her account. */
export function AccountAppearanceProvider({
  area,
  children,
}: {
  area: AreaPreferences;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [driver] = useState(
    () =>
      new PreferenceDriver(
        area,
        {
          read: () => getMyPreferencesAction(),
          save: (input) => saveMyPreferencesAction(input),
          importDevice: (input) => importDeviceAppearanceAction(input),
        },
        {
          refresh: () => router.refresh(),
          isHidden: () => document.visibilityState === "hidden",
        },
      ),
  );
  const view = useSyncExternalStore(
    driver.subscribe,
    driver.getView,
    driver.getView,
  );
  const [offerSettled, setOfferSettled] = useState(false);

  // Before paint: an account change never shows the other account's look.
  useLayoutEffect(() => driver.receiveArea(area), [driver, area]);

  useEffect(() => {
    driver.start();
    const onReturn = () => {
      if (document.visibilityState !== "hidden") driver.returned();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      driver.stop();
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [driver]);

  const waiting = view.status !== "idle" && view.status !== "unavailable";
  useEffect(() => {
    if (!waiting) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [waiting]);

  const appearance = useMemo<Appearance>(
    () => renderableAppearance(view.appearance, DELIVERED_STYLES),
    [view.appearance],
  );

  const received = view.receivedStyle
    ? renderableAppearance(
        { ...view.appearance, style: view.receivedStyle },
        DELIVERED_STYLES,
      ).style
    : appearance.style;
  const receivedWaits = received !== appearance.style;

  // Before paint: the next page is already in her account's style.
  useLayoutEffect(() => driver.applyReceivedStyle(), [driver, pathname]);
  useLayoutEffect(() => {
    if (!receivedWaits || pathname !== TODAY) return;
    driver.applyReceivedStyle();
    // Each style has its own day, drawn by the server.
    router.refresh();
  }, [driver, pathname, receivedWaits, router]);

  const value = useMemo<AppearanceContext>(
    () => ({
      appearance,
      change: (patch) => driver.change(patch),
      sync: view.status,
      savedHere: view.savedHere,
      retry: () => driver.retry(),
    }),
    [appearance, driver, view.status, view.savedHere],
  );

  const offer =
    !offerSettled && !view.accountHasPreferences
      ? area.deviceAppearanceOffer
      : null;

  return (
    <AppearanceFrame value={value}>
      {children}
      <AccountNotice
        status={view.status}
        offer={offer}
        received={receivedWaits ? (received as StyleId) : null}
        onApply={() => driver.applyReceivedStyle()}
        importing={view.importing}
        onKeep={async () => {
          if (offer && (await driver.importDevice(offer))) {
            forgetDeviceAppearance();
            setOfferSettled(true);
          }
        }}
        onDecline={() => {
          forgetDeviceAppearance();
          setOfferSettled(true);
        }}
        onRetry={() => driver.retry()}
      />
    </AppearanceFrame>
  );
}

/**
 * The style of her area, for the frames that change with it; "classique"
 * outside the area (a component rendered without the provider).
 */
export function useDashboardStyle() {
  return useContext(Context)?.appearance.style ?? "classique";
}

/** The colour she chose, if she did. */
export function useAccent() {
  return useContext(Context)?.appearance.accent ?? null;
}

export function useAppearance() {
  const context = useContext(Context);
  if (!context) {
    throw new Error("useAppearance must be used inside AppearanceProvider");
  }
  return context;
}
