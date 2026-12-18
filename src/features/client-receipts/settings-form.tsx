"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { saveReceiptSettings } from "./save-settings";
import type { ReceiptSettings } from "./settings";

export function ReceiptSettingsForm({
  initial,
  clientId,
  membershipId,
}: {
  initial: ReceiptSettings;
  clientId?: string;
  membershipId: string;
}) {
  const [saved, setSaved] = useState(initial);
  const [active, setActive] = useState(initial.enabled);
  const [rate, setRate] = useState(String(initial.vatRateBps ?? ""));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const showProfile = Boolean(clientId) || active;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const profile = {
      verified: data.has("verified"),
      name: field("name"),
      address: field("address"),
    };
    const change = clientId
      ? { mode: "buyer", profile, clientId }
      : !active
        ? { mode: "disable" }
        : {
            mode: saved.enabled ? "update" : "activate",
            profile: {
              ...profile,
              siren: field("siren"),
              details: field("details"),
              vatRateBps: rate ? Number(rate) : null,
              vatNumber: rate === "0" ? null : field("vatNumber").toUpperCase(),
            },
          };
    setMessage("");
    setError("");
    setPending(true);
    try {
      const result = await saveReceiptSettings(membershipId, change);
      if (!result.settings) {
        setError(result.error);
        return;
      }
      const settings = result.settings;
      setSaved(settings);
      setActive(settings.enabled);
      setRate(String(settings.vatRateBps ?? ""));
      setMessage(
        clientId
          ? "Coordonnées enregistrées pour les prochaines prestations."
          : settings.enabled
            ? "Facturation automatique activée."
            : "Facturation désactivée. Tes documents et tes coordonnées sont conservés.",
      );
      const verified = form.elements.namedItem("verified");
      if (verified instanceof HTMLInputElement) verified.checked = false;
    } catch {
      setError(
        "La connexion a été interrompue. Recharge la page pour vérifier le réglage.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={submit}
      onChange={() => {
        setMessage("");
        setError("");
      }}
    >
      <fieldset className="flex min-w-0 flex-col gap-5" disabled={pending}>
        {clientId ? (
          <div>
            <h2 className="text-xl font-medium wrap-anywhere">
              {saved.clientName}
            </h2>
            <p className="mt-2 text-sm text-ink-soft">
              {saved.enabled
                ? "Vérifie ces coordonnées avant de marquer le rendez-vous comme terminé."
                : "La facturation automatique est désactivée. Enregistrer ces coordonnées ne l’active pas."}{" "}
              <Link
                href="/app/clients/factures"
                className="underline underline-offset-4"
              >
                Gérer la facturation
              </Link>
            </p>
          </div>
        ) : (
          <section className="rounded-3xl border border-line bg-paper-raised p-5">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 font-medium">
              Factures automatiques
              <Switch
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
              />
            </label>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {active !== saved.enabled
                ? active
                  ? "Confirme tes informations ci-dessous pour activer la facturation."
                  : "Confirme la désactivation ci-dessous. Tes factures existantes resteront accessibles."
                : active
                  ? "Activées pour cet établissement. Les changements ne concernent que les prochains rendez-vous terminés."
                  : "Désactivées. Tu peux continuer à utiliser ton logiciel de facturation."}
            </p>
          </section>
        )}
        {showProfile && (
          <>
            {!clientId && (
              <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">
                <p>
                  Quand tu marques un rendez-vous comme terminé, Higani prépare
                  une facture PDF pour les particuliers en euros. Pense à
                  vérifier les coordonnées de facturation dans chaque fiche
                  client avant la fin du rendez-vous.
                </p>
                <p>
                  Sans coordonnées vérifiées ou pour une séance en carnet, seule
                  une attestation est créée. Vérifie que le taux unique de TVA
                  et la numérotation à partir de F-000001 conviennent à ton
                  activité.
                </p>
              </div>
            )}
            <TextField
              name="name"
              label={
                clientId
                  ? "Nom complet de facturation"
                  : "Nom légal de l’entreprise et forme juridique"
              }
              required
              maxLength={150}
              defaultValue={saved.name ?? saved.clientName ?? ""}
            />
            <TextField
              name="address"
              label={
                clientId
                  ? "Adresse de facturation"
                  : "Adresse complète de l’entreprise"
              }
              required
              maxLength={240}
              defaultValue={saved.address ?? ""}
            />
            {!clientId && (
              <>
                <TextField
                  label="SIREN"
                  name="siren"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{9}"
                  maxLength={9}
                  hint="9 chiffres"
                  defaultValue={saved.siren ?? ""}
                />
                <TextField
                  label="Mentions de l’entreprise"
                  name="details"
                  required
                  maxLength={240}
                  hint="Immatriculation, capital social ou mentions propres à ton activité."
                  defaultValue={saved.details ?? ""}
                />
                <SelectField
                  label="TVA applicable à toutes tes prestations"
                  required
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                >
                  <option value="">Choisir un régime</option>
                  <option value="0">
                    Franchise en base (art. 293 B du CGI)
                  </option>
                  <option value="210">2,1 %</option>
                  <option value="550">5,5 %</option>
                  <option value="1000">10 %</option>
                  <option value="2000">20 %</option>
                </SelectField>
                {rate && rate !== "0" && (
                  <TextField
                    label="Numéro de TVA intracommunautaire"
                    name="vatNumber"
                    required
                    maxLength={13}
                    hint="FR, puis la clé à deux caractères et ton SIREN"
                    defaultValue={saved.vatNumber ?? ""}
                  />
                )}
              </>
            )}
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                name="verified"
                type="checkbox"
                className="size-5 shrink-0"
                required
              />
              J’ai vérifié ces informations de facturation.
            </label>
          </>
        )}
      </fieldset>
      {!clientId && !active && !saved.enabled && (
        <a
          href="/api/client-receipts/example"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-4 rounded-3xl border border-line bg-paper-raised p-5 text-ink transition-colors hover:border-line-strong"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 74 98"
            className="w-16 shrink-0 -rotate-6 rounded-md shadow-md"
          >
            <rect width="74" height="98" fill="white" />
            <path d="M0 0H74V31H0Z" fill="#3b213b" />
            <path d="M6 9h15M6 20h30" stroke="#fffaf6" strokeWidth="3" />
            {Array.from({ length: 12 }, (_, i) => (
              <ellipse
                key={i}
                cx="58"
                cy="15.5"
                rx="11"
                ry="4"
                fill="none"
                stroke="#fac7b4"
                strokeWidth=".45"
                transform={"rotate(" + i * 15 + " 58 15.5)"}
              />
            ))}
            <path
              d="M6 43h19M6 49h24M43 43h24M43 49h17M6 63h62M43 70h25"
              stroke="#ddd2d3"
              strokeWidth="2"
            />
            <path d="M6 82h62" stroke="#f7ebe5" strokeWidth="10" />
            <path d="M51 82h13" stroke="#3b213b" strokeWidth="2" />
          </svg>
          <span className="flex flex-col gap-1">
            <span className="font-medium underline underline-offset-4">
              Voir un exemple de facture
            </span>
            <span className="text-sm leading-relaxed text-ink-soft">
              PDF fictif, sans activation. Ouvre un nouvel onglet.
            </span>
          </span>
        </a>
      )}
      {!clientId && (
        <p className="text-sm leading-relaxed text-ink-soft">
          Les reçus d’acompte et d’arrhes restent indépendants. Si tu désactives
          les factures, fournis les documents obligatoires avec ton outil
          habituel.
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {(showProfile || saved.enabled) && (
        <Button
          type="submit"
          state={pending ? "loading" : "idle"}
          loadingLabel="Enregistrement…"
        >
          {clientId
            ? "Enregistrer les coordonnées"
            : !active
              ? "Désactiver les factures"
              : saved.enabled
                ? "Enregistrer les modifications"
                : "Activer les factures"}
        </Button>
      )}
    </form>
  );
}
