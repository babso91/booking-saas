"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";

import type { NextSlotDto } from "@/features/availability/data/slots";
import { livingOptions, livingWorld } from "@/features/sites/living";
import { bookingLabel, isInfoKey } from "@/features/sites/presentation";
import type { PublicCatalog } from "@/features/catalog/model";
import type { PublicTravelConfigDto } from "@/features/travel-zones/schemas/travel";
import { SERVICE_LINK_PARAM } from "@/features/catalog/service-link";
import type { PublicBusiness } from "@/features/public-booking/client/api";
import { readHeldPayment } from "@/features/public-booking/client/held-payment";
import { readBookingDraft } from "@/features/public-booking/client/booking-draft";
import { wallDate } from "@/features/public-booking/client/business-time";

import type { ShowcaseGroup } from "./catalog/model";
import type { Section, SiteConfig } from "./engine/config";
import {
  Detail,
  Display,
  EngineProvider,
  revealVariables,
  useEngine,
  type EngineEdit,
  type PhotoWidth,
} from "./engine/engine";
import revealStyles from "./engine/reveal.module.css";
import {
  blendsIn,
  ctaColors,
  inkOn,
  motions,
  siteVariables,
} from "./engine/tokens";
import { earliestOf, fromLabel, nextSlotsOf } from "./next-slot";
import { markReturn, triggerOf } from "./engine/origin";
import pressStyles from "./engine/press.module.css";
import type { LivingEngine } from "./living/engine";
import livingStyles from "./living/living.module.css";
import { LivingMatter } from "./living/matter";
import { LivingEnd, LivingScene } from "./living/scenes";
import { practicalItems, type UsualHours } from "./practical";
import { InfoSection } from "./scenes/info-section";
import { Intro } from "./scenes/intro";
import { PracticalInfo } from "./scenes/practical-info";
import { ReachLinks } from "./scenes/reach-links";
import { SectionEdit } from "./scenes/section-edit";
import { SiteIndex, SiteIndexButton } from "./site-index";
import {
  infoAnchor,
  shownInfoSections,
  sitePages,
  shownSections,
} from "./sections";
import { Opening } from "./scenes/opening";
import { Portrait } from "./scenes/portrait";
import { Services } from "./scenes/services";
import { Work } from "./scenes/work";
import { SiteBooking } from "./site-booking";

// Her public mini-site: the engine composing her scenes, in her order, from
// a configuration already seen through her plan's rights and made readable
// (the server page does both: renderedFor, then ensureReadable). Her
// catalogue is the server's public projection; booking is the real one.
// The same view, with `edit`, will be her studio's preview.

