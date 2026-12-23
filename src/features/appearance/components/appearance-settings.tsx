"use client";

import { OpticalSettings } from "./optical-settings";
import { Crystal } from "@/features/appearance/optics/crystal";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { CalendarIcon, PlusIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/features/agenda/components/status-badge";
import { isHexColor } from "@/lib/color/contrast";
import { cn } from "@/lib/cn";

import {
  accentKeptAsIs,
  defaultAccent,
  defaultAppearance,
  type ModePreference,
  type MotionPreference,
} from "../appearance";
import {
  accentPresets,
  ambiances,
  carnetPapers,
  ecrinPalettes,
  inkPresets,
  signaturePresets,
  STUDIO_SIGNATURE,
  stonePresets,
  styles,
  studioPalettes,
  type AmbianceId,
  type StyleId,
} from "../palettes";
import { TabShape } from "@/features/dashboard/components/navigation-tabs";
import { dayTones, toneAt } from "@/features/dashboard/vivante/tones";
import { defaultFinish, openingNames, tabNames, type Finish } from "../finish";
import { useFinish } from "./finish-provider";
import { useAppearance } from "./appearance-provider";
import { DashboardImageControl } from "./dashboard-image-control";
import { useDashboardMedia } from "./dashboard-media-provider";
import { revealTheme } from "../optics/reveal-theme";
import { inkOriginOf, type InkOrigin } from "../optics/ink-mask";

// "Apparence": her area, her way. Every choice applies at once to the whole
// area (the preview below is made of the real components), and is kept on her
// account: this page says where that stands. Readability is not hers to lose: an accent that would not
// read is adjusted, and the panel says so.

/**
 * Each style has its own frame: choosing one mounts this page again. The
 * focus stays on the style she chose, not on nothing.
 */
let styleToFocus: StyleId | null = null;

const syncWords = {
  saving: "Enregistrement…",
  retrying: "Pas encore enregistré. Ton choix reste appliqué ici.",
  paused: "Enregistrement en pause. Ton choix reste appliqué ici.",
};

export function AppearanceSettings({
  linkedPreview = false,
}: { linkedPreview?: boolean } = {}) {
  const { appearance, change: set, sync, savedHere, retry } = useAppearance();
  const { finish, change: changeFinish, status: finishStatus } = useFinish();
  const media = useDashboardMedia();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (styleToFocus === null) return;
    root.current
      ?.querySelector<HTMLInputElement>(
        `input[name="style"][value="${styleToFocus}"]`,
      )
      ?.focus({ preventScroll: true });
    styleToFocus = null;
  }, []);
  const adjusted =
    appearance.accent !== null &&
    (appearance.mode === "glass"
      ? (finish.lighting === "system"
          ? (["light", "dark"] as const)
          : [finish.lighting]
        ).some(
          (light) =>
            !accentKeptAsIs(
              appearance.style,
              appearance.ambiance,
              "glass",
              appearance.accent!,
              light as "light" | "dark",
            ),
        )
      : (["light", "dark"] as const).some(
          (mode) =>
            (appearance.mode === "system" || appearance.mode === mode) &&
            !accentKeptAsIs(
              appearance.style,
              appearance.ambiance,
              mode,
              appearance.accent!,
            ),
        ));
  const studio = appearance.style === "studio";
  const ecrin = appearance.style === "ecrin";
  const carnet = appearance.style === "carnet";
  const presets = studio
    ? signaturePresets
    : ecrin
      ? stonePresets
      : carnet
        ? inkPresets
        : accentPresets;
  const own = defaultAccent(appearance.style, appearance.ambiance);

  return (
    <div ref={root} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-10">
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-[34px] leading-none text-ink sm:text-[42px]">
            Apparence
          </h1>
          <p className="max-w-2xl text-[14.5px] leading-relaxed text-ink-soft">
            {sync === null
              ? linkedPreview
                ? "Essaie les réglages sur l’atelier Maëlys. L’adresse de cet aperçu conserve tes choix."
                : "Essaie les réglages sur cet établissement fictif."
              : "Tes choix s’appliquent dès maintenant à ton espace professionnel et te suivent sur tes appareils."}
          </p>
        </header>

        {sync === "unavailable" ? (
          <Notice tone="offline">
            <span className="flex flex-wrap items-center gap-3">
              Ton compte ne répond pas pour l’instant : cet affichage n’est
              peut-être pas ton apparence, et rien ne peut être modifié. Nouvel
              essai automatique.
              <Button size="md" variant="secondary" onClick={retry}>
                Réessayer
              </Button>
            </span>
          </Notice>
        ) : null}
        <div className="sticky top-2 z-10 -mb-8 h-0">
          <p
            role="status"
            className="w-fit rounded-full border border-line bg-paper-raised px-3 py-1 text-[13px] text-ink-soft empty:hidden"
          >
            {sync === "saving" || sync === "retrying" || sync === "paused"
              ? syncWords[sync]
              : sync === "idle" && savedHere
                ? "Enregistré sur ton compte."
                : ""}
          </p>
        </div>
        <fieldset
          disabled={sync === "unavailable"}
          className="contents min-w-0"
        >
          {media?.canEditLogo && (
            <Group
              legend="Logo de l’établissement"
              description="Visible par ton équipe dans tous les univers de l’espace pro."
            >
              <DashboardImageControl kind="logo" />
            </Group>
          )}
          <Group
            legend="Style"
            description="La mise en scène de tout ton espace. Les rubriques et les mots restent les mêmes."
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(Object.keys(styles) as StyleId[]).map((id) => (
                <Choice
                  key={id}
                  name="style"
                  value={id}
                  checked={appearance.style === id}
                  onSelect={() => {
                    styleToFocus = id;
                    // A glass tint follows her across the four universes.
                    set(
                      appearance.mode === "glass"
                        ? { style: id }
                        : { style: id, accent: null },
                    );
                  }}
                >
                  <StyleSwatch id={id} />
                  <span className="mt-3 block text-[15px] font-semibold text-ink">
                    {styles[id].name}
                  </span>
                  <span className="block text-[13px] leading-snug text-ink-soft">
                    {styles[id].line}
                  </span>
                </Choice>
              ))}
            </div>
          </Group>

          {studio || ecrin ? null : (
            <Group legend={carnet ? "Ton papier" : "Ambiance"}>
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.keys(ambiances) as AmbianceId[]).map((id) => (
                  <Choice
                    key={id}
                    name="ambiance"
                    checked={appearance.ambiance === id}
                    onSelect={() => set({ ambiance: id })}
                  >
                    <AmbianceSwatch id={id} paper={carnet} />
                    <span className="mt-3 block text-[15px] font-semibold text-ink">
                      {(carnet ? carnetPapers : ambiances)[id].name}
                    </span>
                    <span className="block text-[13px] leading-snug text-ink-soft">
                      {(carnet ? carnetPapers : ambiances)[id].mood}
                    </span>
                  </Choice>
                ))}
              </div>
            </Group>
          )}

          <Group legend="Mode d’affichage">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ["light", "Clair"],
                  ["dark", "Sombre"],
                  ["glass", "Glass"],
                  ["system", "Comme l’appareil"],
                ] as [ModePreference, string][]
              ).map(([mode, label]) => (
                <Choice
                  key={mode}
                  name="mode"
                  value={mode}
                  compact
                  checked={appearance.mode === mode}
                  onSelect={(origin) =>
                    revealTheme(
                      mode === "glass" ? finish.lighting : mode,
                      appearance.motion,
                      origin,
                      () => set({ mode }),
                    )
                  }
                >
                  <span className="flex items-center gap-2 text-[14px] font-medium text-ink">
                    <span
                      aria-hidden="true"
                      data-mode-swatch={mode}
                      className="mode-swatch"
                      style={
                        mode === "glass"
                          ? { color: appearance.accent ?? own }
                          : undefined
                      }
                    />
                    {label}
                  </span>
                </Choice>
              ))}
            </div>
          </Group>

          {appearance.mode === "glass" && (
            <>
              <OpticalSettings />
              <Group legend="Lumière du verre">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["light", "Claire"],
                      ["dark", "Sombre"],
                      ["system", "Comme l’appareil"],
                    ] as const
                  ).map(([id, label]) => (
                    <Choice
                      key={id}
                      name="lighting"
                      value={id}
                      compact
                      checked={finish.lighting === id}
                      onSelect={(origin) =>
                        revealTheme(id, appearance.motion, origin, () =>
                          changeFinish({ lighting: id }),
                        )
                      }
                    >
                      {label}
                    </Choice>
                  ))}
                </div>
              </Group>
              <Group legend="Fond du verre">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["plain", "Uni"],
                      ["universe", "Décor de l’univers"],
                      ["photo", "Ma photo"],
                    ] as const
                  )
                    .filter(([id]) => id !== "photo" || media?.images.wallpaper)
                    .map(([id, label]) => (
                      <Choice
                        key={id}
                        name="backdrop"
                        value={id}
                        compact
                        checked={
                          finish.backdrop === id ||
                          (id === "plain" &&
                            finish.backdrop === "photo" &&
                            !media?.images.wallpaper)
                        }
                        onSelect={(origin) =>
                          revealTheme(
                            "backdrop",
                            appearance.motion,
                            origin,
                            () => changeFinish({ backdrop: id }),
                          )
                        }
                      >
                        {label}
                      </Choice>
                    ))}
                </div>
                <DashboardImageControl
                  kind="wallpaper"
                  onChange={(hasImage, origin, apply) => {
                    if (!hasImage && finish.backdrop !== "photo") {
                      apply();
                      return;
                    }
                    revealTheme(
                      "backdrop",
                      appearance.motion,
                      origin,
                      () => {
                        apply();
                        changeFinish({
                          backdrop: hasImage ? "photo" : "plain",
                        });
                      },
                      apply,
                    );
                  }}
                />
              </Group>
            </>
          )}
          {studio ? (
            <Group
              legend="L’ouverture de ta journée"
              description="Ce que tu vois en arrivant sur Aujourd’hui. Vivante, l’heure et tes rendez-vous s’écrivent en grains de ta couleur."
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(Object.keys(openingNames) as Finish["opening"][]).map(
                  (id) => (
                    <Choice
                      key={id}
                      name="opening"
                      value={id}
                      checked={finish.opening === id}
                      onSelect={() => changeFinish({ opening: id })}
                    >
                      <OpeningSwatch id={id} accent={appearance.accent} />
                      <span className="mt-3 block text-[15px] font-semibold text-ink">
                        {openingNames[id]}
                      </span>
                    </Choice>
                  ),
                )}
              </div>
            </Group>
          ) : appearance.style === "ecrin" ? (
            <Group
              legend="Ton cadran"
              description="Vivant, tes rendez-vous sont des grains de ta couleur sur l’anneau, et tu tournes l’aiguille pour parcourir ta journée."
            >
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["affiche", "Gravé"],
                    ["nuit", "Vivant"],
                  ] as const
                ).map(([id, label]) => (
                  <Choice
                    key={id}
                    name="opening"
                    value={id}
                    checked={
                      (finish.opening === "affiche") === (id === "affiche")
                    }
                    onSelect={() => changeFinish({ opening: id })}
                  >
                    <DialSwatch living={id !== "affiche"} />
                    <span className="mt-3 block text-center text-[15px] font-semibold text-ink">
                      {label}
                    </span>
                  </Choice>
                ))}
              </div>
            </Group>
          ) : null}
          <Group legend="Barre de navigation">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(Object.keys(tabNames) as Finish["tabs"][]).map((id) => (
                <Choice
                  key={id}
                  name="navigation"
                  value={id}
                  compact
                  checked={finish.tabs === id}
                  onSelect={() => changeFinish({ tabs: id })}
                >
                  <span aria-hidden="true" className="tab-sample">
                    <TabShape kind={id} />
                  </span>
                  <span className="block text-center text-sm font-medium">
                    {tabNames[id]}
                  </span>
                </Choice>
              ))}
            </div>
            <p role="status" className="text-sm text-ink-soft empty:hidden">
              {finishStatus === "saving"
                ? "Enregistrement…"
                : finishStatus === "error"
                  ? "Impossible d’enregistrer ce réglage. Sélectionne-le pour réessayer."
                  : ""}
            </p>
          </Group>

          <Group legend="Badge des notifications">
            <div className="flex flex-wrap gap-2">
              <Choice
                name="notification-badge"
                value="dot"
                compact
                checked={finish.notificationBadge === "dot"}
                onSelect={() => changeFinish({ notificationBadge: "dot" })}
              >
                Point
              </Choice>
              <Choice
                name="notification-badge"
                value="count"
                compact
                checked={finish.notificationBadge === "count"}
                onSelect={() => changeFinish({ notificationBadge: "count" })}
              >
                Nombre
              </Choice>
              <label className="glass-surface flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-line bg-paper-raised px-3 text-sm text-ink">
                <Crystal kind="card" />
                <input
                  type="color"
                  value={finish.notificationColor}
                  onChange={(event) =>
                    changeFinish({
                      notificationColor: event.currentTarget.value,
                    })
                  }
                  className="size-8 cursor-pointer rounded-lg border border-line bg-transparent"
                />
                Couleur du badge
              </label>
            </div>
          </Group>

          <Group
            legend={
              studio
                ? "Ta couleur signature"
                : ecrin
                  ? "Ta pierre"
                  : carnet
                    ? "Ton encre"
                    : "Couleur d’accent"
            }
            description={
              studio
                ? "Elle remplit le bloc « maintenant », marque l’heure et tes repères."
                : ecrin
                  ? "Elle colore l’aiguille du cadran, le créneau en cours et tes repères."
                  : carnet
                    ? "Elle écrit tes repères, tes renvois et l’heure actuelle."
                    : "Elle souligne les liens, les repères et l’heure actuelle dans ton agenda."
            }
          >
            <div className="flex flex-wrap gap-2">
              <Choice
                name="accent"
                compact
                checked={appearance.accent === null}
                onSelect={() => set({ accent: null })}
              >
                <span className="flex items-center gap-2 text-[14px] font-medium text-ink">
                  <span
                    aria-hidden="true"
                    className="size-4 rounded-full border border-line-strong"
                    style={{
                      background: own,
                    }}
                  />
                  {studio
                    ? "Cobalt, celle du Studio"
                    : ecrin
                      ? "Améthyste, celle de l’Écrin"
                      : carnet
                        ? "Celle de ton papier"
                        : "Celle de l’ambiance"}
                </span>
              </Choice>
              {presets
                .filter(
                  (preset) => !studio || preset.color !== STUDIO_SIGNATURE,
                )
                .map((preset) => (
                  <Choice
                    key={preset.color}
                    name="accent"
                    compact
                    checked={appearance.accent === preset.color}
                    onSelect={() => set({ accent: preset.color })}
                  >
                    <span className="flex items-center gap-2 text-[14px] font-medium text-ink">
                      <span
                        aria-hidden="true"
                        className="size-4 rounded-full"
                        style={{ background: preset.color }}
                      />
                      {preset.name}
                    </span>
                  </Choice>
                ))}
            </div>
            <label className="mt-3 flex min-h-12 w-fit cursor-pointer items-center gap-3 rounded-2xl border border-line bg-paper-raised px-3 text-[14px] font-medium text-ink">
              <input
                type="color"
                value={appearance.accent ?? own}
                onChange={(event) => {
                  const value = event.target.value.toUpperCase();
                  if (isHexColor(value)) set({ accent: value });
                }}
                className="size-9 cursor-pointer rounded-lg border border-line bg-transparent p-0.5"
              />
              Une autre couleur
            </label>
            {adjusted ? (
              <p className="mt-2 text-[13px] text-ink-soft">
                {appearance.mode === "glass"
                  ? "Le verre prend ta teinte. Les textes utilisent une nuance plus soutenue pour rester lisibles."
                  : studio
                    ? "Tes grands aplats gardent ta couleur ; dans le texte, elle est un peu plus soutenue pour rester lisible."
                    : "Ajustée pour rester lisible sur ton fond : la teinte est gardée, un peu plus soutenue."}
              </p>
            ) : null}
          </Group>

          <Group
            legend="Animations"
            description="Si ton appareil demande moins d’animations, c’est toujours respecté."
          >
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  [
                    "standard",
                    "Standard",
                    "Des transitions douces et courtes.",
                  ],
                  [
                    "discrete",
                    "Discrètes",
                    "L’essentiel, sans effets d’ambiance.",
                  ],
                  ["none", "Aucune", "Tout s’affiche immédiatement."],
                ] as [MotionPreference, string, string][]
              ).map(([motion, label, hint]) => (
                <Choice
                  key={motion}
                  name="motion"
                  checked={appearance.motion === motion}
                  onSelect={() => set({ motion })}
                >
                  <span className="block text-[15px] font-semibold text-ink">
                    {label}
                  </span>
                  <span className="block text-[13px] leading-snug text-ink-soft">
                    {hint}
                  </span>
                </Choice>
              ))}
            </div>
          </Group>

          <section aria-label="Aperçu" className="flex flex-col gap-3">
            <h2 className="font-display text-[22px] leading-tight text-ink">
              Aperçu
            </h2>
            <Preview />
          </section>

          <div>
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                set(defaultAppearance);
                changeFinish(defaultFinish);
              }}
            >
              Revenir à l’apparence d’origine
            </Button>
          </div>
        </fieldset>
      </div>
    </div>
  );
}

