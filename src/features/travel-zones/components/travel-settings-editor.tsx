"use client";

import Link from "next/link";
import { useMemo, useState, type KeyboardEvent } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { CheckIcon, CloseIcon, PinIcon, PlusIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientWords } from "@/features/experience/studio/wording";
import {
  setAllServicesMobileAction,
  setServiceMobileAction,
} from "@/features/services/actions/services";
import { cn } from "@/lib/cn";

import { saveTravelSettingsAction } from "../actions/travel";
import {
  ARRIVAL_WINDOW_OPTIONS,
  WEEKDAY_LABELS_FR,
  type ArrivalWindowMinutes,
  type BusinessTravelSettingsDto,
} from "../schemas/travel";

export type TravelServiceItem = {
  id: string;
  name: string;
  active: boolean;
  isMobile: boolean;
};

export type ReceptionMode = "local" | "mobile" | "both";

type ZoneDraft = {
  key: string;
  weekday: number;
  label: string;
  postalCodes: string[];
  codeInput: string;
};

const DISPLAY_WEEKDAYS = [
  { value: 1, short: "Lun" },
  { value: 2, short: "Mar" },
  { value: 3, short: "Mer" },
  { value: 4, short: "Jeu" },
  { value: 5, short: "Ven" },
  { value: 6, short: "Sam" },
  { value: 0, short: "Dim" },
] as const;

const POSTAL_PATTERN = /^\d{2,5}$/;
const TRAVEL_BUFFER_OPTIONS = [0, 10, 15, 20, 30, 45, 60] as const;

function initialModeOf(
  settings: BusinessTravelSettingsDto,
  services: TravelServiceItem[],
): ReceptionMode {
  if (!settings.enabled) return "local";
  if (services.length > 0 && services.every((service) => service.isMobile)) {
    return "mobile";
  }
  return services.length === 0 ? "mobile" : "both";
}

function defaultZoneLabel(weekday: number, postalCodes: string[], idx: number) {
  const day = WEEKDAY_LABELS_FR[weekday] ?? "Secteur";
  if (postalCodes[0]) return `${day} · ${postalCodes[0]}`;
  return `${day} · Secteur ${idx + 1}`;
}

