"use client";

import { useEffect, useId, useRef, useState } from "react";

import { TextAreaField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

import type { AddressSuggestion } from "../lib/ban-address";
import { evaluatePostalCodeForWeekday } from "../lib/travel-matching";
import {
  WEEKDAY_LABELS_FR,
  type PublicTravelConfigDto,
  type ServiceAddressInput,
} from "../schemas/travel";

export function AddressAutocompleteField({
  value,
  onChange,
  travelConfig,
  selectedWeekday,
  error,
  accessNotesError,
}: {
  value: Partial<ServiceAddressInput>;
  onChange: (next: Partial<ServiceAddressInput>) => void;
  travelConfig: PublicTravelConfigDto;
  /** Optional local weekday (0..6) of the chosen slot to verify tour zone fit. */
  selectedWeekday?: number;
  error?: string;
  accessNotesError?: string;
}) {
  const listId = useId();
  const [query, setQuery] = useState(value.address ?? "");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (
      trimmed.length < 3 ||
      (Boolean(value.postalCode) && trimmed === value.address)
    ) {
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await fetch(
          `/api/public/address-search?q=${encodeURIComponent(trimmed)}&limit=5`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          setSuggestions([]);
          return;
        }
        const payload = (await res.json()) as {
          data?: { suggestions?: AddressSuggestion[] };
          suggestions?: AddressSuggestion[];
        };
        setSuggestions(payload.data?.suggestions ?? payload.suggestions ?? []);
        setOpen(true);
      } catch {
        // Ignore abort/network hiccups; manual fallback remains available.
      } finally {
        setLoading(false);
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, value.address, value.postalCode]);

  function selectSuggestion(item: AddressSuggestion) {
    setQuery(item.label);
    setSuggestions([]);
    setOpen(false);
    onChange({
      ...value,
      address: item.label,
      postalCode: item.postalCode,
      city: item.city,
      lat: item.lat,
      lng: item.lng,
    });
  }

  const zoneEval =
    value.postalCode &&
    /^[0-9]{5}$/.test(value.postalCode) &&
    typeof selectedWeekday === "number"
      ? evaluatePostalCodeForWeekday(
          value.postalCode,
          selectedWeekday,
          travelConfig.zones,
        )
      : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <TextField
          label="Votre adresse"
          placeholder="Ex. 12 rue de la Paix, Rennes"
          autoComplete="street-address"
          value={query}
          error={error}
          status={loading ? "checking" : value.postalCode ? "success" : "idle"}
          hint="Sélectionnez votre adresse dans la liste pour vérifier le secteur."
          aria-expanded={open && suggestions.length > 0}
          aria-controls={listId}
          onChange={(event) => {
            const nextText = event.target.value;
            setQuery(nextText);
            if (nextText.trim().length < 3) {
              setSuggestions([]);
              setLoading(false);
              setOpen(false);
            }
            onChange({
              ...value,
              address: nextText,
              postalCode: undefined,
              city: undefined,
              lat: undefined,
              lng: undefined,
            });
          }}
        />
        {open && suggestions.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-2xl border border-line bg-paper-raised py-1.5 shadow-lg"
          >
            {suggestions.map((item) => (
              <li
                key={`${item.label}-${item.lat}-${item.lng}`}
                role="option"
                aria-selected={false}
              >
                <button
                  type="button"
                  className="flex min-h-11 w-full cursor-pointer flex-col justify-center px-4 py-2.5 text-left hover:bg-sand/60"
                  onClick={() => selectSuggestion(item)}
                >
                  <span className="text-[14.5px] font-medium text-ink">
                    {item.street}
                  </span>
                  <span className="text-[13px] text-ink-muted">
                    {item.postalCode} {item.city}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {zoneEval && zoneEval.allowed && zoneEval.reason === "matched_zone" ? (
        <Notice tone="success">
          Secteur couvert ce jour ({zoneEval.zoneLabel}).
        </Notice>
      ) : null}

      {zoneEval && !zoneEval.allowed ? (
        <Notice tone="warning" title="Secteur non desservi ce jour-là">
          {zoneEval.allowedWeekdays.length > 0 ? (
            <>
              Pour le code postal <strong>{value.postalCode}</strong>,
              choisissez un créneau un{" "}
              <strong>
                {zoneEval.allowedWeekdays
                  .map((day) => WEEKDAY_LABELS_FR[day]?.toLowerCase())
                  .filter(Boolean)
                  .join(", ")}
              </strong>
              .
            </>
          ) : (
            <>
              Ce code postal n’est pas couvert par les secteurs de tournée
              configurés.
            </>
          )}
        </Notice>
      ) : null}

      <TextAreaField
        label="Consignes d’accès"
        optional={!travelConfig.requireAccessNotes}
        placeholder="Digicode, étage, interphone ou stationnement…"
        error={accessNotesError}
        maxLength={500}
        value={value.accessNotes ?? ""}
        onChange={(event) =>
          onChange({ ...value, accessNotes: event.target.value })
        }
      />
    </div>
  );
}