export function MiniSite({
  config,
  catalog,
  photoBase,
  photoSource,
  booking: bookable,
  previewSlug,
  openBooking = false,
  onBook,
  onBookingClose,
  fontClasses,
  edit,
  hours = null,
  reviews,
  nextSlots = null,
  openService,
}: {
  reviews?: ReactNode;
  config: SiteConfig;
  catalog: ShowcaseGroup[];
  /**
   * Where her photos are served: `${photoBase}/<asset>/<width>` (the public
   * proxy for her clients; the members' preview in her studio).
   */
  photoBase: string;
  /** Her studio's own resolver (demo photos of its preview included). */
  photoSource?: (id: string, width: PhotoWidth) => string;
  /** In her studio: the preview is the editor (a photo opens it). */
  edit?: EngineEdit;
  /**
   * For the real booking (its flow reads these); null in a design preview,
   * where no booking is ever taken.
   */
  booking: {
    business: PublicBusiness;
    catalog: PublicCatalog;
    travelConfig?: PublicTravelConfigDto | null;
    /** Stripe's public key, for the services that ask her card. */
    cardKey?: string | null;
    paused?: boolean;
  } | null;
  previewSlug?: string;
  /** Its booking opened at once, on no service. */
  openBooking?: boolean;
  /** Her studio: her booking is simulated elsewhere (point 43), never here. */
  onBook?: (serviceId?: string) => void;
  /** Its booking was closed. */
  onBookingClose?: () => void;
  /** The faces of the universes (fonts.ts), declared on the site's root. */
  fontClasses: string;
  /** Her usual weekly hours (get_public_business_hours), for her infos. */
  hours?: UsualHours[] | null;
  /** Her next slot by service (get_public_next_slots), read with the page. */
  nextSlots?: NextSlotDto[] | null;
  /** The service a direct link names (point 29): its booking opens. */
  openService?: string;
}) {
  const next = nextSlotsOf(nextSlots);
  // A direct link opens on that service's next slot, as a tap on it would.
  const [booking, setBooking] = useState<{
    serviceId?: string;
    date?: string;
    from?: HTMLElement | null;
  } | null>(() => {
    const slot = openService ? next[openService] : undefined;
    return openService
      ? {
          serviceId: openService,
          date: slot ? wallDate(slot.localStartsAt) : undefined,
        }
      : openBooking
        ? {}
        : null;
  });
  // Its sheet is a portal: drawn once the page runs, never on the server.
  const running = useSyncExternalStore(
    unsubscribed,
    () => true,
    () => false,
  );
  // Her card was sent and the page reloaded: her booking opens on its
  // answer, once (closed, it stays closed).
  const paidFor = bookable?.business.slug;
  const awaited = useSyncExternalStore(
    unsubscribed,
    () => Boolean(paidFor && (readHeldPayment(paidFor)?.sent ?? "no") !== "no"),
    () => false,
  );
  const [answered, setAnswered] = useState(false);
  if (awaited && !answered) {
    setAnswered(true);
    if (!booking) setBooking({});
  }
  // The button a booking or the index was opened from: it grows out of it
  // and is found again on return.
  const pressed = useRef<HTMLElement | null>(null);
  const [indexFrom, setIndexFrom] = useState<HTMLElement | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const siteRoot = useRef<HTMLDivElement>(null);
  const armed = useRevealArming(siteRoot);
  const [index, setIndex] = useState(false);
  // Her choice of scenes (the opening and her services always show), the
  // empty ones left out of her public site (sections.ts).
  const sections = shownSections(config, { editing: Boolean(edit) });
  // Her informative sections (point 16), after her scenes unless placed.
  const infos = shownInfoSections(config, { editing: Boolean(edit) });
  // Publish the practical section only when it has something to show and
  // she did not hide it (Higani point 197).
  const practical = config.hidden?.includes("practical")
    ? []
    : practicalItems({
        practical: config.practical,
        hours,
        cancellationPolicy: bookable?.business.cancellationPolicy ?? null,
      });
  const pages = sitePages(
    config,
    sections,
    practical.length > 0,
    Boolean(reviews),
    infos,
  );
  // Her booking left in progress in this tab (point 65): the floating
  // button offers it back (point 19).
  const waiting = useWaitingDraft(bookable?.business.slug, booking !== null);
  const destinations = pages.flatMap((page) => (page.link ? [page.link] : []));
  const going = useRef<string | null>(null);
  // Her living universe: her booking, as a page, opens on its matter.
  const { living } = config;
  const [matter, setMatter] = useState<LivingEngine | null>(null);
  const onMatter =
    Boolean(living) && booking !== null && config.booking === "page";
  // Her sign comes after her words, or right after her name without them.
  const signAfter = sections.some((section) => section.kind === "intro")
    ? "intro"
    : "opening";
  // What each section stands on in her living universe, in her own order.
  const servicesAt = pages.findIndex((page) => page.kind === "services");
  const grounds = pages.map(({ kind }, position) =>
    living
      ? (livingWorld(living.world).ground?.(
          kind,
          servicesAt >= 0 && position >= servicesAt,
        ) ?? "field")
      : undefined,
  );

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={siteRoot}
        lang="fr"
        data-site-fonts=""
        data-reveal-kind={motions[config.tokens.motion].entrance}
        onPointerDownCapture={(event) => {
          pressed.current = (event.target as Element).closest<HTMLElement>(
            "button, a",
          );
        }}
        data-world={living?.world}
        {...(living
          ? Object.fromEntries(
              Object.entries(livingOptions(living)).map(([key, choice]) => [
                `data-option-${key}`,
                choice,
              ]),
            )
          : {})}
        data-armed={armed || undefined}
        data-booking-page={onMatter || undefined}
        className={`min-h-dvh bg-[var(--u-bg)] text-[var(--u-ink)] ${fontClasses} ${pressStyles.site} ${armed ? revealStyles.armed : ""} ${living ? livingStyles.site : ""}`}
        style={{
          ...siteVariables(config),
          ...revealVariables(motions[config.tokens.motion]),
          fontFamily: "var(--t-body)",
        }}
      >
        <EngineProvider
          value={{
            config,
            catalog,
            photos:
              photoSource ??
              ((asset, width) => `${photoBase}/${asset}/${width}`),
            edit,
            book: (service) => {
              if (onBook) return onBook(service?.id);
              // A service with a next slot opens on that day.
              const slot = service ? next[service.id] : undefined;
              const from = triggerOf(pressed.current);
              returnTo.current = from;
              setBooking(
                service
                  ? {
                      serviceId: service.id,
                      date: slot ? wallDate(slot.localStartsAt) : undefined,
                      from,
                    }
                  : { from },
              );
            },
            next,
            today: bookable?.business.today,
          }}
        >
          {living ? (
            <LivingMatter
              living={living}
              page={siteRoot}
              matter={matter}
              onMatter={setMatter}
              covered={onMatter}
            />
          ) : null}
          <Header
            index={
              destinations.length > 1
                ? () => {
                    const from = triggerOf(pressed.current);
                    returnTo.current = from;
                    setIndexFrom(from);
                    setIndex(true);
                  }
                : undefined
            }
          />
          <main>
            {pages.map(({ kind, link }, position) => {
              const chapter = pages
                .slice(0, position + 1)
                .filter((page) => page.kind !== "opening").length;
              const section = sections.find((item) => item.kind === kind);
              const info = isInfoKey(kind)
                ? infos.find((item) => `info:${item.id}` === kind)
                : undefined;
              const content = info ? (
                <InfoSection info={info} index={chapter} />
              ) : kind === "practical" ? (
                <PracticalInfo items={practical} index={chapter} />
              ) : kind === "reviews" ? (
                reviews
              ) : section && living ? (
                <LivingScene section={section} sign={kind === signAfter} />
              ) : section ? (
                renderScene(section, chapter)
              ) : null;
              return (
                <div
                  key={kind}
                  data-site-section={info ? "info" : kind}
                  data-rest={living && !section ? "" : undefined}
                  data-ground={grounds[position]}
                  data-cut={
                    position && grounds[position] !== grounds[position - 1]
                      ? ""
                      : undefined
                  }
                  id={link?.id ?? (info ? infoAnchor(info.id) : undefined)}
                  tabIndex={link ? -1 : undefined}
                  className={`scroll-mt-16 outline-none ${edit?.section ? "relative" : ""}`}
                >
                  {content}
                  <SectionEdit kind={kind} />
                </div>
              );
            })}
          </main>
          {living ? <LivingEnd /> : <Footer />}
          <QuickBook waiting={waiting} />
          <AnimatePresence
            onExitComplete={() => {
              const target = going.current
                ? document.getElementById(going.current)
                : null;
              going.current = null;
              if (!target) return markReturn(returnTo.current);
              const still = window.matchMedia(
                "(prefers-reduced-motion: reduce)",
              ).matches;
              target.scrollIntoView({
                behavior: still ? "auto" : "smooth",
                block: "start",
              });
              target.focus({ preventScroll: true });
            }}
          >
            {index ? (
              <SiteIndex
                key="index"
                from={indexFrom}
                destinations={destinations}
                onGo={(id) => {
                  going.current = id;
                  setIndex(false);
                }}
                onBook={() => {
                  setIndex(false);
                  setBooking({ from: returnTo.current });
                }}
                onClose={() => setIndex(false)}
              />
            ) : null}
          </AnimatePresence>
          <AnimatePresence onExitComplete={() => markReturn(returnTo.current)}>
            {booking && running ? (
              <SiteBooking
                key="booking"
                from={booking.from ?? null}
                booking={bookable}
                previewSlug={previewSlug}
                initialServiceId={booking.serviceId}
                initialDate={booking.date}
                matter={matter}
                onClose={() => {
                  setBooking(null);
                  forgetServiceLink();
                  onBookingClose?.();
                }}
              />
            ) : null}
          </AnimatePresence>
        </EngineProvider>
      </div>
    </MotionConfig>
  );
}

