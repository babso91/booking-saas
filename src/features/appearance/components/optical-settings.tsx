"use client";
import { useFinish } from "./finish-provider";
import { Crystal } from "../optics/crystal";

export function OpticalSettings() {
  const { finish, change } = useFinish();
  return (
    <details className="relative rounded-2xl border border-line bg-paper-raised px-4">
      <summary className="cursor-pointer py-4 font-medium">
        Matière du verre
      </summary>
      {finish.quality === "eco" && (
        <p className="pb-3 text-sm text-ink-soft">
          Le mode Économie utilise le rendu léger. Tes réglages optiques seront
          repris en qualité automatique ou haute.
        </p>
      )}
      <div className="grid gap-4 pb-5 sm:grid-cols-2">
        <div
          role="group"
          aria-label="Matière"
          className="flex flex-wrap gap-2 sm:col-span-2"
        >
          {(
            [
              ["clear", "Cristal"],
              ["frost", "Givré"],
              ["tinted", "Teinté"],
            ] as const
          ).map(([v, label]) => (
            <button
              type="button"
              key={v}
              aria-pressed={(finish.material ?? "clear") === v}
              onClick={() => change({ material: v })}
              className="relative min-h-11 rounded-full border border-line px-4 aria-pressed:border-accent aria-pressed:font-bold aria-pressed:ring-1 aria-pressed:ring-accent"
            >
              <Crystal kind="button" />
              {label}
            </button>
          ))}
        </div>
        {(
          [
            ["transparency", "Transparence", 20, 95, 1, 78],
            ["bend", "Réfraction", 0.4, 2, 0.1, 1.2],
            ["reflections", "Reflets", 0.4, 1.6, 0.1, 1],
          ] as const
        ).map(([key, title, min, max, step, initial]) => (
          <label key={key} className="flex flex-col gap-1">
            {title}
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              disabled={finish.quality === "eco"}
              className="h-11 w-full accent-accent"
              value={finish[key] ?? initial}
              onChange={(e) => change({ [key]: e.target.valueAsNumber })}
            />
          </label>
        ))}
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2">
            Teinte
            <input
              type="color"
              className="size-11"
              value={finish.glassColor || "#d6ceff"}
              onChange={(e) => change({ glassColor: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => change({ glassColor: "" })}
          >
            Automatique
          </button>
        </div>
        <label className="grid gap-1">
          Qualité
          <select
            className="min-h-11 rounded-xl border border-line bg-paper px-3"
            value={finish.quality ?? "auto"}
            onChange={(e) =>
              change({ quality: e.target.value as typeof finish.quality })
            }
          >
            <option value="auto">Automatique</option>
            <option value="high">Haute · reflets interactifs</option>
            <option value="eco">Économie · sans WebGL</option>
          </select>
        </label>
        <label className="grid gap-1">
          Jours dans l’agenda
          <select
            className="min-h-11 rounded-xl border border-line bg-paper px-3"
            value={finish.dateNavigation ?? "strip"}
            onChange={(e) =>
              change({
                dateNavigation: e.target.value === "reel" ? "reel" : "strip",
              })
            }
          >
            <option value="strip">Semaine fixe</option>
            <option value="reel">Ruban défilant</option>
          </select>
        </label>
      </div>
    </details>
  );
}
