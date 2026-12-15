"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  GlassActionButton,
  GlassBadge,
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassCard,
  GlassSlideToConfirm,
  GlassStyles,
  GlassTabs,
} from "@/components/liquid-glass";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { sweepFrom, sweepPage } from "@/components/liquid-glass/glass-sweep";
import type { Mode, StyleId } from "@/features/appearance/palettes";

import { buildHiganiGlassPreset, GLASS_UNIVERSE_IDS } from "./presets";

type RoomTab = "today" | "agenda" | "modules";

const ROOM_OPTIONS: Array<{ value: RoomTab; label: string }> = [
  { value: "today", label: "Aujourd’hui" },
  { value: "agenda", label: "Agenda" },
  { value: "modules", label: "Modules" },
];

const UNIVERSE_OPTIONS: Array<{ value: StyleId; label: string }> =
  GLASS_UNIVERSE_IDS.map((id) => ({
    value: id,
    label:
      id === "classique"
        ? "Classique"
        : id === "studio"
          ? "Studio"
          : id === "ecrin"
            ? "Écrin"
            : "Carnet",
  }));

function SemanticPill({ children }: { children: string }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2.5 text-[12px] font-semibold text-accent-strong">
      {children}
    </span>
  );
}

/**
 * Live interactive showcase of the real MIT WebGL2 Liquid Glass engine + Sweep
 * wired onto Higani's 4 dashboard universes (Classique / Studio / Écrin / Carnet).
 */