function Group({
  legend,
  description,
  children,
}: {
  legend: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <fieldset
      className="flex flex-col gap-3"
      aria-describedby={description ? id : undefined}
    >
      <legend className="mb-3 font-display text-[22px] leading-tight text-ink">
        {legend}
      </legend>
      {description ? (
        <p id={id} className="-mt-2 text-[13.5px] text-ink-soft">
          {description}
        </p>
      ) : null}
      {children}
    </fieldset>
  );
}

/** A radio as a card: the whole card is the target, the focus ring shows. */
/** Écrin's dial in small: three visits on the ring, plain or in grains. */
function DialSwatch({ living }: { living: boolean }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className="mx-auto h-24">
      <circle
        cx="48"
        cy="48"
        r="44"
        fill="var(--paper-raised)"
        stroke="var(--line-strong)"
      />
      {[
        ["M14 62A37 37 0 0 1 17 27", "var(--ink-muted)"],
        ["M27 18A37 37 0 0 1 59 13", "var(--accent)"],
        ["M73 21A37 37 0 0 1 84 58", "var(--ink)"],
      ].map(([d = "", stroke]) =>
        (living ? [-2.6, 0, 2.6] : [0]).map((aside, row) => (
          <path
            key={d + aside}
            d={d}
            fill="none"
            stroke={stroke}
            strokeWidth={living ? 1.9 : 6}
            strokeLinecap="round"
            strokeDasharray={living ? "0 3.1" : undefined}
            strokeDashoffset={row * 1.4}
            transform={`translate(48 48) scale(${1 + aside / 37}) translate(-48 -48)`}
          />
        )),
      )}
    </svg>
  );
}

