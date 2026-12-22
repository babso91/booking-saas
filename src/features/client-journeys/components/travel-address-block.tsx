"use client";

import { useState } from "react";

import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

import {
  checkPostalCodeForWeekday,
  formatClientArrivalWindow,
  formatEuroCents,
  type PublicAddressSuggestion,
  type PublicTravelZone,
} from "../model";

const WEEKDAY_NAMES = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];

export type TravelAddressValue = {
  address: string;
  postalCode: string;
  city: string;
  lat: number | null;
  lng: number | null;
  accessNotes: string;
};

export type TravelAddressBlockProps = {
  value: TravelAddressValue;
  onChange: (next: TravelAddressValue) => void;
  weekday: number;
  startTimeHHMM?: string;
  arrivalWindowMinutes?: number;
  travelFeeCents?: number;
  requireAccessNotes?: boolean;
  zones?: PublicTravelZone[];
  /** Optional custom search function (defaults to GET /api/public/address-search). */
  onSearchAddress?: (query: string) => Promise<PublicAddressSuggestion[]>;
};

async function defaultAddressSearch(
  query: string,
): Promise<PublicAddressSuggestion[]> {
  const res = await fetch(
    `/api/public/address-search?q=${encodeURIComponent(query)}&limit=5`,
  );
  if (!res.ok) return [];
  const body = (await res.json()) as {
    data?: { suggestions?: PublicAddressSuggestion[] };
    suggestions?: PublicAddressSuggestion[];
  };
  const list = body.data?.suggestions ?? body.suggestions;
  return Array.isArray(list) ? list : [];
}

/**
 * Public booking block for mobile / home-visit services (#186).
 * Strictly uses Higani semantic theme tokens so it adapts seamlessly to
 * Éditorial, Sensoriel, Expressif and all 4 dashboard preview universes.
 */
export function TravelAddressBlock({
  value,
  onChange,
  weekday,
  startTimeHHMM,
  arrivalWindowMinutes = 0,
  travelFeeCents = 0,
  requireAccessNotes = false,
  zones = [],
  onSearchAddress = defaultAddressSearch,
}: TravelAddressBlockProps) {
  const [suggestions, setSuggestions] = useState<PublicAddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);

  const zoneCheck = checkPostalCodeForWeekday(value.postalCode, weekday, zones);

  async function handleAddressInput(nextAddress: string) {
    onChange({ ...value, address: nextAddress });
    if (nextAddress.trim().length < 4) {
      setSuggestions([]);
      return;
    }
    setSearching(true);
    try {
      const results = await onSearchAddress(nextAddress.trim());
      setSuggestions(results);
    } catch {
      setSuggestions([]);
    } finally {
      setSearching(false);
    }
  }

  function pickSuggestion(item: PublicAddressSuggestion) {
    onChange({
      ...value,
      address: item.label,
      postalCode: item.postalCode,
      city: item.city,
      lat: item.lat,
      lng: item.lng,
    });
    setSuggestions([]);
  }

  return (
    <section
      aria-label="Adresse d’intervention"
      className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-raised p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.12em] text-accent uppercase">
            Intervention à domicile
          </p>
          <p className="text-[14px] text-ink-soft">
            Indiquez le lieu exact du rendez-vous.
          </p>
        </div>
        {travelFeeCents > 0 ? (
          <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2.5 text-[12px] font-semibold text-accent-strong">
            Déplacement +{formatEuroCents(travelFeeCents)}
          </span>
        ) : null}
      </div>

      {arrivalWindowMinutes > 0 && startTimeHHMM ? (
        <div className="rounded-xl border border-line bg-paper px-3 py-2 text-[13.5px] text-ink-soft">
          Fenêtre d’arrivée prévue :{" "}
          <strong className="font-semibold text-ink">
            {formatClientArrivalWindow(startTimeHHMM, arrivalWindowMinutes)}
          </strong>
        </div>
      ) : null}

      <div className="relative flex flex-col gap-3">
        <TextField
          label="Adresse d’intervention"
          name="serviceAddress"
          placeholder="Ex. 12 rue de la Paix, 35000 Rennes"
          value={value.address}
          onChange={(e) => void handleAddressInput(e.target.value)}
          required
        />

        {searching ? (
          <p className="text-[12.5px] text-ink-muted">Recherche d’adresse…</p>
        ) : null}

        {suggestions.length > 0 ? (
          <ul
            role="listbox"
            aria-label="Suggestions d’adresses"
            className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line-strong bg-paper shadow-sm"
          >
            {suggestions.map((item) => (
              <li key={`${item.label}-${item.postalCode}`}>
                <button
                  type="button"
                  onClick={() => pickSuggestion(item)}
                  className="flex w-full cursor-pointer flex-col items-start gap-0.5 px-3.5 py-2.5 text-left transition-colors hover:bg-sand"
                >
                  <span className="text-[14px] font-medium text-ink">
                    {item.label}
                  </span>
                  <span className="text-[12px] text-ink-muted">
                    {item.postalCode} {item.city}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Code postal"
            name="servicePostalCode"
            placeholder="35000"
            value={value.postalCode}
            onChange={(e) =>
              onChange({ ...value, postalCode: e.target.value.slice(0, 5) })
            }
            required
          />
          <TextField
            label="Ville"
            name="serviceCity"
            placeholder="Rennes"
            value={value.city}
            onChange={(e) => onChange({ ...value, city: e.target.value })}
            required
          />
        </div>

        {value.postalCode.trim().length === 5 && zones.length > 0 ? (
          zoneCheck.covered ? (
            <Notice tone="success" title="Secteur couvert ce jour">
              {zoneCheck.matchedLabel
                ? `Votre adresse correspond à la tournée « ${zoneCheck.matchedLabel} ».`
                : "Votre secteur est bien desservi sur ce créneau."}
            </Notice>
          ) : (
            <Notice tone="warning" title="Hors tournée ce jour-là">
              {zoneCheck.suggestedWeekdays.length > 0
                ? `Ce code postal est desservi le ${zoneCheck.suggestedWeekdays
                    .map((d) => WEEKDAY_NAMES[d] ?? "")
                    .filter(Boolean)
                    .join(", ")}. Choisissez un créneau sur l’un de ces jours.`
                : "Ce code postal n’est pas dans la tournée prévue ce jour-là."}
            </Notice>
          )
        ) : null}

        <TextField
          label={
            requireAccessNotes
              ? "Infos d’accès (obligatoire)"
              : "Infos d’accès (optionnel)"
          }
          name="accessNotes"
          placeholder="Digicode, étage, stationnement, prise électrique…"
          value={value.accessNotes}
          onChange={(e) => onChange({ ...value, accessNotes: e.target.value })}
          required={requireAccessNotes}
        />
      </div>
    </section>
  );
}
