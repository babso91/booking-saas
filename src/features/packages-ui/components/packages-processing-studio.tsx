"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { useClientWords } from "@/features/experience/studio/wording";

import {
  issuePackageUiAction,
  listClientPackagesUiAction,
  readServiceProcessingUiAction,
  saveServiceProcessingUiAction,
  searchClientsUiAction,
} from "../actions";
import { buildProcessingTimeline, type PackageSummaryDto } from "../model";

export type SimpleClientOption = { id: string; displayName: string };
export type SimpleServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
};

export type ServiceProcessingState =
  | {
      enabled: true;
      applicationMin: number;
      processingMin: number;
      finishMin: number;
    }
  | { enabled: false };

type Tab = "packages" | "processing";

function suggestedSplitFor(durationMinutes: number) {
  const safe = Math.max(3, Math.round(durationMinutes));
  const app = Math.max(1, Math.floor(safe * 0.3));
  const proc = Math.max(1, Math.floor(safe * 0.3));
  const fin = Math.max(1, safe - app - proc);
  return {
    applicationMin: String(app),
    processingMin: String(proc),
    finishMin: String(fin),
  };
}

export function PackagesProcessingStudio({
  clients: initialClients,
  totalClientsCount,
  services,
  initialPackages = [],
  initialProcessing = null,
  clientsLoadError = false,
  servicesLoadError = false,
  packagesLoadError: initialPackagesLoadError = false,
  processingLoadError: initialProcessingLoadError = false,
}: {
  clients: SimpleClientOption[];
  totalClientsCount?: number;
  services: SimpleServiceOption[];
  initialPackages?: PackageSummaryDto[];
  initialProcessing?: ServiceProcessingState | null;
  clientsLoadError?: boolean;
  servicesLoadError?: boolean;
  packagesLoadError?: boolean;
  processingLoadError?: boolean;
}) {
  const words = useClientWords();
  const [tab, setTab] = useState<Tab>("packages");

  // Client list + search
  const [clients, setClients] = useState<SimpleClientOption[]>(initialClients);
  const [clientQuery, setClientQuery] = useState("");
  const [searchingClients, setSearchingClients] = useState(false);
  const [clientSearchError, setClientSearchError] = useState<string | null>(
    null,
  );

  // Packages state for the currently selected client
  const [clientId, setClientId] = useState(initialClients[0]?.id ?? "");
  const activeClientIdRef = useRef(initialClients[0]?.id ?? "");
  const [packages, setPackages] =
    useState<PackageSummaryDto[]>(initialPackages);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [packagesError, setPackagesError] = useState<boolean>(
    initialPackagesLoadError,
  );
  const packagesReqSeq = useRef(0);

  function selectClient(nextClientId: string) {
    activeClientIdRef.current = nextClientId;
    setClientId(nextClientId);
  }

  // Issue package form (one stable requestId per draft so retries never duplicate)
  const [pkgServiceId, setPkgServiceId] = useState(services[0]?.id ?? "");
  const [title, setTitle] = useState("Carnet 10 séances");
  const [sessions, setSessions] = useState("10");
  const [issueRequestId, setIssueRequestId] = useState(() =>
    crypto.randomUUID(),
  );

  // Processing time editor initialized from real server config (never hardcoded 45/45/60 enabled)
  const firstServiceDuration = services[0]?.durationMinutes ?? 60;
  const initialSplit =
    initialProcessing && initialProcessing.enabled
      ? {
          applicationMin: String(initialProcessing.applicationMin),
          processingMin: String(initialProcessing.processingMin),
          finishMin: String(initialProcessing.finishMin),
        }
      : suggestedSplitFor(firstServiceDuration);

  const [procServiceId, setProcServiceId] = useState(services[0]?.id ?? "");
  const [procEnabled, setProcEnabled] = useState<boolean>(
    Boolean(initialProcessing?.enabled),
  );
  const [applicationMin, setApplicationMin] = useState(
    initialSplit.applicationMin,
  );
  const [processingMin, setProcessingMin] = useState(
    initialSplit.processingMin,
  );
  const [finishMin, setFinishMin] = useState(initialSplit.finishMin);
  const [loadingProcessing, setLoadingProcessing] = useState(false);
  const [processingError, setProcessingError] = useState<boolean>(
    initialProcessingLoadError,
  );
  const processingReqSeq = useRef(0);

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<UiError | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedProcService = services.find((s) => s.id === procServiceId) ??
    services[0] ?? {
      id: "",
      name: "Prestation",
      durationMinutes: 60,
    };

  const timeline = procEnabled
    ? buildProcessingTimeline(selectedProcService.durationMinutes, {
        applicationMin: Number.parseInt(applicationMin, 10) || 0,
        processingMin: Number.parseInt(processingMin, 10) || 0,
        finishMin: Number.parseInt(finishMin, 10) || 0,
      })
    : null;

  async function loadPackagesForClient(nextClientId: string) {
    const seq = ++packagesReqSeq.current;
    setPackagesError(false);
    if (!nextClientId) {
      setPackages([]);
      setLoadingPackages(false);
      return;
    }
    setLoadingPackages(true);
    const res = await callAction(() =>
      listClientPackagesUiAction({ clientId: nextClientId }),
    );
    if (seq !== packagesReqSeq.current) return;
    setLoadingPackages(false);
    if (res.ok) {
      setPackages(res.data);
    } else {
      setPackages([]);
      setPackagesError(true);
    }
  }

  async function loadProcessingForService(nextServiceId: string) {
    const seq = ++processingReqSeq.current;
    setProcessingError(false);
    if (!nextServiceId) {
      setProcEnabled(false);
      setLoadingProcessing(false);
      return;
    }
    setLoadingProcessing(true);
    const res = await callAction(() =>
      readServiceProcessingUiAction({ serviceId: nextServiceId }),
    );
    if (seq !== processingReqSeq.current) return;
    setLoadingProcessing(false);
    if (res.ok) {
      if (res.data.enabled) {
        setProcEnabled(true);
        setApplicationMin(String(res.data.applicationMin));
        setProcessingMin(String(res.data.processingMin));
        setFinishMin(String(res.data.finishMin));
      } else {
        setProcEnabled(false);
        const svc = services.find((s) => s.id === nextServiceId);
        const suggested = suggestedSplitFor(svc?.durationMinutes ?? 60);
        setApplicationMin(suggested.applicationMin);
        setProcessingMin(suggested.processingMin);
        setFinishMin(suggested.finishMin);
      }
    } else {
      setProcessingError(true);
    }
  }

  async function handleClientSearch(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setClientSearchError(null);
    const trimmed = clientQuery.trim();
    if (trimmed.length === 0) {
      setClients(initialClients);
      const nextId = initialClients[0]?.id ?? "";
      selectClient(nextId);
      setIssueRequestId(crypto.randomUUID());
      await loadPackagesForClient(nextId);
      return;
    }
    setSearchingClients(true);
    const res = await callAction(() =>
      searchClientsUiAction({ query: trimmed }),
    );
    setSearchingClients(false);
    if (!res.ok) {
      setClientSearchError(
        `Impossible de rechercher tes ${words.clients} pour le moment. Réessaie dans un instant.`,
      );
      return;
    }
    setClients(res.data);
    const nextId = res.data[0]?.id ?? "";
    selectClient(nextId);
    setIssueRequestId(crypto.randomUUID());
    await loadPackagesForClient(nextId);
  }

  async function handleIssuePackage(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    const submittedClientId = clientId;
    if (!submittedClientId || !pkgServiceId) {
      setLocalError(
        `Sélectionne ${words.client === "cliente" ? "une cliente" : "un client"} et une prestation.`,
      );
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
        clientId: submittedClientId,
        serviceId: pkgServiceId,
        sessions: parsedSessions,
        title: title.trim(),
      }),
    );
    setBusy(false);

    if (res.ok) {
      setIssueRequestId(crypto.randomUUID());
      if (activeClientIdRef.current === submittedClientId) {
        setPackages((prev) => [
          res.data,
          ...prev.filter((p) => p.id !== res.data.id),
        ]);
        setPackagesError(false);
      }
      setFeedback(
        `Carnet « ${res.data.title} » (${res.data.sessions} séances) créé.`,
      );
    } else if (res.error.code === "idempotency_conflict") {
      setIssueRequestId(crypto.randomUUID());
      setLocalError(
        "Un carnet correspondant à cette demande existe peut-être déjà suite à une coupure. La liste vient d’être rechargée : vérifie ci-dessous avant de réessayer.",
      );
      if (activeClientIdRef.current === submittedClientId) {
        void loadPackagesForClient(submittedClientId);
      }
    } else {
      setServerError(res.error);
    }
  }

  async function handleSaveProcessing(event: React.FormEvent) {
    event.preventDefault();
    setLocalError(null);
    setServerError(null);
    setFeedback(null);

    if (processingError || loadingProcessing) {
      setLocalError(
        "Le réglage actuel n’a pas pu être lu. Recharge la prestation avant d’enregistrer.",
      );
      return;
    }

    if (!procServiceId) {
      setLocalError("Sélectionne une prestation.");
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

  const clientSingularCap = words.client === "cliente" ? "Cliente" : "Client";
  const hasMoreClients = (totalClientsCount ?? initialClients.length) > 200;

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
          Gère tes forfaits 5 ou 10 séances (coaching, cures, massages) et
          libère tes temps de pose pour intercaler un rendez-vous court.
        </p>
      </header>

      {clientsLoadError ? (
        <Notice tone="error" title="Fiches indisponibles">
          Impossible de charger tes {words.clients} pour le moment. Recharge la
          page dans un instant.
        </Notice>
      ) : null}

      {servicesLoadError ? (
        <Notice tone="error" title="Prestations indisponibles">
          Impossible de charger tes prestations actives pour le moment. Recharge
          la page dans un instant.
        </Notice>
      ) : null}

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
          Carnets de séances{packagesError ? "" : ` (${packages.length})`}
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
            onSubmit={(e) => void handleClientSearch(e)}
            className="flex flex-col gap-3 rounded-2xl border border-line bg-paper-raised p-4 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 flex-1">
              <TextField
                label={`Rechercher ${words.client === "cliente" ? "une cliente" : "un client"}`}
                placeholder="Nom, prénom ou e-mail…"
                value={clientQuery}
                onChange={(e) => setClientQuery(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={busy}
              state={searchingClients ? "loading" : "idle"}
              loadingLabel="Recherche…"
            >
              Rechercher
            </Button>
          </form>

          {hasMoreClients ? (
            <Notice tone="info">
              Tu as {totalClientsCount} {words.clients} : utilise la recherche
              ci-dessus pour trouver une fiche au-delà des 200 premiers noms.
            </Notice>
          ) : null}

          {clientSearchError ? (
            <Notice tone="error">{clientSearchError}</Notice>
          ) : null}

          <form
            onSubmit={handleIssuePackage}
            className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-paper-raised p-6 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-[18px] font-semibold text-ink">
              Attribuer un carnet de séances
            </h2>

            <SelectField
              label={clientSingularCap}
              value={clientId}
              disabled={clientsLoadError || busy}
              onChange={(e) => {
                const nextId = e.target.value;
                selectClient(nextId);
                setIssueRequestId(crypto.randomUUID());
                void loadPackagesForClient(nextId);
              }}
            >
              {clients.length === 0 ? (
                <option value="">
                  {clientsLoadError
                    ? "Liste indisponible"
                    : `Aucun(e) ${words.client} trouvé(e)`}
                </option>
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
              disabled={servicesLoadError}
              onChange={(e) => {
                setPkgServiceId(e.target.value);
                setIssueRequestId(crypto.randomUUID());
              }}
            >
              {services.length === 0 ? (
                <option value="">
                  {servicesLoadError
                    ? "Prestations indisponibles"
                    : "Aucune prestation active"}
                </option>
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
                disabled={clientsLoadError || servicesLoadError}
                state={busy ? "loading" : "idle"}
                loadingLabel="Création…"
              >
                Créer le carnet
              </Button>
            </div>
          </form>

          {packagesError ? (
            <Notice tone="error" title="Carnets indisponibles">
              Impossible de lire les carnets enregistrés pour{" "}
              {words.client === "cliente" ? "cette cliente" : "ce client"}.
              Réessaie dans un instant.
            </Notice>
          ) : loadingPackages ? (
            <p className="text-[14px] text-ink-muted">
              Chargement des carnets…
            </p>
          ) : packages.length > 0 ? (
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
          ) : clientId ? (
            <p className="text-[14px] text-ink-soft">
              Aucun carnet enregistré pour{" "}
              {words.client === "cliente" ? "cette cliente" : "ce client"} pour
              le moment.
            </p>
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
                Pendant le temps de pose (coloration, balayage, masque…), ton
                agenda libère automatiquement la plage pour intercaler un autre
                rendez-vous.
              </p>
            </div>
            <Switch
              aria-label="Activer le temps de pose"
              checked={procEnabled}
              disabled={
                loadingProcessing || processingError || servicesLoadError
              }
              onChange={(e) => setProcEnabled(e.target.checked)}
            />
          </div>

          <SelectField
            label="Prestation"
            value={procServiceId}
            disabled={servicesLoadError}
            onChange={(e) => {
              const nextId = e.target.value;
              setProcServiceId(nextId);
              setLocalError(null);
              setServerError(null);
              setFeedback(null);
              void loadProcessingForService(nextId);
            }}
          >
            {services.length === 0 ? (
              <option value="">
                {servicesLoadError
                  ? "Prestations indisponibles"
                  : "Aucune prestation active"}
              </option>
            ) : (
              services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.durationMinutes} min totales)
                </option>
              ))
            )}
          </SelectField>

          {processingError ? (
            <Notice tone="error" title="Réglage actuel illisible">
              Impossible de lire le temps de pose déjà enregistré pour cette
              prestation. L’enregistrement est bloqué pour éviter d’écraser ton
              réglage. Recharge la page ou sélectionne à nouveau la prestation.
            </Notice>
          ) : loadingProcessing ? (
            <p className="text-[14px] text-ink-muted">
              Chargement du réglage enregistré…
            </p>
          ) : procEnabled ? (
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
                <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-4">
                  <p className="text-[12.5px] font-medium tracking-wide text-ink-muted uppercase">
                    Occupation réelle de ton agenda (
                    {selectedProcService.durationMinutes} min)
                  </p>
                  <div className="flex h-10 w-full overflow-hidden rounded-xl border border-line text-[12px] font-semibold tabular-nums">
                    {timeline.map((seg) => (
                      <div
                        key={seg.kind}
                        style={{ width: `${seg.widthPercent}%` }}
                        title={seg.label}
                        className={
                          seg.kind === "free_processing"
                            ? "flex items-center justify-center bg-success-soft px-1.5 text-success-strong"
                            : "flex items-center justify-center bg-ink px-1.5 text-paper-raised"
                        }
                      >
                        <span className="truncate">{seg.minutes} min</span>
                      </div>
                    ))}
                  </div>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink-soft">
                    {timeline.map((seg) => (
                      <li
                        key={seg.kind}
                        className="inline-flex items-center gap-1.5"
                      >
                        <span
                          aria-hidden="true"
                          className={
                            seg.kind === "free_processing"
                              ? "size-2.5 shrink-0 rounded-full bg-success-strong"
                              : "size-2.5 shrink-0 rounded-full bg-ink"
                          }
                        />
                        <span>{seg.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <Notice tone="warning">
                  La somme ({applicationMin} + {processingMin} + {finishMin}{" "}
                  min) doit égaler la durée de la prestation (
                  {selectedProcService.durationMinutes} min).
                </Notice>
              )}
            </>
          ) : (
            <p className="text-[14px] text-ink-soft">
              Le temps de pose est actuellement désactivé sur «{" "}
              {selectedProcService.name} ». Active l’interrupteur ci-dessus pour
              libérer une plage intercalable.
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              size="md"
              disabled={
                loadingProcessing ||
                processingError ||
                servicesLoadError ||
                !procServiceId
              }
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