/** The opening in small: the hour, and her day under it. */
function OpeningSwatch({
  id,
  accent,
}: {
  id: Finish["opening"];
  accent: string | null;
}) {
  const tones = dayTones(id, accent);
  const at = (along: number) =>
    tones ? toneAt(tones, along) : "var(--on-signature)";
  return (
    <span
      aria-hidden="true"
      className="flex h-24 flex-col justify-between rounded-xl p-3"
      style={{ background: tones?.field ?? "var(--signature)" }}
    >
      <span
        className="font-condensed w-fit bg-clip-text text-[46px] leading-[0.8] font-black text-transparent tabular-nums"
        style={{
          backgroundImage: `linear-gradient(90deg, ${at(0)}, ${at(0.5)}, ${at(1)})`,
        }}
      >
        14.05
      </span>
      <span className="flex h-2.5 gap-1.5">
        {[3, 2, 4, 2].map((long, index) => (
          <i
            key={index}
            style={{
              flex: long,
              borderRadius: 99,
              background: index === 2 && tones ? tones.loud : at(index / 3),
            }}
          />
        ))}
      </span>
    </span>
  );
}

function Choice({
  name,
  value,
  checked,
  onSelect,
  compact,
  children,
}: {
  name: string;
  value?: string;
  checked: boolean;
  onSelect: (origin: InkOrigin) => void;
  compact?: boolean;
  children: ReactNode;
}) {
  const pointer = useRef<InkOrigin | null>(null);
  return (
    <label
      onPointerDown={(event) => {
        pointer.current = checked
          ? null
          : { x: event.clientX, y: event.clientY };
      }}
      onPointerCancel={() => {
        pointer.current = null;
      }}
      onKeyDown={() => {
        pointer.current = null;
      }}
      className={cn(
        "glass-surface relative flex cursor-pointer flex-col rounded-2xl border bg-paper-raised transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
        compact ? "min-h-12 justify-center px-3.5 py-2" : "p-3.5",
        checked
          ? "border-ink ring-1 ring-ink"
          : "border-line hover:border-line-strong",
      )}
    >
      <Crystal kind="card" />
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => {
          const input = event.currentTarget;
          const origin =
            pointer.current ?? inkOriginOf(input.labels?.[0] ?? input);
          pointer.current = null;
          onSelect(origin);
        }}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/** A thumbnail of each style: its ground, its big moment, its type. */
function StyleSwatch({ id }: { id: StyleId }) {
  if (id === "carnet") {
    const palette = carnetPapers.atelier.light;
    return (
      <span
        aria-hidden="true"
        className="flex h-20 flex-col justify-center gap-1 overflow-hidden rounded-xl border px-3"
        style={{
          background: palette.paper,
          borderColor: palette.line,
          color: palette.ink,
        }}
      >
        <span
          className="text-[30px] leading-none font-light italic"
          style={{ fontFamily: "var(--font-carnet-serif), Georgia, serif" }}
        >
          Mardi
        </span>
        <span className="block h-px" style={{ background: palette.accent }} />
        <span
          className="text-[10px] tracking-[0.04em]"
          style={{ fontFamily: "var(--font-carnet-mono), monospace" }}
        >
          14:30 Camille¹
        </span>
      </span>
    );
  }
  if (id === "ecrin") {
    const palette = ecrinPalettes.light;
    return (
      <span
        aria-hidden="true"
        className="grid h-20 place-items-center rounded-xl border"
        style={{ background: palette.paper, borderColor: palette.line }}
      >
        <svg viewBox="0 0 64 64" className="size-16">
          <circle
            cx="32"
            cy="32"
            r="30"
            fill={palette.paperRaised}
            stroke={palette.line}
          />
          <path
            d="M14.7 42 A20 20 0 0 1 19 16.8"
            fill="none"
            stroke={palette.inkMuted}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M26 12.9 A20 20 0 0 1 41 14.1"
            fill="none"
            stroke={palette.accent}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M47 18.8 A20 20 0 0 1 49.3 42"
            fill="none"
            stroke={palette.ink}
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }
  if (id === "studio") {
    const palette = studioPalettes.light;
    return (
      <span
        aria-hidden="true"
        className="flex h-20 flex-col gap-1.5 rounded-xl border p-2"
        style={{ background: palette.paper, borderColor: palette.line }}
      >
        <span
          className="font-condensed flex flex-1 items-end rounded-lg px-2 pb-1 text-[26px] leading-none font-black"
          style={{ background: STUDIO_SIGNATURE, color: "#FFFFFF" }}
        >
          14.05
        </span>
        <span className="flex gap-1">
          {[3, 1, 2, 2].map((flex, index) => (
            <span
              key={index}
              className="h-2 rounded-sm"
              style={{ flex, background: palette.ink }}
            />
          ))}
        </span>
      </span>
    );
  }
  const palette = ambiances.atelier.light;
  return (
    <span
      aria-hidden="true"
      className="flex h-20 gap-2 rounded-xl border p-2"
      style={{ background: palette.paper, borderColor: palette.line }}
    >
      <span
        className="w-1/4 rounded-lg"
        style={{ background: palette.paperRaised }}
      />
      <span className="flex flex-1 flex-col gap-1.5 pt-1">
        <span
          className="text-[17px] leading-none"
          style={{ color: palette.ink, fontFamily: "var(--font-serif)" }}
        >
          Agenda
        </span>
        {[0.9, 0.6].map((width) => (
          <span
            key={width}
            className="h-2 rounded-sm"
            style={{
              width: `${width * 100}%`,
              background: palette.accentSoft,
              borderLeft: `3px solid ${palette.accent}`,
            }}
          />
        ))}
      </span>
    </span>
  );
}

function AmbianceSwatch({ id, paper }: { id: AmbianceId; paper?: boolean }) {
  return (
    <span aria-hidden="true" className="flex gap-1.5">
      {(["light", "dark"] as const).map((mode) => {
        const palette = (paper ? carnetPapers : ambiances)[id][mode];
        return (
          <span
            key={mode}
            className="flex h-16 flex-1 flex-col justify-between rounded-xl border p-2"
            style={{ background: palette.paper, borderColor: palette.line }}
          >
            <span
              className="h-1.5 w-2/3 rounded-full"
              style={{ background: palette.ink }}
            />
            <span className="flex items-center gap-1">
              <span
                className="size-2.5 rounded-full"
                style={{ background: palette.accent }}
              />
              <span
                className="h-1 flex-1 rounded-full"
                style={{ background: palette.inkMuted }}
              />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** A day of her agenda, drawn with the area's own components. */
function Preview() {
  return (
    <div className="glass-surface flex flex-col gap-3 rounded-[28px] border border-line bg-paper p-4 sm:p-5">
      <Crystal kind="card" />
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[14px] text-ink-soft">
          <CalendarIcon size={18} /> Aujourd’hui
        </span>
        <span className="font-display text-[26px] leading-none text-ink">
          3 rendez-vous
        </span>
      </div>
      <div className="relative flex items-center gap-2" aria-hidden="true">
        <span className="size-2 rounded-full bg-accent" />
        <span className="h-px flex-1 bg-accent" />
      </div>
      <ul className="flex flex-col gap-2">
        {(
          [
            ["9:30", "Volume russe", "Camille (exemple)", "completed"],
            ["11:00", "Rehaussement de cils", "Inès (exemple)", "confirmed"],
          ] as const
        ).map(([time, service, client, status]) => (
          <li
            key={time}
            className="glass-surface flex items-center gap-3 rounded-2xl border border-line bg-paper-raised px-4 py-3"
          >
            <span className="w-12 shrink-0 text-[14px] font-semibold text-ink tabular-nums">
              {time}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium text-ink">
                {service}
              </span>
              <span className="block truncate text-[13px] text-ink-muted">
                {client}
              </span>
            </span>
            <StatusBadge status={status} />
          </li>
        ))}
      </ul>
      <Notice tone="success">Rendez-vous enregistré (exemple).</Notice>
      <div className="flex flex-wrap gap-2">
        <Button size="md" icon={<PlusIcon size={18} />}>
          Nouveau rendez-vous
        </Button>
        <Button size="md" variant="secondary">
          Voir la semaine
        </Button>
      </div>
      <p className="text-[13px] text-ink-soft">
        Exemple : rien de ce qui s’affiche ici n’est enregistré. Les{" "}
        <span className="font-medium text-accent underline underline-offset-2">
          liens
        </span>{" "}
        prennent ton accent.
      </p>
    </div>
  );
}