/** One of her scenes, in its variant, numbered as a chapter. */
function renderScene(section: Section, chapter: number) {
  switch (section.kind) {
    case "opening":
      return <Opening variant={section.variant} />;
    case "intro":
      return <Intro variant={section.variant} index={chapter} />;
    case "work":
      return <Gallery variant={section.variant} chapter={chapter} />;
    case "portrait":
      return <Portrait variant={section.variant} index={chapter} />;
    case "services":
      return <Services variant={section.variant} index={chapter} />;
  }
}

function Gallery({
  variant,
  chapter,
}: {
  variant: Extract<Section, { kind: "work" }>["variant"];
  chapter: number;
}) {
  const engine = useEngine();
  const chosen = engine.config.presentation?.galleryMotion;
  const work = <Work variant={variant} index={chapter} />;
  if (!chosen) return work;
  const config = {
    ...engine.config,
    tokens: { ...engine.config.tokens, motion: chosen },
  };
  return (
    <EngineProvider value={{ ...engine, config }}>
      <div style={revealVariables(motions[chosen])}>{work}</div>
    </EngineProvider>
  );
}

/**
 * Her name over everything, in white with mix-blend-mode: difference (the
 * site's signature: it inverts whatever passes under it). A name is a
 * logotype (WCAG 1.4.3 exempts it). The "Réserver" action is not: a
 * blended colour cannot be guaranteed on mid tones, so it is a separate,
 * opaque chip in the site's night colours, its ink computed to read.
 */
