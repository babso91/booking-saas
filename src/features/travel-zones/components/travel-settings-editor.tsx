"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";

import { saveTravelSettingsAction } from "../actions/travel";
import { parsePostalCodeList } from "../lib/travel-matching";
import {
  ARRIVAL_WINDOW_OPTIONS,
  WEEKDAY_LABELS_FR,
  type ArrivalWindowMinutes,
  type BusinessTravelSettingsDto,
} from "../schemas/travel";

type ZoneDraft = {
  key: string;
  weekday: number;
  label: string;
  postalCodesText: string;
};

const DISPLAY_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export function TravelSettingsEditor({
  initialSettings,
}: {
  initialSettings: BusinessTravelSettingsDto;
}) {
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [travelBufferMinutes, setTravelBufferMinutes] = useState(
    String(initialSettings.travelBufferMinutes),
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
      postalCodesText: zone.postalCodes.join(", "),
    })),
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<UiError | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  function addZone(weekday = 1) {
    setSavedNotice(false);
    setZones((prev) => [
      ...prev,
      {
        key: `draft-${Date.now()}-${prev.length}`,
        weekday,
        label: "",
        postalCodesText: "",
      },
    ]);
  }

  function removeZone(key: string) {
    setSavedNotice(false);
    setZones((prev) => prev.filter((z) => z.key !== key));
  }

  function updateZone(key: string, patch: Partial<Omit<ZoneDraft, "key">>) {
    setSavedNotice(false);
    setZones((prev) =>
      prev.map((z) => (z.key === key ? { ...z, ...patch } : z)),
    );
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLocalError(null);
    setSavedNotice(false);

    const parsedBuffer = Number.parseInt(travelBufferMinutes, 10);
    if (Number.isNaN(parsedBuffer) || parsedBuffer < 0 || parsedBuffer > 180) {
      setLocalError("Le temps de trajet tampon doit être entre 0 et 180 min.");
      return;
    }

    const parsedFee = Number.parseFloat(travelFeeEuros.replace(",", "."));
    if (Number.isNaN(parsedFee) || parsedFee < 0 || parsedFee > 1000) {
      setLocalError(
        "Les frais de déplacement doivent être entre 0 € et 1 000 €.",
      );
      return;
    }

    const parsedEta = Number.parseInt(enRouteEtaMinutes, 10);
    if (Number.isNaN(parsedEta) || parsedEta < 5 || parsedEta > 90) {
      setLocalError("Le délai « En route » doit être entre 5 et 90 min.");
      return;
    }

    const preparedZones = zones.map((z) => ({
      weekday: z.weekday,
      label: z.label.trim(),
      postalCodes: parsePostalCodeList(z.postalCodesText),
    }));

    setSaving(true);
    const res = await callAction(() =>
      saveTravelSettingsAction({
        enabled,
        travelBufferMinutes: parsedBuffer,
        arrivalWindowMinutes,
        travelFeeCents: Math.round(parsedFee * 100),
        requireAccessNotes,
        enRouteEtaMinutes: parsedEta,
        zones: preparedZones,
      }),
    );
    setSaving(false);

    if (res.ok) {
      setSavedNotice(true);
    } else {
      setError(res.error);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Réglages · Terrain & Domicile
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Déplacements & tournées
        </h1>
        <p className="text-[15px] text-ink-soft">
          Activez ce mode si vous intervenez chez vos clients (domicile,
          chantier, camion aménagé, événement). L’autocomplétion d’adresse
          française et les messages 1-tap fonctionnent à 0 € de frais externes.
        </p>
      </header>

      <form onSubmit={handleSave} className="flex flex-col gap-6">
        <section className="flex items-start justify-between gap-4 rounded-2xl border border-line bg-paper-raised p-5">
          <div className="flex flex-col gap-1">
            <p className="text-[16px] font-semibold text-ink">
              Interventions à domicile / sur site
            </p>
            <p className="text-[14px] text-ink-soft">
              Demande l’adresse d’intervention lors de la réservation en ligne
              et active la vérification par secteur géographique.
            </p>
          </div>
          <Switch
            aria-label="Activer les interventions à domicile"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked);
              setSavedNotice(false);
            }}
          />
        </section>

        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-paper-raised p-5 sm:grid-cols-2">
          <TextField
            label="Temps de trajet tampon (min)"
            type="number"
            min={0}
            max={180}
            value={travelBufferMinutes}
            onChange={(e) => {
              setTravelBufferMinutes(e.target.value);
              setSavedNotice(false);
            }}
            hint="Temps automatiquement réservé après chaque intervention."
          />

          <SelectField
            label="Fenêtre horaire d’arrivée"
            value={String(arrivalWindowMinutes)}
            onChange={(e) => {
              setArrivalWindowMinutes(
                Number(e.target.value) as ArrivalWindowMinutes,
              );
              setSavedNotice(false);
            }}
            hint="Ex. 30 min affiche « entre 14h00 et 14h30 »."
          >
            {ARRIVAL_WINDOW_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 0
                  ? "Heure exacte (pas de fenêtre)"
                  : `Fenêtre de ${opt} min`}
              </option>
            ))}
          </SelectField>

          <TextField
            label="Frais de déplacement fixes (€)"
            type="text"
            inputMode="decimal"
            value={travelFeeEuros}
            onChange={(e) => {
              setTravelFeeEuros(e.target.value);
              setSavedNotice(false);
            }}
            hint="0 € si inclus dans vos tarifs."
          />

          <TextField
            label="Délai par défaut « Je suis en route » (min)"
            type="number"
            min={5}
            max={90}
            value={enRouteEtaMinutes}
            onChange={(e) => {
              setEnRouteEtaMinutes(e.target.value);
              setSavedNotice(false);
            }}
            hint="Utilisé dans votre message 1-tap WhatsApp / SMS."
          />

          <div className="sm:col-span-2 flex items-center justify-between gap-4 border-t border-line pt-4">
            <div>
              <p className="text-[15px] font-medium text-ink">
                Exiger les consignes d’accès
              </p>
              <p className="text-[13.5px] text-ink-muted">
                Digicode, étage, stationnement camion, accès eau/électricité…
              </p>
            </div>
            <Switch
              aria-label="Exiger les consignes d’accès"
              checked={requireAccessNotes}
              onChange={(e) => {
                setRequireAccessNotes(e.target.checked);
                setSavedNotice(false);
              }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-ink">
                Secteurs géographiques par jour (tournées)
              </h2>
              <p className="text-[13.5px] text-ink-soft">
                Un jour sans secteur configuré reste ouvert à tous les codes
                postaux. Utilisez des codes à 5 chiffres (ex. 35700) ou des
                préfixes département/secteur (ex. 35, 750).
              </p>
            </div>
            <Button variant="secondary" size="md" onClick={() => addZone(1)}>
              + Ajouter un secteur
            </Button>
          </div>

          {zones.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-4 text-[14px] text-ink-muted">
              Aucun secteur restreint configuré : tous les codes postaux peuvent
              réserver chaque jour ouvert.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {zones.map((zone) => (
                <div
                  key={zone.key}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-paper p-4 sm:grid-cols-12"
                >
                  <div className="sm:col-span-3">
                    <SelectField
                      label="Jour"
                      value={String(zone.weekday)}
                      onChange={(e) =>
                        updateZone(zone.key, {
                          weekday: Number(e.target.value),
                        })
                      }
                    >
                      {DISPLAY_WEEKDAYS.map((day) => (
                        <option key={day} value={day}>
                          {WEEKDAY_LABELS_FR[day]}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="sm:col-span-4">
                    <TextField
                      label="Nom du secteur"
                      placeholder="Ex. Rennes Nord"
                      maxLength={80}
                      value={zone.label}
                      onChange={(e) =>
                        updateZone(zone.key, { label: e.target.value })
                      }
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <TextField
                      label="Codes postaux"
                      placeholder="35000, 35700, 35830"
                      value={zone.postalCodesText}
                      onChange={(e) =>
                        updateZone(zone.key, {
                          postalCodesText: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="flex items-end sm:col-span-1">
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => removeZone(zone.key)}
                      aria-label={`Supprimer le secteur ${zone.label || "sans nom"}`}
                    >
                      <span className="text-danger">×</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {localError ? <Notice tone="error">{localError}</Notice> : null}
        {error ? (
          <Notice tone="error" title="Enregistrement impossible">
            {error.code === "validation_error"
              ? Object.values(error.fieldErrors ?? {})
                  .flat()
                  .join(" ") || "Vérifiez les champs saisis."
              : error.code === "network"
                ? "Connexion interrompue. Réessayez dans un instant."
                : "Une erreur est survenue lors de l’enregistrement."}
          </Notice>
        ) : null}
        {savedNotice ? (
          <Notice tone="success" title="Réglages enregistrés">
            Vos paramètres de déplacement et vos secteurs de tournée sont
            actifs.
          </Notice>
        ) : null}

        <div className="flex justify-end">
          <Button
            type="submit"
            size="lg"
            state={saving ? "loading" : "idle"}
            loadingLabel="Enregistrement…"
          >
            Enregistrer les réglages
          </Button>
        </div>
      </form>
    </div>
  );
}
