// The experience engine's model. A professional's site is a SiteConfig:
// her content, the tokens of her universe (palette, type, photo grade,
// motion, shape) and an ordered list of scenes, each naming a variant.
//
// Variants are hand-designed compositions (scenes/*), not generic blocks:
// the engine composes them and feeds them tokens and content, so a new
// universe is configuration while each scene keeps its own art.

import type { ContactKind, SiteLink } from "@/features/sites/links";
import type { Living } from "@/features/sites/living";
import type { SitePresentation } from "@/features/sites/presentation";
import type { BookingFormat } from "@/features/public-booking/formats";

export type Work = { id: string; photo: string; title: string; note: string };

/**
 * Where the subject of a photo is (percent from the left and the top).
 * It belongs to the photo, not to a scene: every composition (portrait,
 * arch, band, tilted card) crops around it.
 */
export type Focal = { x: number; y: number };

/** One of her services' photo (Higani point 38), by service id. */
export type ServiceSlot = `service:${string}`;

/**
 * A photo spot of the site: the cover, her portrait, a work by position,
 * or one of her services.
 */
export type PhotoSlot = "cover" | "portrait" | "logo" | number | ServiceSlot;

export const serviceSlot = (id: string): ServiceSlot => `service:${id}`;
export const isServiceSlot = (slot: PhotoSlot): slot is ServiceSlot =>
  typeof slot === "string" && slot.startsWith("service:");
export const serviceOfSlot = (slot: ServiceSlot) =>
  slot.slice("service:".length);

/** Who she is: the person behind the work. */
export type Portrait = {
  /** null: no photo (none chosen yet, or withdrawn): drawn without one. */
  photo: string | null;
  name: string;
  role: string;
  text: string;
};

/**
 * Her practical information (Higani point 5), all optional: an empty text
 * is not shown. Her usual hours are read from her schedule, not typed
 * here; `showHours` only says whether they appear.
 */
export type Practical = {
  /** Where she receives (or empty when she travels). */
  address: string;
  /** Where she travels to. */
  area: string;
  /** Door code, floor, transport, parking. */
  access: string;
  /** What to do or bring before coming. */
  instructions: string;
  payment: string;
  accessibility: string;
  /** Published only because she wrote it here. */
  phone: string;
  email: string;
  showHours: boolean;
  /** Higani point 4: her WhatsApp number, international (+33…). */
  whatsapp?: string;
  /** Her conditions (Higani point 6): if she is late, misses it, comes with someone. */
  lateness?: string;
  noShow?: string;
  companions?: string;
};

export type Palette = {
  /** Night surface (opening, work) and its ink. */
  bg: string;
  ink: string;
  /** Day surface (services, booking) and its ink. */
  paper: string;
  inkOnPaper: string;
  muted: string;
  line: string;
  accent: string;
  /** Text on the accent. */
  onAccent: string;
};

export type TypePairId = "didone" | "soft-serif" | "condensed" | "neutral";
export type GradeId = "silver" | "warm" | "natural" | "chrome";
export type MotionId = "cut" | "settle" | "snap";
export type ShapeId = "sharp" | "soft" | "round";

export type SceneKind = "opening" | "intro" | "work" | "portrait" | "services";

export type OpeningVariant = "didone-cut" | "bloom" | "kinetic";
export type IntroVariant = "statement" | "lines";
export type WorkVariant = "lookbook" | "arches" | "filmstrip";
export type PortraitVariant = "editorial" | "arch";
export type ServicesVariant = "index" | "shelf" | "tiles";

export type Section =
  | { kind: "opening"; variant: OpeningVariant }
  | { kind: "intro"; variant: IntroVariant }
  | { kind: "work"; variant: WorkVariant }
  | { kind: "portrait"; variant: PortraitVariant }
  | { kind: "services"; variant: ServicesVariant };

/**
 * A site's design and its showcase content. Her services are NOT here:
 * they are business data (catalog/model.ts), given to the engine to show.
 */
export type SiteConfig = {
  /** The universe this site was started from (its designed defaults). */
  universe: string;
  brand: { name: string; kind: string; location: string; intro: string };
  content: {
    /** null: no photo (none chosen yet, or withdrawn): drawn without one. */
    cover: string | null;
    logo?: string | null;
    works: Work[];
    portrait: Portrait;
    /** Her services' photos (Higani point 38): asset id by service id. */
    servicePhotos?: Record<string, string>;
    /** Focal point of each photo, by photo id (centre when absent). */
    focals: Record<string, Focal>;
  };
  tokens: {
    palette: Palette;
    type: TypePairId;
    grade: GradeId;
    motion: MotionId;
    shape: ShapeId;
    /**
     * The booking buttons' colour (the "Réserver" pill or bar and the
     * booking's main button); the universe's own when absent. Their text
     * colour is always computed to stay readable.
     */
    cta?: string;
  };
  sections: Section[];
  presentation?: SitePresentation;
  /**
   * Sections she chose not to show (her content, so every plan keeps it):
   * no portrait yet, no manifesto, no practical infos. The
   * opening and her services always show: one is her name, the other the
   * way to book, with her prices (shown by law, Higani point 197).
   */
  hidden?: (SceneKind | "practical")[];
  /** How booking enters: a full page or a sheet from the bottom. */
  booking: "page" | "sheet";
  bookingFormat?: BookingFormat;
  /** The always-present quick booking (mobile first): a bar or a pill. */
  quickBook: "bar" | "pill";
  /** Her "Infos pratiques"; absent on versions published before it. */
  practical?: Practical;
  /** Her links elsewhere (Higani point 3), as she typed them. */
  links?: SiteLink[];
  /**
   * « Me contacter »: the channels she chose, in her order, the first her
   * main one. Absent: no button, her channels listed as before.
   */
  contact?: ContactKind[];
  /**
   * Her informative sections (Higani point 16), added to her scenes: a
   * title and her text each. Absent on versions published before them.
   */
  infoSections?: InfoSection[];
  /** She asked search engines not to list her page (Higani point 26). */
  unlisted?: boolean;
  /** Her categories folded on her page, each opened from its heading (Higani point 24). */
  foldCategories?: boolean;
  /** false: her long texts shown whole, not folded after a few lines (Higani point 21). */
  foldTexts?: boolean;
  /** Her reviews show their first ones, the rest unfolded in place (Higani point 21). */
  foldReviews?: boolean;
  /** Her questions show their first ones, the rest unfolded in place (Higani point 21). */
  foldQuestions?: boolean;
  /** Her living universe, worn over all this (sites/living.ts); absent: her site. */
  living?: Living;
  /** The look she gave each universe she left (studio/universe-switch.ts). */
  looks?: Partial<Record<string, Look>>;
};

export type Look = Pick<
  SiteConfig,
  "tokens" | "sections" | "booking" | "quickBook"
>;

/** One of her informative sections: « Avant votre rendez-vous »… */
export type InfoSection = {
  id: string;
  title: string;
  text: string;
  /** Her questions and answers (Higani point 11). */
  questions?: InfoQuestion[];
};

export type InfoQuestion = { id: string; question: string; answer: string };