function Header({ index }: { index?: () => void }) {
  const { config, catalog, book, photos } = useEngine();
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const logo =
    config.content.logo && failedLogo !== config.content.logo
      ? config.content.logo
      : null;
  const { palette } = config.tokens;
  // Written large by the matter on the opening: said here once past it.
  const past = usePastOpening(Boolean(config.living));
  const chip = {
    // A living universe may change them with the hour.
    background: config.living ? "var(--u-bg)" : palette.bg,
    color: config.living ? "var(--u-ink)" : inkOn(palette.bg, palette.ink),
    borderRadius: "min(var(--s-control), 999px)",
  };
  // The name's room: clear of the chips on its right.
  const room =
    config.presentation?.bookingLabel && catalog.length
      ? index
        ? "pr-[calc(min(36vw,14rem)+5rem)]"
        : "pr-[calc(min(36vw,14rem)+2rem)]"
      : catalog.length
        ? index
          ? "pr-44"
          : "pr-32"
        : index
          ? "pr-20"
          : "pr-5";
  return (
    <header>
      <div
        data-blend-logotype=""
        className={`pointer-events-none fixed inset-x-0 top-0 z-40 ${config.living ? "" : "text-white"} ${logo || config.living ? "" : "mix-blend-difference"}`}
      >
        {/* One line, clear of the "Réserver" chip: a long name ends in an
            ellipsis here (it is set whole on the opening, just below). */}
        <div
          className={`mx-auto flex max-w-[1100px] items-center pt-[max(env(safe-area-inset-top),14px)] pb-3 pl-5 ${room}`}
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photos(logo, 480)}
              alt={config.brand.name}
              onError={() => setFailedLogo(logo)}
              className="block h-10 w-auto max-w-[min(31vw,10rem)] object-contain object-left"
            />
          ) : config.living ? (
            <span
              className={`-ml-1 flex min-h-11 min-w-0 items-center px-3 transition-opacity duration-300 ${past ? "" : "opacity-0"}`}
              style={chip}
            >
              <Display className="truncate text-[17px] leading-tight">
                {config.brand.name}
              </Display>
            </span>
          ) : (
            <Display className="min-w-0 truncate py-2 text-[18px] leading-none">
              {config.brand.name}
            </Display>
          )}
        </div>
      </div>
      {catalog.length || index ? (
        <div
          data-header-action=""
          className="pointer-events-none fixed inset-x-0 top-0 z-40"
        >
          <div className="mx-auto flex max-w-[1100px] justify-end gap-2 px-5 pt-[max(env(safe-area-inset-top),14px)] pb-3">
            {index ? <SiteIndexButton onOpen={index} style={chip} /> : null}
            {catalog.length ? (
              <button
                type="button"
                onClick={() => book(null)}
                className="pointer-events-auto -mr-1 min-h-11 max-w-[min(36vw,14rem)] cursor-pointer truncate px-3 leading-none"
                style={chip}
              >
                <Detail>{bookingLabel(config.presentation)}</Detail>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}

/** Whether her opening, her name written large, has left the screen. */
function usePastOpening(on: boolean) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const opening = document.querySelector("[data-zone=opening]");
    if (!on || !opening) return;
    const observer = new IntersectionObserver(
      ([entry]) => setPast(!entry!.isIntersecting),
      { rootMargin: "-35% 0px 0px" },
    );
    observer.observe(opening);
    return () => observer.disconnect();
  }, [on]);
  return past;
}

