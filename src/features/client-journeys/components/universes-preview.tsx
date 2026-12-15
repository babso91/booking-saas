"use client";

import { useState, type CSSProperties } from "react";

import { paletteFor } from "@/features/appearance/appearance";
import type { Mode, StyleId } from "@/features/appearance/palettes";
import { cssVariables, ctaColors } from "@/features/experience/engine/tokens";
import bookingStyles from "@/features/experience/site-booking.module.css";
import { universes } from "@/features/experience/studio/universes";

type MiniSiteUniverseId = keyof typeof universes;

import { ClientPackagesCard } from "./client-packages-card";
import { ClientReceiptsCard } from "./client-receipts-card";
import { GiftCardRedeemBlock } from "./gift-card-redeem-block";
import { PaymentGuaranteeBlock } from "./payment-guarantee-block";
import {
  RequestPhotosBlock,
  type SelectedClientPhoto,
} from "./request-photos-block";
import {
  TravelAddressBlock,
  type TravelAddressValue,
} from "./travel-address-block";

type PreviewSurface = "minisite" | "dashboard";

const MINISITE_UNIVERSES: Array<{ id: MiniSiteUniverseId; label: string }> = [
  { id: "mila", label: "Éditorial" },
  { id: "alma", label: "Sensoriel" },
  { id: "nail-lab", label: "Expressif" },
];

const DASHBOARD_STYLES: Array<{ id: StyleId; label: string }> = [
  { id: "classique", label: "Classique" },
  { id: "studio", label: "Studio" },
  { id: "ecrin", label: "Écrin" },
  { id: "carnet", label: "Carnet" },
];

const MODES: Array<{ id: Mode; label: string }> = [
  { id: "light", label: "Clair" },
  { id: "dark", label: "Sombre" },
];

function dashboardStyleVars(style: StyleId, mode: Mode): CSSProperties {
  const p = paletteFor(style, "atelier", mode, null);
  return {
    "--paper": p.paper,
    "--paper-raised": p.paperRaised,
    "--sand": p.sand,
    "--sand-deep": p.sandDeep,
    "--line": p.line,
    "--line-strong": p.lineStrong,
    "--ink": p.ink,
    "--ink-soft": p.inkSoft,
    "--ink-muted": p.inkMuted,
    "--accent": p.accent,
    "--accent-strong": p.accentStrong,
    "--accent-soft": p.accentSoft,
    "--signature": p.signature,
    "--on-signature": p.onSignature,
    "--success": p.success,
    "--success-soft": p.successSoft,
    "--success-strong": p.successStrong,
    "--danger": p.danger,
    "--danger-soft": p.dangerSoft,
    "--danger-strong": p.dangerStrong,
    "--warning": p.warning,
    "--warning-soft": p.warningSoft,
    "--warning-strong": p.warningStrong,
    "--shadow-rgb": p.shadowRgb,
    "--background": p.paper,
    "--foreground": p.ink,
    colorScheme: mode,
  } as CSSProperties;
}

function minisiteStyleVars(universeId: MiniSiteUniverseId): CSSProperties {
  const tokens = universes[universeId].config.tokens;
  const cta = ctaColors(tokens, tokens.palette.accent);
  return {
    ...cssVariables(tokens),
    "--booking-cta": cta.fill,
    "--booking-on-cta": cta.text,
  } as CSSProperties;
}

/**
 * Interactive multi-universe sandbox for verifying every public & Client Hub
 * block across both:
 * - the 3 real mini-site universes (`Éditorial`, `Sensoriel`, `Expressif`)
 *   rendered inside the real `.universe` container from `site-booking.module.css`, and
 * - the 4 dashboard universes (`Classique`, `Studio`, `Écrin`, `Carnet`) in light & dark.
 */