export function HiganiLiquidGlassShowcase() {
  const [style, setStyle] = useState<StyleId>("ecrin");
  const [mode, setMode] = useState<Mode>("dark");
  const [room, setRoom] = useState<RoomTab>("today");

  const [cardHoldOn, setCardHoldOn] = useState(true);
  const [smsOn, setSmsOn] = useState(true);
  const [fieldModeOn, setFieldModeOn] = useState(true);
  const [manualPhotosOn, setManualPhotosOn] = useState(false);

  const [confirmedDeposit, setConfirmedDeposit] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const modeButtonRef = useRef<HTMLButtonElement>(null);

  const preset = buildHiganiGlassPreset(style, mode);
  const isDark = mode === "dark";

  function handleModeSweep() {
    const nextMode: Mode = mode === "dark" ? "light" : "dark";
    const nextPreset = buildHiganiGlassPreset(style, nextMode);
    const apply = () => flushSync(() => setMode(nextMode));

    const el = modeButtonRef.current;
    if (!el) {
      apply();
      return;
    }

    const played = sweepPage({
      ...sweepFrom(el),
      work: Promise.resolve(),
      colors: nextPreset.sweepColors,
      change: apply,
    });
    if (!played) apply();
  }

  return (
    <div
      style={{
        ...preset.cssVars,
        background: preset.sceneBackground,
      }}
      className={`relative min-h-screen overflow-x-clip px-4 py-6 text-ink transition-colors duration-300 sm:px-6 sm:py-10 ${
        isDark ? "dark" : ""
      }`}
    >
      <GlassStyles />

      {/* Rich optical backdrop shapes so the WebGL2 glass rim visibly refracts behind scrolling cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 -left-16 h-80 w-80 rounded-full opacity-55 blur-2xl"
          style={{ background: preset.orbColors[0] }}
        />
        <div
          className="absolute top-1/3 -right-20 h-96 w-96 rounded-full opacity-50 blur-2xl"
          style={{ background: preset.orbColors[2] }}
        />
        <div
          className="absolute bottom-8 left-1/4 h-72 w-72 rounded-full opacity-45 blur-2xl"
          style={{ background: preset.orbColors[1] }}
        />
        <div
          className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 opacity-20"
          style={{
            background: `linear-gradient(180deg, transparent, ${preset.accentHex}, transparent)`,
          }}
        />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-col gap-5 pb-16">
        {/* Top control bar: Universe selector with travelling glass lens + Sweep mode button */}
        <GlassCard
          tint={preset.cardTint}
          blur={preset.cardBlur}
          optics={preset.cardOptics}
          className="flex flex-col gap-4 p-4 text-ink! sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <GlassBadge className="text-[11px] font-semibold">
                  Live
                </GlassBadge>
                <span className="text-[12.5px] font-medium text-ink-soft">
                  Liquid Glass WebGL2 · Réfraction + Sweep
                </span>
              </div>
              <h1 className="mt-2 font-display text-[28px] leading-tight text-ink sm:text-[34px]">
                Higani · Mode Glace
              </h1>
              <p className="mt-0.5 text-[13.5px] text-ink-soft">
                {preset.label} — {preset.tagline}
              </p>
            </div>

            <div className="shrink-0 self-start">
              <GlassButton
                ref={modeButtonRef}
                material="tinted"
                size="md"
                aria-label={
                  isDark ? "Passer en mode clair" : "Passer en mode sombre"
                }
                onClick={handleModeSweep}
                className="bg-signature text-on-signature"
              >
                {isDark ? "Mode Clair (Sweep)" : "Mode Sombre (Sweep)"}
              </GlassButton>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <GlassTabs
              aria-label="Choisir un univers Higani"
              value={style}
              onValueChange={setStyle}
              options={UNIVERSE_OPTIONS}
              size="sm"
            />

            <GlassTabs
              aria-label="Navigation dashboard"
              value={room}
              onValueChange={setRoom}
              options={ROOM_OPTIONS}
              size="sm"
            />
          </div>
        </GlassCard>

        {room === "today" ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <GlassCard
                tint={preset.cardTint}
                blur={preset.cardBlur}
                optics={preset.cardOptics}
                className="flex flex-col gap-2 p-5 text-ink!"
              >
                <p className="text-[12px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
                  Prochain rendez-vous
                </p>
                <p className="font-display text-[24px] leading-tight text-ink">
                  14 h 00 · Camille L.
                </p>
                <p className="text-[14px] text-ink-soft">
                  Pose complète gel · 1 h 15 · 65 €
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <SemanticPill>Empreinte CB ok</SemanticPill>
                  <SemanticPill>SMS J-1 envoyé</SemanticPill>
                </div>
              </GlassCard>

              <GlassCard
                tint={preset.cardTint}
                blur={preset.cardBlur}
                optics={preset.cardOptics}
                className="flex flex-col justify-between gap-3 p-5 text-ink!"
              >
                <div>
                  <p className="text-[12px] font-semibold tracking-[0.12em] text-ink-muted uppercase">
                    Journée sécurisée
                  </p>
                  <p className="mt-1 font-display text-[32px] leading-none text-ink">
                    385 €
                  </p>
                  <p className="mt-1 text-[13.5px] text-ink-soft">
                    5 rendez-vous · 0 % commission · 142/150 SMS restants
                  </p>
                </div>

                <div className="w-fit max-w-full">
                  <GlassButtonGroup
                    size="sm"
                    aria-label="Actions rapides terrain"
                  >
                    <GlassButtonGroupItem
                      onClick={() =>
                        setActionMessage("Message « En route ~15 min » prêt.")
                      }
                    >
                      En route
                    </GlassButtonGroupItem>
                    <GlassButtonGroupSeparator />
                    <GlassButtonGroupItem
                      onClick={() => setActionMessage("Itinéraire GPS ouvert.")}
                    >
                      GPS
                    </GlassButtonGroupItem>
                    <GlassButtonGroupSeparator />
                    <GlassButtonGroupItem
                      onClick={() =>
                        setActionMessage("Rappel WhatsApp ouvert.")
                      }
                    >
                      Rappel 0 €
                    </GlassButtonGroupItem>
                  </GlassButtonGroup>
                </div>
              </GlassCard>
            </div>

            <GlassCard
              tint={preset.cardTint}
              blur={preset.cardBlur}
              optics={preset.cardOptics}
              className="flex flex-col gap-4 p-5 text-ink!"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-semibold text-ink">
                    Gestes fluides Liquid Glass
                  </h2>
                  <p className="text-[13.5px] text-ink-soft">
                    Glissez la lentille pour confirmer un acompte ou déclenchez
                    le bouton à gouttelette + vague Sweep.
                  </p>
                </div>
                {confirmedDeposit ? (
                  <SemanticPill>Acompte 36 € validé ✓</SemanticPill>
                ) : null}
              </div>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="w-full max-w-sm">
                  <GlassSlideToConfirm
                    pendingLabel="Validation…"
                    successLabel="Acompte confirmé"
                    resetAfter={2600}
                    fillClassName="bg-signature text-on-signature"
                    className="bg-sand-deep/85 text-ink"
                    onConfirm={async () => {
                      await new Promise((r) => setTimeout(r, 350));
                      setConfirmedDeposit(true);
                    }}
                  >
                    Confirmer · 36 €
                  </GlassSlideToConfirm>
                </div>

                <div className="shrink-0">
                  <GlassActionButton
                    material="tinted"
                    aria-label="Valider la demande avec effet Sweep"
                    className="bg-signature text-on-signature"
                    pendingLabel="Envoi"
                    successLabel="Validé"
                    resetAfter={1800}
                    onAction={async () => {
                      await new Promise((r) => setTimeout(r, 300));
                      setActionMessage(
                        "Demande validée avec vague Sweep + lien acompte envoyé.",
                      );
                    }}
                    sweep={{
                      colors: preset.sweepColors,
                      change: () =>
                        flushSync(() => {
                          setRoom("agenda");
                        }),
                    }}
                  >
                    Valider
                  </GlassActionButton>
                </div>
              </div>

              {actionMessage ? (
                <p className="text-[13px] font-medium text-ink-soft">
                  {actionMessage}
                </p>
              ) : null}
            </GlassCard>
          </>
        ) : room === "agenda" ? (
          <GlassCard
            tint={preset.cardTint}
            blur={preset.cardBlur}
            optics={preset.cardOptics}
            className="flex flex-col gap-3.5 p-5 text-ink!"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[22px] text-ink">
                Agenda du jour · Vue Glace
              </h2>
              <SemanticPill>Google + Apple iCal sync</SemanticPill>
            </div>
            {[
              {
                time: "09 h 30",
                name: "Nadia B.",
                service: "Rehaussement cils · 55 €",
                tag: "Confirmé",
              },
              {
                time: "11 h 00",
                name: "Mélanie R.",
                service: "Balayage + temps de pose libre (40 min) · 145 €",
                tag: "Acompte 45 €",
              },
              {
                time: "14 h 00",
                name: "Lucas M.",
                service: "Projet sur-mesure · 3 photos jointes · 220 €",
                tag: "Arrhes 70 €",
              },
            ].map((slot) => (
              <div
                key={slot.time}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/60 bg-paper/55 px-4 py-3"
              >
                <div>
                  <p className="text-[14.5px] font-semibold text-ink">
                    {slot.time} — {slot.name}
                  </p>
                  <p className="text-[13px] text-ink-soft">{slot.service}</p>
                </div>
                <SemanticPill>{slot.tag}</SemanticPill>
              </div>
            ))}
          </GlassCard>
        ) : (
          <GlassCard
            tint={preset.cardTint}
            blur={preset.cardBlur}
            optics={preset.cardOptics}
            className="flex flex-col gap-4 p-5 text-ink!"
          >
            <div>
              <h2 className="font-display text-[22px] text-ink">
                Modules actifs · Contrôles iOS 26
              </h2>
              <p className="text-[13.5px] text-ink-soft">
                Interrupteurs en verre liquide réfractant aux couleurs exactes
                de l’univers {preset.label}.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  id: "card-hold",
                  checked: cardHoldOn,
                  onChange: setCardHoldOn,
                  title: "Empreinte CB anti-lapin",
                  desc: "0 € débité à la réservation via Stripe Connect",
                },
                {
                  id: "sms",
                  checked: smsOn,
                  onChange: setSmsOn,
                  title: "Rappels SMS Brevo J-1",
                  desc: "50 inclus Core · 150 Signature + .ics auto",
                },
                {
                  id: "field",
                  checked: fieldModeOn,
                  onChange: setFieldModeOn,
                  title: "Mode Domicile & Tournées",
                  desc: "Secteurs CP par jour, BAN 0 € & En route",
                },
                {
                  id: "photos",
                  checked: manualPhotosOn,
                  onChange: setManualPhotosOn,
                  title: "Validation manuelle + photos",
                  desc: "0 à 4 photos privées avant blocage agenda",
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3.5 rounded-2xl border border-line/55 bg-paper/55 p-3.5"
                >
                  <GlassSwitch
                    checked={item.checked}
                    onChange={item.onChange}
                    theme={isDark ? "dark" : "light"}
                    color={preset.accentHex}
                    label=""
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink">
                      {item.title}
                    </p>
                    <p className="text-[12.5px] text-ink-soft">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