function Footer() {
  const { config } = useEngine();
  return (
    <footer className="bg-[var(--u-bg)] px-5 pt-20 pb-36 text-[var(--u-ink)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-3 border-t border-[var(--u-line)] pt-6">
        <Display className="text-[40px] leading-none hyphens-auto [overflow-wrap:anywhere]">
          {config.brand.name}
        </Display>
        <span className="text-[var(--u-muted)]">
          <Detail>
            {[config.brand.location, "Réservation en ligne, sans compte"]
              .filter(Boolean)
              .join(" · ")}
          </Detail>
        </span>
        <ReachLinks className="mt-2" />
      </div>
    </footer>
  );
}

/**
 * Always one tap from booking, as a bar or a pill (mobile first), and at
 * the right moment (Higani point 19): it steps aside where every service
 * is already a way into booking, never hides the control a keyboard
 * reaches (the page keeps room for it), never breaks its words, and
 * offers back a booking she left in progress in this tab.
 */
function QuickBook({ waiting }: { waiting: string | null }) {
  const {
    config,
    catalog,
    book,
    next,
    today,
    edit,
    motion: language,
  } = useEngine();
  const count = catalog.reduce((sum, group) => sum + group.services.length, 0);
  // Her next availability, whatever the service (Higani point 2).
  const first = next ? earliestOf(next) : null;
  const soon = first && today ? fromLabel(first.localStartsAt, today) : null;
  // Her booking in progress, for a service still offered (point 65).
  const resumed = waiting
    ? catalog
        .flatMap((group) => group.services)
        .find((service) => service.id === waiting)
    : undefined;
  const label = resumed
    ? "Reprendre ma réservation"
    : bookingLabel(config.presentation);
  const aside = resumed
    ? resumed.name
    : soon
      ? soon
      : count > 1
        ? `${count} soins`
        : "1 soin";
  // Her colour, or the universe's: the accent bar, the white pill.
  const cta = ctaColors(
    config.tokens,
    config.quickBook === "bar" || config.living
      ? config.tokens.palette.accent
      : "#FFFFFF",
  );
  const outline = blendsIn(cta.fill, config.tokens.palette.bg)
    ? "inset 0 0 0 1.5px currentColor"
    : undefined;
  const [scrolledAway, setScrolledAway] = useState(false);
  // Nothing to book yet: no button that leads nowhere.
  const hidden = scrolledAway || count === 0;

  // Where every service is already a way into booking, the floating
  // button steps aside instead of covering a price or a description.
  useEffect(() => {
    const scenes = document.querySelectorAll("[data-booking-scene]");
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        setScrolledAway(visible.size > 0);
      },
      { rootMargin: "-20% 0px -20% 0px" },
    );
    scenes.forEach((scene) => observer.observe(scene));
    return () => observer.disconnect();
  }, [config.sections, config.living?.world]);

  // While it floats, what the keyboard reaches is scrolled clear of it
  // (WCAG 2.4.11): a link at the bottom of the screen was under it.
  useEffect(() => {
    if (hidden || edit) return;
    const root = document.documentElement;
    const before = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = "calc(7rem + env(safe-area-inset-bottom))";
    return () => {
      root.style.scrollPaddingBottom = before;
    };
  }, [hidden, edit]);
  // « Replier » on a long content she unfolded stays above it (point 21).
  useEffect(() => {
    if (hidden) return;
    const root = document.documentElement;
    root.style.setProperty(
      "--quick-book",
      "calc(5rem + env(safe-area-inset-bottom))",
    );
    return () => {
      root.style.removeProperty("--quick-book");
    };
  }, [hidden]);

  return (
    <motion.div
      initial={{ y: 120 }}
      animate={{ y: hidden ? 120 : 0 }}
      aria-hidden={hidden || undefined}
      inert={hidden}
      transition={{
        duration: 0.45,
        delay: hidden ? 0 : 0.2,
        ease: language.ease,
      }}
      data-quick-book=""
      className={
        config.quickBook === "bar"
          ? "fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(env(safe-area-inset-bottom),14px)]"
          : "pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-[max(env(safe-area-inset-bottom),18px)]"
      }
    >
      {config.quickBook === "bar" ? (
        <button
          type="button"
          onClick={() => book(null)}
          className="mx-auto flex min-h-14 w-full max-w-[520px] cursor-pointer items-center justify-between gap-3 px-5 py-2 text-left"
          style={{
            borderRadius: "min(var(--s-control), 18px)",
            background: cta.fill,
            color: cta.text,
            boxShadow: outline,
          }}
        >
          {/* Its words whole: what follows wraps, never « RÉSER / VER ». */}
          <Detail className="[overflow-wrap:break-word]">{label}</Detail>
          <Detail className="min-w-0 text-right [overflow-wrap:break-word]">
            {aside}
            <span aria-hidden="true">&nbsp;→</span>
          </Detail>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => book(null)}
          className="pointer-events-auto flex min-h-14 max-w-[calc(100%-2rem)] cursor-pointer items-center gap-3 rounded-full px-7 py-2 text-[16px] font-semibold [overflow-wrap:break-word] shadow-[0_18px_40px_-14px_rgba(0,0,0,.55)]"
          style={{ background: cta.fill, color: cta.text, boxShadow: outline }}
        >
          <span className="flex min-w-0 flex-col items-start leading-tight">
            {label}
            {resumed || soon ? (
              <span className="text-[12px] font-normal opacity-80">
                {resumed ? resumed.name : soon}
              </span>
            ) : null}
          </span>
          <span aria-hidden="true">→</span>
        </button>
      )}
    </motion.div>
  );
}

