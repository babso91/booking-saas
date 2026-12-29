"use client";

import { OpticalSettings } from "./optical-settings";
import { Crystal } from "@/features/appearance/optics/crystal";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { isHexColor } from "@/lib/color/contrast";
import { cn } from "@/lib/cn";

import {
  accentKeptAsIs,
  defaultAccent,
  defaultAppearance,
  paletteFor,
  variablesOf,
  type ModePreference,
  type MotionPreference,
} from "../appearance";
import {
  accentPresets,
  ambiances,
  carnetPapers,
  inkPresets,
  signaturePresets,
  STUDIO_SIGNATURE,
  stonePresets,
  styles,
  type AmbianceId,
  type StyleId,
} from "../palettes";
import { TabShape } from "@/features/dashboard/components/navigation-tabs";
import { defaultFinish, openingNames, tabNames, type Finish } from "../finish";
import { useFinish } from "./finish-provider";
import { useAppearance } from "./appearance-provider";
import { DashboardImageControl } from "./dashboard-image-control";
import { useDashboardMedia } from "./dashboard-media-provider";
import { Dial, StylePortrait } from "./style-portrait";
import { revealTheme } from "../optics/reveal-theme";
import { inkOriginOf, type InkOrigin } from "../optics/ink-mask";

// "Apparence": her area, her way. Every choice applies at once to the whole
// area (and to the small portrait of her day that follows her), and is kept on her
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
  const custom =
    appearance.accent !== null &&
    !presets.some((preset) => preset.color === appearance.accent);
  // The four styles, in the light she is in.
  const light =
    (appearance.mode === "glass" ? finish.lighting : appearance.mode) === "dark"
      ? "dark"
      : "light";

  return (
    <div ref={root} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-12 lg:gap-y-8 lg:px-8 lg:pt-10">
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
        {/* The mirror: her day in small, always in sight while she adjusts. */}
        <div className="sticky top-0 z-20 mx-auto w-full max-w-[420px] lg:top-10 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <div className="rounded-[18px] shadow-[0_18px_40px_-20px_rgb(var(--shadow-rgb)/0.6)]">
            <StylePortrait
              id={appearance.style}
              opening={finish.opening}
              accent={appearance.accent}
            />
          </div>
          <p className="mt-4 hidden text-[13.5px] leading-relaxed text-ink-soft lg:block">
            Ta journée, en petit : chaque choix s’y voit tout de suite.
          </p>
          <p
            role="status"
            className="absolute top-2 right-2 rounded-full border border-line bg-paper-raised px-3 py-1 text-[13px] text-ink-soft empty:hidden"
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
          className="flex min-w-0 flex-col gap-10"
        >
          <Group
            legend="Style"
            description="La mise en scène de tout ton espace. Les rubriques et les mots restent les mêmes."
          >
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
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
                  <span
                    className="block"
                    style={variablesOf(
                      paletteFor(
                        id,
                        appearance.ambiance,
                        light,
                        appearance.mode === "glass" || appearance.style === id
                          ? appearance.accent
                          : null,
                      ),
                    )}
                  >
                    <StylePortrait
                      id={id}
                      opening={finish.opening}
                      accent={appearance.accent}
                    />
                  </span>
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

          {studio ? (
            <Group
              legend="L’ouverture de ta journée"
              description="Ce que tu vois en arrivant sur Aujourd’hui. Vivante, l’heure et tes rendez-vous s’écrivent en grains de ta couleur."
            >
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {(Object.keys(openingNames) as Finish["opening"][]).map(
                  (id) => (
                    <Choice
                      key={id}
                      name="opening"
                      value={id}
                      checked={finish.opening === id}
                      onSelect={() => changeFinish({ opening: id })}
                    >
                      <span
                        className="block"
                        style={variablesOf(
                          paletteFor(
                            "studio",
                            appearance.ambiance,
                            light,
                            appearance.accent,
                          ),
                        )}
                      >
                        <StylePortrait
                          id="studio"
                          opening={id}
                          accent={appearance.accent}
                        />
                      </span>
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
                    <Dial living={id !== "affiche"} className="mx-auto h-24" />
                    <span className="mt-3 block text-center text-[15px] font-semibold text-ink">
                      {label}
                    </span>
                  </Choice>
                ))}
              </div>
            </Group>
          ) : null}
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
            <div className="grid grid-cols-4 gap-x-1 gap-y-3 min-[420px]:grid-cols-5 sm:grid-cols-8">
              <Choice
                name="accent"
                bead={own}
                checked={appearance.accent === null}
                onSelect={() => set({ accent: null })}
              >
                {studio
                  ? "Cobalt, celle du Studio"
                  : ecrin
                    ? "Améthyste, celle de l’Écrin"
                    : carnet
                      ? "Celle de ton papier"
                      : "Celle de l’ambiance"}
              </Choice>
              {presets
                .filter(
                  (preset) => !studio || preset.color !== STUDIO_SIGNATURE,
                )
                .map((preset) => (
                  <Choice
                    key={preset.color}
                    name="accent"
                    bead={preset.color}
                    checked={appearance.accent === preset.color}
                    onSelect={() => set({ accent: preset.color })}
                  >
                    {preset.name}
                  </Choice>
                ))}
              <label className={beadLabel}>
                <span
                  className={cn(beadStone, custom && beadChosen)}
                  style={{
                    background: custom
                      ? appearance.accent!
                      : "conic-gradient(from 200deg, #e5484d, #f0a020, #3fa45b, #2f7de1, #8f5fe8, #e5489b, #e5484d)",
                  }}
                >
                  <input
                    type="color"
                    value={appearance.accent ?? own}
                    onChange={(event) => {
                      const value = event.target.value.toUpperCase();
                      if (isHexColor(value)) set({ accent: value });
                    }}
                    className="size-full cursor-pointer opacity-0"
                  />
                </span>
                Une autre couleur
              </label>
            </div>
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

          <Group
            legend="Barre et icônes"
            description="Laisse sur Auto pour suivre ton univers. Une couleur trop proche du fond est un peu renforcée pour qu’on voie bien les icônes."
          >
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["iconColor", "Icônes"],
                  ["barColor", "Barre"],
                  ["tabColor", "Onglet ouvert"],
                ] as const
              ).map(([key, label]) => (
                <div
                  key={key}
                  className="glass-surface relative flex min-h-14 items-center justify-between gap-2 rounded-2xl border border-line bg-paper-raised pr-2 pl-3 text-sm text-ink"
                >
                  <Crystal kind="card" />
                  <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 font-medium">
                    <input
                      type="color"
                      value={finish[key] || (appearance.accent ?? own)}
                      onChange={(event) =>
                        changeFinish({ [key]: event.currentTarget.value })
                      }
                      className="size-8 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent"
                    />
                    {label}
                  </label>
                  <button
                    type="button"
                    aria-label={`${label} : couleur automatique`}
                    aria-pressed={!finish[key]}
                    onClick={() => changeFinish({ [key]: "" })}
                    className="min-h-11 shrink-0 cursor-pointer rounded-full px-3 text-ink-soft aria-pressed:font-semibold aria-pressed:text-ink"
                  >
                    Auto
                  </button>
                </div>
              ))}
            </div>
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

          {media?.canEditLogo && (
            <Group
              legend="Logo de l’établissement"
              description="Visible par ton équipe dans tous les univers de l’espace pro."
            >
              <DashboardImageControl kind="logo" />
            </Group>
          )}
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
      className="min-w-0"
      aria-describedby={description ? id : undefined}
    >
      <legend className="mb-3 font-display text-[22px] leading-tight text-ink">
        {legend}
      </legend>
      {/* A fieldset rebuilds its content when a child of its own comes or goes,
          and Chrome then closes the colour picker open inside. */}
      <div className="flex min-w-0 flex-col gap-3">
        {description ? (
          <p id={id} className="-mt-2 text-[13.5px] text-ink-soft">
            {description}
          </p>
        ) : null}
        {children}
      </div>
    </fieldset>
  );
}