export function TravelSettingsEditor({
  initialSettings,
  initialServices = [],
}: {
  initialSettings: BusinessTravelSettingsDto;
  initialServices?: TravelServiceItem[];
}) {
  const words = useClientWords();
  const [services, setServices] =
    useState<TravelServiceItem[]>(initialServices);
  const [mode, setMode] = useState<ReceptionMode>(() =>
    initialModeOf(initialSettings, initialServices),
  );
  const [travelBufferMinutes, setTravelBufferMinutes] = useState<number>(
    initialSettings.travelBufferMinutes,
  );
  const [arrivalWindowMinutes, setArrivalWindowMinutes] =
    useState<ArrivalWindowMinutes>(initialSettings.arrivalWindowMinutes);
  const [travelFeeEuros, setTravelFeeEuros] = useState(
    (initialSettings.travelFeeCents / 100).toFixed(
      initialSettings.travelFeeCents % 100 === 0 ? 0 : 2,
    ),
  );
  const [requireAccessNotes, setRequireAccessNotes] = useState(
    initialSettings.requireAccessNotes,
  );
  const [enRouteEtaMinutes, setEnRouteEtaMinutes] = useState(
    String(initialSettings.enRouteEtaMinutes),
  );
  const [zones, setZones] = useState<ZoneDraft[]>(() =>
    initialSettings.zones.map((zone, idx) => ({
      key: zone.id || `zone-${idx}`,
      weekday: zone.weekday,
      label: zone.label,
      postalCodes: zone.postalCodes,
      codeInput: "",
    })),
  );

  const [saveState, setSaveState] = useState<ButtonState>("idle");
  const [togglingServiceId, setTogglingServiceId] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<UiError | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const isTravelActive = mode !== "local";
  const mobileCount = useMemo(
    () => services.filter((service) => service.isMobile).length,
    [services],
  );

  function markDirty() {
    setSaveState("idle");
    setLocalError(null);
    setError(null);
  }

  function addZone(weekday = 1) {
    markDirty();
    setZones((prev) => [
      ...prev,
      {
        key: `draft-${Date.now()}-${prev.length}`,
        weekday,
        label: "",
        postalCodes: [],
        codeInput: "",
      },
    ]);
  }

  function removeZone(key: string) {
    markDirty();
    setZones((prev) => prev.filter((zone) => zone.key !== key));
  }

  function updateZone(key: string, patch: Partial<Omit<ZoneDraft, "key">>) {
    markDirty();
    setZones((prev) =>
      prev.map((zone) => (zone.key === key ? { ...zone, ...patch } : zone)),
    );
  }

  function commitPostalTokens(zone: ZoneDraft, raw: string) {
    const tokens = raw
      .split(/[\s,;]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const valid: string[] = [];
    const invalid: string[] = [];
    for (const token of tokens) {
      if (POSTAL_PATTERN.test(token)) valid.push(token);
      else invalid.push(token);
    }

    if (invalid.length > 0) {
      setLocalError(
        `« ${invalid[0]} » n’est pas un code postal valide (2 à 5 chiffres, ex. 75011 ou 75).`,
      );
      return;
    }

    const merged = Array.from(new Set([...zone.postalCodes, ...valid])).slice(
      0,
      50,
    );
    updateZone(zone.key, { postalCodes: merged, codeInput: "" });
  }

  function removePostalCode(zone: ZoneDraft, code: string) {
    updateZone(zone.key, {
      postalCodes: zone.postalCodes.filter((item) => item !== code),
    });
  }

  function handleCodeKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    zone: ZoneDraft,
  ) {
    if (event.key === "Enter" || event.key === "," || event.key === " ") {
      event.preventDefault();
      commitPostalTokens(zone, zone.codeInput);
    } else if (
      event.key === "Backspace" &&
      zone.codeInput === "" &&
      zone.postalCodes.length > 0
    ) {
      removePostalCode(zone, zone.postalCodes[zone.postalCodes.length - 1]!);
    }
  }

  async function toggleServiceMobile(service: TravelServiceItem) {
    if (togglingServiceId) return;
    setTogglingServiceId(service.id);
    setLocalError(null);
    setError(null);

    const next = !service.isMobile;
    const res = await callAction(() =>
      setServiceMobileAction({ serviceId: service.id, isMobile: next }),
    );
    setTogglingServiceId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setServices((prev) =>
      prev.map((item) =>
        item.id === service.id ? { ...item, isMobile: next } : item,
      ),
    );
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLocalError(null);

    const parsedFee = Number.parseFloat(travelFeeEuros.replace(",", "."));
    if (Number.isNaN(parsedFee) || parsedFee < 0 || parsedFee > 1000) {
      setLocalError(
        "Les frais de déplacement doivent être compris entre 0 € et 1 000 €.",
      );
      return;
    }

    const parsedEta = Number.parseInt(enRouteEtaMinutes, 10);
    if (Number.isNaN(parsedEta) || parsedEta < 5 || parsedEta > 90) {
      setLocalError(
        "Indique un délai moyen entre 5 et 90 minutes pour ton message « En route ».",
      );
      return;
    }

    const seenLabels = new Set<string>();
    const preparedZones = zones.map((zone, idx) => {
      const pending = zone.codeInput
        .split(/[\s,;]+/)
        .map((part) => part.trim())
        .filter((part) => POSTAL_PATTERN.test(part));
      const postalCodes = Array.from(
        new Set([...zone.postalCodes, ...pending]),
      );
      const baseLabel =
        zone.label.trim() || defaultZoneLabel(zone.weekday, postalCodes, idx);
      let label = baseLabel;
      let suffix = 2;
      while (seenLabels.has(`${zone.weekday}:${label.toLowerCase()}`)) {
        label = `${baseLabel} (${suffix})`;
        suffix += 1;
      }
      seenLabels.add(`${zone.weekday}:${label.toLowerCase()}`);

      return {
        weekday: zone.weekday,
        label,
        postalCodes,
      };
    });

    if (
      isTravelActive &&
      preparedZones.some((zone) => zone.postalCodes.length === 0)
    ) {
      setLocalError(
        "Ajoute au moins un code postal dans chaque tournée (ou supprime les lignes vides).",
      );
      return;
    }

    setSaveState("loading");
    const result = await callAction(() =>
      saveTravelSettingsAction({
        enabled: isTravelActive,
        travelBufferMinutes,
        arrivalWindowMinutes,
        travelFeeCents: Math.round(parsedFee * 100),
        requireAccessNotes,
        enRouteEtaMinutes: parsedEta,
        zones: isTravelActive ? preparedZones : [],
      }),
    );

    if (!result.ok) {
      setSaveState("idle");
      setError(result.error);
      return;
    }

    if (mode === "mobile" && services.some((service) => !service.isMobile)) {
      const bulkRes = await callAction(() =>
        setAllServicesMobileAction({ isMobile: true }),
      );
      if (!bulkRes.ok) {
        setSaveState("idle");
        setError(bulkRes.error);
        return;
      }
      setServices((prev) => prev.map((item) => ({ ...item, isMobile: true })));
    }

    setZones(
      result.data.zones.map((zone, idx) => ({
        key: zone.id || `saved-${idx}`,
        weekday: zone.weekday,
        label: zone.label,
        postalCodes: zone.postalCodes,
        codeInput: "",
      })),
    );
    setSaveState("success");
  }

  const modeOptions: {
    id: ReceptionMode;
    title: string;
    description: string;
  }[] = [
    {
      id: "local",
      title: "À mon local",
      description: `Tes ${words.clients} viennent te retrouver au salon ou à ton espace.`,
    },
    {
      id: "mobile",
      title: "À domicile",
      description: `Tu te déplaces chez tes ${words.clients} pour toutes tes prestations.`,
    },
    {
      id: "both",
      title: "Les deux",
      description:
        "Tu reçois au local et tu choisis les prestations proposées à domicile.",
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 pb-24 sm:px-6 sm:py-8">
      <header className="flex flex-col gap-2">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Lieu de réception
        </p>
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">
          Où reçois-tu tes {words.clients} ?
        </h1>
        <p className="text-[15px] leading-relaxed text-ink-soft">
          Choisis comment tu travailles. Si tu te déplaces, tu peux organiser
          tes jours par secteur, tes frais de déplacement et ta fenêtre
          d’arrivée.
        </p>
      </header>

      <form onSubmit={handleSave} className="flex flex-col gap-6">
        <section
          aria-label="Lieu de réception"
          role="radiogroup"
          className="grid gap-3"
        >
          {modeOptions.map((option) => {
            const selected = mode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  markDirty();
                  setMode(option.id);
                }}
                className={cn(
                  "flex min-h-16 w-full cursor-pointer items-start justify-between gap-3 rounded-3xl border px-4 py-4 text-left transition-colors sm:px-5",
                  selected
                    ? "border-accent bg-accent-soft/60 text-ink"
                    : "border-line bg-paper-raised text-ink hover:border-line-strong",
                )}
              >
                <span className="flex flex-col gap-0.5">
                  <span className="text-[16px] font-semibold">
                    {option.title}
                  </span>
                  <span className="text-[13.5px] leading-snug text-ink-soft">
                    {option.description}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border",
                    selected
                      ? "border-accent bg-accent text-paper-raised"
                      : "border-line-strong bg-paper",
                  )}
                >
                  {selected ? <CheckIcon size={14} /> : null}
                </span>
              </button>
            );
          })}
        </section>

        {mode === "both" ? (
          <section className="flex flex-col gap-3 rounded-3xl border border-line bg-paper-raised p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[16px] font-semibold text-ink">
                  Prestations proposées à domicile
                </h2>
                <p className="text-[13.5px] text-ink-soft">
                  Active l’interrupteur sur les prestations où tu te déplaces (
                  {mobileCount} sur {services.length}).
                </p>
              </div>
              <Link
                href="/app/services"
                className="inline-flex min-h-11 items-center text-[13.5px] font-semibold text-accent underline underline-offset-4"
              >
                Voir mes prestations
              </Link>
            </div>

            {services.length === 0 ? (
              <p className="rounded-2xl bg-paper px-4 py-3 text-[14px] text-ink-soft">
                Tu n’as pas encore de prestation. Ajoute-en dans{" "}
                <Link href="/app/services" className="font-semibold underline">
                  Prestations
                </Link>{" "}
                pour choisir celles qui se font à domicile.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {services.map((service) => (
                  <li
                    key={service.id}
                    className="flex min-h-14 items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium text-ink">
                        {service.name}
                      </p>
                      {!service.active ? (
                        <p className="text-[12.5px] text-ink-muted">
                          Prestation désactivée
                        </p>
                      ) : null}
                    </div>
                    <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-[13px] text-ink-soft">
                      <span>À domicile</span>
                      <Switch
                        checked={service.isMobile}
                        disabled={togglingServiceId === service.id}
                        onChange={() => void toggleServiceMobile(service)}
                        aria-label={`À domicile pour ${service.name}`}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {isTravelActive ? (
          <>
            <section className="flex flex-col gap-4 rounded-3xl border border-line bg-paper-raised p-4 sm:p-5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[16px] font-semibold text-ink">
                  Conditions de déplacement
                </h2>
                <p className="text-[13.5px] text-ink-soft">
                  Indique ce que tes {words.clients} doivent savoir avant de
                  réserver.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Frais de déplacement (€)"
                  inputMode="decimal"
                  value={travelFeeEuros}
                  onChange={(e) => {
                    markDirty();
                    setTravelFeeEuros(e.target.value);
                  }}
                  hint="0 € si le déplacement est inclus dans tes tarifs."
                />
                <SelectField
                  label="Temps de trajet après un rendez-vous"
                  value={String(travelBufferMinutes)}
                  onChange={(e) => {
                    markDirty();
                    setTravelBufferMinutes(Number(e.target.value));
                  }}
                  hint="Temps libre gardé automatiquement sur ton agenda après une prestation à domicile."
                >
                  {Array.from(
                    new Set([...TRAVEL_BUFFER_OPTIONS, travelBufferMinutes]),
                  )
                    .sort((a, b) => a - b)
                    .map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {minutes === 0
                          ? "Aucun temps ajouté"
                          : `${minutes} min`}
                      </option>
                    ))}
                </SelectField>
                <SelectField
                  label="Fenêtre d’arrivée"
                  value={String(arrivalWindowMinutes)}
                  onChange={(e) => {
                    markDirty();
                    setArrivalWindowMinutes(
                      Number(e.target.value) as ArrivalWindowMinutes,
                    );
                  }}
                  hint="Ex. 14h00 – 14h30 pour garder une marge sur la route."
                >
                  {ARRIVAL_WINDOW_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 0 ? "Heure fixe (précise)" : `± ${opt} min`}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Délai moyen du message « En route » (min)"
                  inputMode="numeric"
                  value={enRouteEtaMinutes}
                  onChange={(e) => {
                    markDirty();
                    setEnRouteEtaMinutes(e.target.value);
                  }}
                  hint={`Pré-rempli quand tu préviens ${words.client === "cliente" ? "ta cliente" : "ton client"} avant de partir.`}
                />
              </div>

              <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t border-line pt-4">
                <div>
                  <p className="text-[15px] font-medium text-ink">
                    Demander les consignes d’accès
                  </p>
                  <p className="text-[13.5px] text-ink-soft">
                    Digicode, étage, interphone ou stationnement à la
                    réservation.
                  </p>
                </div>
                <Switch
                  checked={requireAccessNotes}
                  onChange={(e) => {
                    markDirty();
                    setRequireAccessNotes(e.target.checked);
                  }}
                  aria-label="Demander les consignes d’accès"
                />
              </label>
            </section>

            <section className="flex flex-col gap-4 rounded-3xl border border-line bg-paper-raised p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-[16px] font-semibold text-ink">
                    Tes secteurs par jour
                  </h2>
                  <p className="text-[13.5px] text-ink-soft">
                    Optionnel : regroupe tes déplacements par jour pour éviter
                    les allers-retours. Sans secteur défini, toutes les adresses
                    sont acceptées.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  icon={<PlusIcon size={16} />}
                  onClick={() => addZone(1)}
                >
                  Ajouter un jour
                </Button>
              </div>

              {zones.length === 0 ? (
                <div className="flex items-start gap-3 rounded-2xl border border-dashed border-line-strong bg-paper px-4 py-4">
                  <PinIcon
                    size={18}
                    className="mt-0.5 shrink-0 text-ink-muted"
                  />
                  <p className="text-[14px] leading-relaxed text-ink-soft">
                    Aucun secteur restreint : tu acceptes les rendez-vous à
                    domicile quel que soit le code postal.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {zones.map((zone, idx) => (
                    <div
                      key={zone.key}
                      className="flex flex-col gap-4 rounded-2xl border border-line bg-paper p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-ink-soft">
                          Tournée {idx + 1} ·{" "}
                          {WEEKDAY_LABELS_FR[zone.weekday] ?? ""}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="md"
                          onClick={() => removeZone(zone.key)}
                        >
                          Supprimer
                        </Button>
                      </div>

                      <div className="flex flex-col gap-2">
                        <span className="text-[14px] font-medium text-ink">
                          Jour de passage
                        </span>
                        <div
                          role="group"
                          aria-label={`Jour de passage tournée ${idx + 1}`}
                          className="flex flex-wrap gap-2"
                        >
                          {DISPLAY_WEEKDAYS.map((day) => {
                            const active = zone.weekday === day.value;
                            return (
                              <button
                                key={day.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  updateZone(zone.key, { weekday: day.value })
                                }
                                className={cn(
                                  "flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center rounded-xl border px-2 text-[13.5px] font-semibold transition-colors",
                                  active
                                    ? "border-accent bg-accent text-paper-raised"
                                    : "border-line bg-paper-raised text-ink-soft hover:border-line-strong hover:text-ink",
                                )}
                              >
                                {day.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <label
                          htmlFor={`cp-input-${zone.key}`}
                          className="text-[14px] font-medium text-ink"
                        >
                          Codes postaux couverts
                        </label>
                        {zone.postalCodes.length > 0 ? (
                          <ul
                            aria-label={`Codes postaux tournée ${idx + 1}`}
                            className="flex flex-wrap gap-2"
                          >
                            {zone.postalCodes.map((code) => (
                              <li key={code}>
                                <button
                                  type="button"
                                  onClick={() => removePostalCode(zone, code)}
                                  aria-label={`Retirer le code postal ${code}`}
                                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3.5 text-[14px] font-semibold text-accent-strong transition-colors hover:border-accent"
                                >
                                  <span>{code}</span>
                                  <CloseIcon size={14} />
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        <div className="flex gap-2">
                          <input
                            id={`cp-input-${zone.key}`}
                            type="text"
                            inputMode="numeric"
                            placeholder="Ex. 75011 ou 75"
                            value={zone.codeInput}
                            onChange={(e) => {
                              setLocalError(null);
                              updateZone(zone.key, {
                                codeInput: e.target.value,
                              });
                            }}
                            onKeyDown={(e) => handleCodeKeyDown(e, zone)}
                            className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-paper-raised px-3.5 text-[16px] text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:outline-none"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={() =>
                              commitPostalTokens(zone, zone.codeInput)
                            }
                          >
                            Ajouter
                          </Button>
                        </div>
                        <p className="text-[12.5px] text-ink-muted">
                          Tape un code postal complet (ex. 69003) ou un début de
                          département (ex. 69), puis appuie sur Ajouter ou
                          Entrée.
                        </p>
                      </div>

                      <TextField
                        label="Nom du secteur (facultatif)"
                        placeholder="Ex. Centre-ville, Rive gauche"
                        value={zone.label}
                        onChange={(e) =>
                          updateZone(zone.key, { label: e.target.value })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}

        {localError ? <Notice tone="error">{localError}</Notice> : null}
        {error ? (
          <Notice tone="error">
            Impossible d’enregistrer tes réglages de déplacement pour le moment.
            Réessaie dans un instant.
          </Notice>
        ) : null}
        {saveState === "success" ? (
          <Notice tone="success">
            Tes préférences de déplacement sont enregistrées.
          </Notice>
        ) : null}

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            state={saveState}
            loadingLabel="Enregistrement…"
            successLabel="Enregistré"
          >
            Enregistrer
          </Button>
        </div>
      </form>
    </div>
  );
}