const unsubscribed = () => () => {};

/**
 * Closed, a booking opened by a direct link (point 29) leaves her page's
 * address plain: a reload, or the address copied, is her site again.
 */
function forgetServiceLink() {
  const plain = () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(SERVICE_LINK_PARAM)) return;
    url.searchParams.delete(SERVICE_LINK_PARAM);
    window.history.replaceState(window.history.state, "", url);
  };
  // Still on the booking's own history entry: its way back comes first.
  if (window.history.state?.higaniBooking)
    window.addEventListener("popstate", plain, { once: true });
  else plain();
}

/**
 * The service of her booking left in progress in this tab (Higani point
 * 65), read again each time the page renders without the booking open;
 * nothing on the server, nor before the page runs.
 */
function useWaitingDraft(slug: string | undefined, open: boolean) {
  return useSyncExternalStore(
    unsubscribed,
    () => (slug && !open ? (readBookingDraft(slug)?.serviceId ?? null) : null),
    () => null,
  );
}

/**
 * Arms the site's reveals (engine/reveal.module.css) once the page runs:
 * after hydration, with IntersectionObserver, motion not reduced. Until
 * then (no JavaScript, slow or failed hydration) everything is visible.
 */
const REDUCED = "(prefers-reduced-motion: reduce)";
function useRevealArming(root: RefObject<HTMLDivElement | null>) {
  const on = useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(REDUCED);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () =>
      typeof IntersectionObserver === "function" &&
      !window.matchMedia(REDUCED).matches,
    () => false,
  );
  // Before paint: on-screen elements must never be hidden, even a frame.
  useLayoutEffect(() => {
    const site = root.current;
    if (!on || !site) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-revealed", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    const follow = (element: Element) => {
      if (element.hasAttribute("data-revealed")) return;
      const box = element.getBoundingClientRect();
      if (box.top < window.innerHeight && box.bottom > 0) {
        element.setAttribute("data-revealed", "now");
      } else {
        observer.observe(element);
      }
    };
    site.querySelectorAll("[data-reveal]").forEach(follow);
    const added = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches("[data-reveal]")) follow(node);
          node.querySelectorAll("[data-reveal]").forEach(follow);
        });
      }
    });
    added.observe(site, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      added.disconnect();
    };
  }, [on, root]);
  return on;
}
