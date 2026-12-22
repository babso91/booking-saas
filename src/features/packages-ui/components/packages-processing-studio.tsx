"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";

import {
  issuePackageUiAction,
  saveServiceProcessingUiAction,
} from "../actions";
import { buildProcessingTimeline, type PackageSummaryDto } from "../model";

export type SimpleClientOption = { id: string; displayName: string };
export type SimpleServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
};

type Tab = "packages" | "processing";

export function PackagesProcessingStudio({
  clients,
  services,
  initialPackages = [],
}: {
  clients: SimpleClientOption[];
  services: SimpleServiceOption[];
  initialPackages?: PackageSummaryDto[];
}) {
  const [tab, setTab] = useState<Tab>("packages");
  const [packages, setPackages] =
    useState<PackageSummaryDto[]>(initialPackages);

  // Issue package form (one stable requestId per draft so retries never duplicate)
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [pkgServiceId, setPkgServiceId] = useState(services[0]?.id ?? "");
  const [title, setTitle] = useState("Carnet 10 séances");
  const [sessions, setSessions] = useState("10");
  const [issueRequestId, setIssueRequestId] = useState(() =>
    crypto.randomUUID(),
  );

  // Processing time editor
  const [procServiceId, setProcServiceId] = useState(services[0]?.id ?? "");
  const [procEnabled, setProcEnabled] = useState(true);
  const [applicationMin, setApplicationMin] = useState("45");
  const [processingMin, setProcessingMin] = useState("45");
  const [finishMin, setFinishMin] = useState("60");

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<UiError | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedProcService = services.find((s) => s.id === procServiceId) ??
    services[0] ?? {
      id: "",
      name: "Balayage complet",
      durationMinutes: 150,
    };

  const timeline = procEnabled
    ? buildProcessingTimeline(selectedProcService.durationMinutes, {
        applicationMin: Number.parseInt(applicationMin, 10) || 0,
        processingMin: Number.parseInt(processingMin, 10) || 0,
        finishMin: Number.parseInt(finishMin, 10) || 0,
      })
    : null;

  async function handleIssuePackage(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    if (!clientId || !pkgServiceId) {
      setLocalError("Sélectionne un client et une prestation.");
      return;
    }

    const parsedSessions = Number.parseInt(sessions, 10);
    if (
      Number.isNaN(parsedSessions) ||
      parsedSessions < 1 ||
      parsedSessions > 1000
    ) {
      setLocalError("Le nombre de séances doit être entre 1 et 1 000.");
      return;
    }

    setBusy(true);
    const res = await callAction(() =>
      issuePackageUiAction({
        requestId: issueRequestId,
        clientId,
        serviceId: pkgServiceId,
        sessions: parsedSessions,
        title: title.trim(),
      }),
    );
    setBusy(false);

    if (res.ok) {
      setIssueRequestId(crypto.randomUUID());
      setPackages((prev) => [res.data, ...prev]);
      setFeedback(
        `Carnet « ${res.data.title} » (${res.data.sessions} séances) créé.`,
      );
    } else {
      setServerError(res.error);
    }
  }

  async function handleSaveProcessing(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    if (!procServiceId) {
      setLocalError("Sélectionnez une prestation.");
      return;
    }

    if (procEnabled && !timeline) {
      setLocalError(
        `La somme Application + Pose + Finition doit être égale à la durée totale de la prestation (${selectedProcService.durationMinutes} min).`,
      );
      return;
    }

    const phases = procEnabled
      ? {
          applicationMin: Number.parseInt(applicationMin, 10),
          processingMin: Number.parseInt(processingMin, 10),
          finishMin: Number.parseInt(finishMin, 10),
        }
      : { enabled: false as const };

    setBusy(true);
    const res = await callAction(() =>
      saveServiceProcessingUiAction({ serviceId: procServiceId, phases }),
    );
    setBusy(false);

    if (res.ok) {
      setFeedback(
        procEnabled
          ? `Temps de pose activé sur « ${selectedProcService.name} » (${processingMin} min libérées pour intercaler un rendez-vous).`
          : `Temps de pose désactivé sur « ${selectedProcService.name} ».`,
      );
    } else {
      setServerError(res.error);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Planning avancé · Fidélité & Rentabilité
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Carnets de séances & temps de pose
        </h1>
        <p className="text-[15px] text-ink-soft">
          Gérez vos forfaits 5 ou 10 séances (coaching, cures, massages) à
          décompte automatique et libérez vos temps de pose coiffure pour
          intercaler un rendez-vous court.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist">
        <Button
          variant={tab === "packages" ? "primary" : "secondary"}
          size="md"
          role="tab"
          aria-selected={tab === "packages"}
          onClick={() => {
            setTab("packages");
            setLocalError(null);
            setServerError(null);
          }}
        >
          Carnets de séances ({packages.length})
        </Button>
        <Button
          variant={tab === "processing" ? "primary" : "secondary"}
          size="md"
          role="tab"
          aria-selected={tab === "processing"}
          onClick={() => {
            setTab("processing");
            setLocalError(null);
            setServerError(null);
          }}
        >
          Temps de pose (coiffure / esthétique)
        </Button>
      </div>

      {localError ? <Notice tone="error">{localError}</Notice> : null}
      {serverError ? (
        <Notice tone="error" title="Action impossible">
          Impossible d’enregistrer pour le moment. Vérifie tes valeurs et
          réessaie dans un instant.
        </Notice>
      ) : null}
      {feedback ? <Notice tone="success">{feedback}</Notice> : null}

      {tab === "packages" ? (
        <div className="flex flex-col gap-6">
          <form
            onSubmit={handleIssuePackage}
            className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-paper-raised p-6 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-[18px] font-semibold text-ink">
              Attribuer un carnet de séances
            </h2>

            <SelectField
              label="Client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setIssueRequestId(crypto.randomUUID());
              }}
            >
              {clients.length === 0 ? (
                <option value="">Aucun client enregistré</option>
              ) : (
                clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))
              )}
            </SelectField>

            <SelectField
              label="Prestation associée"
              value={pkgServiceId}
              onChange={(e) => {
                setPkgServiceId(e.target.value);
                setIssueRequestId(crypto.randomUUID());
              }}
            >
              {services.length === 0 ? (
                <option value="">Aucune prestation active</option>
              ) : (
                services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.durationMinutes} min)
                  </option>
                ))
              )}
            </SelectField>

            <TextField
              label="Nom du carnet"
              placeholder="Ex. Carnet 10 séances coaching"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />

            <TextField
              label="Nombre de séances"
              type="number"
              min={1}
              max={1000}
              value={sessions}
              onChange={(e) => setSessions(e.target.value)}
            />

            <div className="sm:col-span-2 flex justify-end">
              <Button
                type="submit"
                size="md"
                state={busy ? "loading" : "idle"}
                loadingLabel="Création…"
              >
                Créer le carnet
              </Button>
            </div>
          </form>

          {packages.length > 0 ? (
            <section className="flex flex-col gap-3">
              {packages.map((pkg) => {
                const serviceName =
                  services.find((s) => s.id === pkg.serviceId)?.name ??
                  "Prestation";
                const pct = Math.round((pkg.remaining / pkg.sessions) * 100);
                return (
                  <article
                    key={pkg.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-line bg-paper-raised p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[16px] font-semibold text-ink">
                          {pkg.title}
                        </p>
                        <p className="text-[13.5px] text-ink-muted">
                          {serviceName}
                        </p>
                      </div>
                      <p className="text-[15px] font-semibold tabular-nums text-ink">
                        {pkg.remaining} / {pkg.sessions} restantes
                      </p>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-sand">
                      <div
                        className="h-full rounded-full bg-ink"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </article>
                );
              })}
            </section>
          ) : null}
        </div>
      ) : (
        <form
          onSubmit={handleSaveProcessing}
          className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                Découper une prestation avec temps de pose
              </h2>
              <p className="text-[14px] text-ink-soft">
                Pendant le temps de pose (coloration, balayage, masque…), votre
                agenda libère automatiquement la plage pour intercaler un autre
                rendez-vous.
              </p>
            </div>
            <Switch
              aria-label="Activer le temps de pose"
              checked={procEnabled}
              onChange={(e) => setProcEnabled(e.target.checked)}
            />
          </div>

          <SelectField
            label="Prestation"
            value={procServiceId}
            onChange={(e) => setProcServiceId(e.target.value)}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.durationMinutes} min totales)
              </option>
            ))}
          </SelectField>

          {procEnabled ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <TextField
                  label="Application (min)"
                  type="number"
                  min={1}
                  max={720}
                  value={applicationMin}
                  onChange={(e) => setApplicationMin(e.target.value)}
                />
                <TextField
                  label="Temps de pose libre (min)"
                  type="number"
                  min={1}
                  max={720}
                  value={processingMin}
                  onChange={(e) => setProcessingMin(e.target.value)}
                />
                <TextField
                  label="Finition / rinçage (min)"
                  type="number"
                  min={1}
                  max={720}
                  value={finishMin}
                  onChange={(e) => setFinishMin(e.target.value)}
                />
              </div>

              {timeline ? (
                <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-4">
                  <p className="text-[12.5px] font-medium tracking-wide text-ink-muted uppercase">
                    Occupation réelle de votre agenda (
                    {selectedProcService.durationMinutes} min)
                  </p>
                  <div className="flex h-10 w-full overflow-hidden rounded-xl border border-line text-[12px] font-medium">
                    {timeline.map((seg) => (
                      <div
                        key={seg.kind}
                        style={{ width: `${seg.widthPercent}%` }}
                        className={
                          seg.kind === "free_processing"
                            ? "flex items-center justify-center bg-success-soft px-2 text-success-strong"
                            : "flex items-center justify-center bg-ink px-2 text-paper-raised"
                        }
                      >
                        <span className="truncate">{seg.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <Notice tone="warning">
                  La somme ({applicationMin} + {processingMin} + {finishMin}{" "}
                  min) doit égaler la durée de la prestation (
                  {selectedProcService.durationMinutes} min).
                </Notice>
              )}
            </>
          ) : null}

          <div className="flex justify-end">
            <Button
              type="submit"
              size="md"
              state={busy ? "loading" : "idle"}
              loadingLabel="Enregistrement…"
            >
              Enregistrer la découpe
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