export function ClientJourneysUniversesPreview() {
  const [surface, setSurface] = useState<PreviewSurface>("minisite");
  const [universeId, setUniverseId] = useState<MiniSiteUniverseId>("mila");
  const [style, setStyle] = useState<StyleId>("classique");
  const [mode, setMode] = useState<Mode>("light");
  const [address, setAddress] = useState<TravelAddressValue>({
    address: "12 rue de la Paix, 35000 Rennes",
    postalCode: "35000",
    city: "Rennes",
    lat: 48.1113,
    lng: -1.68,
    accessNotes: "Interphone 14B, stationnement cour",
  });
  const [brief, setBrief] = useState(
    "Projet avant-bras 12 cm, trait fin noir et gris.",
  );
  const [photos, setPhotos] = useState<SelectedClientPhoto[]>([]);
  const [giftCode, setGiftCode] = useState<string | null>(null);
  const [giftApplied, setGiftApplied] = useState(0);

  const isMinisite = surface === "minisite";
  const containerStyle = isMinisite
    ? minisiteStyleVars(universeId)
    : dashboardStyleVars(style, mode);

  return (
    <div
      data-preview-surface={surface}
      data-preview-universe={isMinisite ? universeId : style}
      style={containerStyle}
      className={`${isMinisite ? `${bookingStyles.universe} ` : ""}min-h-screen bg-paper px-4 py-8 text-ink transition-colors sm:px-6`}
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
                Aperçu multi-univers Higani
              </p>
              <h1 className="font-display text-[26px] leading-tight text-ink">
                Parcours client & Espace Client
              </h1>
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Contexte">
              <button
                type="button"
                onClick={() => setSurface("minisite")}
                className={`rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  isMinisite
                    ? "bg-signature text-on-signature"
                    : "border border-line bg-paper text-ink-soft hover:bg-sand"
                }`}
              >
                Mini-site (3 univers)
              </button>
              <button
                type="button"
                onClick={() => setSurface("dashboard")}
                className={`rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  !isMinisite
                    ? "bg-signature text-on-signature"
                    : "border border-line bg-paper text-ink-soft hover:bg-sand"
                }`}
              >
                Tableau de bord (4 styles)
              </button>
            </div>
          </div>

          {isMinisite ? (
            <div className="flex flex-wrap gap-2">
              {MINISITE_UNIVERSES.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUniverseId(u.id)}
                  className={`rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                    universeId === u.id
                      ? "bg-accent-soft text-accent-strong"
                      : "border border-line bg-paper text-ink-soft hover:bg-sand"
                  }`}
                >
                  {u.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {DASHBOARD_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyle(s.id)}
                    className={`rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                      style === s.id
                        ? "bg-accent-soft text-accent-strong"
                        : "border border-line bg-paper text-ink-soft hover:bg-sand"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                      mode === m.id
                        ? "bg-signature text-on-signature"
                        : "border border-line bg-paper text-ink-soft hover:bg-sand"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </header>

        <TravelAddressBlock
          value={address}
          onChange={setAddress}
          weekday={2}
          startTimeHHMM="14:00"
          arrivalWindowMinutes={30}
          travelFeeCents={1500}
          requireAccessNotes
          zones={[
            {
              id: "z1",
              weekday: 2,
              label: "Rennes Centre & Nord",
              postalCodes: ["35000", "35700"],
            },
            {
              id: "z2",
              weekday: 4,
              label: "Rennes Sud",
              postalCodes: ["35200"],
            },
          ]}
          onSearchAddress={async (q) => [
            {
              label: `${q}, 35000 Rennes`,
              postalCode: "35000",
              city: "Rennes",
              lat: 48.1113,
              lng: -1.68,
            },
          ]}
        />

        <RequestPhotosBlock
          brief={brief}
          onBriefChange={setBrief}
          photos={photos}
          onPhotosChange={setPhotos}
          photoPrompt="Ajoutez 1 à 4 photos de référence ou de la zone concernée."
        />

        <PaymentGuaranteeBlock
          servicePriceCents={12000}
          policy={{
            mode: "arrhes",
            amountCents: null,
            percent: 30,
            cancelNoticeHours: 48,
            currency: "EUR",
          }}
          giftCardAppliedCents={giftApplied}
        />

        <GiftCardRedeemBlock
          appliedCode={giftCode}
          appliedAmountCents={giftApplied}
          onApply={async (code) => {
            setGiftCode(code);
            setGiftApplied(2000);
            return { ok: true, appliedCents: 2000 };
          }}
          onClear={() => {
            setGiftCode(null);
            setGiftApplied(0);
          }}
        />

        <ClientPackagesCard
          packages={[
            {
              id: "pkg-1",
              title: "Carnet 10 séances coaching",
              serviceName: "Séance individuelle 1 h",
              totalSessions: 10,
              remainingSessions: 6,
              expiresAt: "2027-06-30T00:00:00Z",
            },
          ]}
        />

        <ClientReceiptsCard
          receipts={[
            {
              id: "rec-1",
              number: "FAC-2026-0042",
              kind: "invoice",
              issuedAt: "2026-12-10T14:00:00Z",
              amountCents: 12000,
              currency: "EUR",
              serviceName: "Soin complet signature",
              downloadPath: "/api/client-hub/receipts?id=rec-1",
            },
            {
              id: "rec-2",
              number: "REC-2026-0089",
              kind: "deposit_receipt",
              issuedAt: "2026-12-12T09:30:00Z",
              amountCents: 3600,
              currency: "EUR",
              serviceName: "Arrhes — Projet sur-mesure",
              downloadPath: "/api/client-hub/receipts?id=rec-2",
            },
          ]}
        />
      </div>
    </div>
  );
}