const beadLabel =
  "flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-2xl py-1 text-center text-[12.5px] leading-tight text-ink-soft has-[:checked]:font-semibold has-[:checked]:text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";
const beadStone =
  "size-11 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.14)] outline-2 outline-offset-3 outline-transparent transition-[outline-color,scale] duration-200 active:scale-95";
const beadChosen = "outline-ink!";

/** A radio as a card: the whole card is the target, the focus ring shows. */
function Choice({
  name,
  value,
  checked,
  onSelect,
  compact,
  bead,
  children,
}: {
  name: string;
  value?: string;
  checked: boolean;
  onSelect: (origin: InkOrigin) => void;
  compact?: boolean;
  /** A colour: a stone of it with its name under, instead of a card. */
  bead?: string;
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
      className={
        bead
          ? beadLabel
          : cn(
              "glass-surface relative flex cursor-pointer flex-col rounded-2xl border bg-paper-raised transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
              compact ? "min-h-12 justify-center px-3.5 py-2" : "p-3.5",
              checked
                ? "border-ink ring-1 ring-ink"
                : "border-line hover:border-line-strong",
            )
      }
    >
      {bead ? (
        <span
          aria-hidden="true"
          className={cn(beadStone, checked && beadChosen)}
          style={{ background: bead }}
        />
      ) : (
        <Crystal kind="card" />
      )}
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
