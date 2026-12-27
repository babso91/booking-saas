"use client";

import { useState } from "react";

import {
  CRAFT_PRESETS,
  MODULE_CATEGORY_LABELS,
  selectModulesForCraft,
  type CraftPresetId,
  type ModuleCategory,
} from "../catalog";

const STORAGE_KEY = "higani:modules-hub-craft";

function readInitialPreset(): CraftPresetId {
  if (typeof window === "undefined") return "all";
  try {
    const saved = window.localStorage.getItem(
      STORAGE_KEY,
    ) as CraftPresetId | null;
    if (saved && CRAFT_PRESETS.some((p) => p.id === saved)) return saved;
  } catch {
    // Ignore storage unavailability in private browsing.
  }
  return "all";
}

/**
 * Multi-universe pro hub for discovering and configuring modular features by craft.
 * Uses only semantic Higani tokens (Classique / Studio / Écrin / Carnet).
 */
export function ModulesHub() {
  const [preset, setPreset] = useState<CraftPresetId>(readInitialPreset);
  const [category, setCategory] = useState<ModuleCategory | "all">("all");

  const activePreset =
    CRAFT_PRESETS.find((p) => p.id === preset) ?? CRAFT_PRESETS[0]!;
  const modules = selectModulesForCraft(preset, category);

  function choosePreset(next: CraftPresetId) {
    setPreset(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Non-fatal.
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 pb-12">
      <header className="flex flex-col gap-1.5">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Boîte à outils à la carte
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Mes modules par métier
        </h1>
        <p className="max-w-2xl text-[14.5px] text-ink-soft">
          Activez uniquement ce qui sert votre activité. Sélectionnez votre
          profil ci-dessous pour mettre en avant les réglages prioritaires.
        </p>
      </header>

      <section
        aria-label="Choisir mon profil d’activité"
        className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4"
      >
        <div className="flex flex-wrap gap-2">
          {CRAFT_PRESETS.map((item) => {
            const selected = item.id === preset;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => choosePreset(item.id)}
                className={`cursor-pointer rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition-colors ${
                  selected
                    ? "bg-signature text-on-signature"
                    : "border border-line bg-paper text-ink-soft hover:bg-sand"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <p className="text-[13px] text-ink-muted">{activePreset.hint}</p>
      </section>

      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Filtrer par catégorie"
      >
        <button
          type="button"
          role="tab"
          aria-selected={category === "all"}
          onClick={() => setCategory("all")}
          className={`cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
            category === "all"
              ? "bg-accent-soft text-accent-strong"
              : "border border-line bg-paper-raised text-ink-soft hover:bg-sand"
          }`}
        >
          Tout ({selectModulesForCraft(preset, "all").length})
        </button>
        {(Object.keys(MODULE_CATEGORY_LABELS) as ModuleCategory[]).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => setCategory(cat)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                category === cat
                  ? "bg-accent-soft text-accent-strong"
                  : "border border-line bg-paper-raised text-ink-soft hover:bg-sand"
              }`}
            >
              {MODULE_CATEGORY_LABELS[cat]}
            </button>
          ),
        )}
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {modules.map((mod) => (
          <li
            key={mod.id}
            className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition-colors sm:p-5 ${
              mod.recommended
                ? "border-accent bg-paper-raised"
                : "border-line bg-paper-raised"
            }`}
          >
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex h-6 items-center rounded-full bg-sand px-2.5 text-[11.5px] font-semibold text-ink-soft">
                  {mod.planBadge}
                </span>
                {mod.recommended ? (
                  <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2.5 text-[11.5px] font-semibold text-accent-strong">
                    Recommandé
                  </span>
                ) : null}
              </div>

              <h2 className="text-[16.5px] font-semibold text-ink">
                {mod.title}
              </h2>
              <p className="text-[13.5px] leading-relaxed text-ink-soft">
                {mod.summary}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3">
              <span className="text-[12px] text-ink-muted">
                {MODULE_CATEGORY_LABELS[mod.category]}
              </span>
              <a
                href={mod.href}
                className="inline-flex h-9 items-center rounded-xl border border-line-strong bg-paper px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-sand"
              >
                Configurer →
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
