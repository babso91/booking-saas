"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { callAction, type UiError } from "@/features/auth/client/call-action";

import {
  commitCrmImportAction,
  previewCrmImportAction,
} from "../actions/import";
import {
  buildUnimportedReportCsv,
  decodeCsv,
  guessImportMapping,
  parseCsvContent,
} from "../lib/csv-parser";
import {
  IMPORT_REASON_LABELS,
  IMPORT_STATE_LABELS,
  MAX_IMPORT_BYTES,
  type ImportField,
  type ImportMapping,
  type ImportPreviewDto,
  type ImportResultDto,
  type ImportRowDto,
} from "../schemas/import";

type Step = "file" | "columns" | "preview" | "done";

const FIELD_LABELS: Record<ImportField, string> = {
  firstName: "Prénom",
  lastName: "Nom",
  email: "E-mail",
  phone: "Téléphone",
  tags: "Notes / Tags",
};

function countByState(rows: readonly ImportRowDto[]) {
  return {
    create: rows.filter((r) => r.state === "create").length,
    unchanged: rows.filter((r) => r.state === "unchanged").length,
    conflict: rows.filter((r) => r.state === "conflict").length,
    invalid: rows.filter((r) => r.state === "invalid").length,
  };
}

export function CrmImportClient() {
  const fileInputId = useId();
  const [step, setStep] = useState<Step>("file");
  const [fileName, setFileName] = useState("");
  const [csvContent, setCsvContent] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [sampleRow, setSampleRow] = useState<string[]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [commitRequestId, setCommitRequestId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<UiError | null>(null);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setLocalError(null);
    setServerError(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setLocalError("Le fichier dépasse 2 Mo. Découpe-le en plusieurs lots.");
      return;
    }

    const text = decodeCsv(await file.arrayBuffer());
    const parsed = parseCsvContent(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setLocalError(
        "Impossible de lire des contacts dans ce fichier CSV (en-tête ou lignes manquantes).",
      );
      return;
    }

    setFileName(file.name);
    setCsvContent(text);
    setHeaders(parsed.headers);
    setSampleRow(parsed.rows[0]?.cells ?? []);
    setMapping(guessImportMapping(parsed.headers));
    setPreview(null);
    setResult(null);
    setStep("columns");
  }

  function updateColumn(index: number, nextField: ImportField | "") {
    const field = nextField === "" ? null : nextField;
    setMapping((prev) => {
      const updated: ImportMapping = { ...prev };
      if (field) {
        // Keep each destination field unique across columns.
        for (const [k, v] of Object.entries(updated)) {
          if (v === field) updated[Number(k)] = null;
        }
      }
      updated[index] = field;
      return updated;
    });
  }

  async function handlePreview() {
    setLocalError(null);
    setServerError(null);
    const hasContactCol = Object.values(mapping).some(
      (f) => f === "email" || f === "phone",
    );
    if (!hasContactCol) {
      setLocalError(
        "Associe au moins une colonne E-mail ou Téléphone avant de continuer.",
      );
      return;
    }

    const wireMapping: Record<string, ImportField | null> = {};
    for (const [k, v] of Object.entries(mapping)) {
      wireMapping[String(k)] = v;
    }

    setBusy(true);
    const res = await callAction(() =>
      previewCrmImportAction({
        fileName,
        content: csvContent,
        mapping: wireMapping,
      }),
    );
    setBusy(false);

    if (res.ok) {
      setPreview(res.data);
      setCommitRequestId(crypto.randomUUID());
      setStep("preview");
    } else {
      setServerError(res.error);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setLocalError(null);
    setServerError(null);

    const reqId = commitRequestId || crypto.randomUUID();
    setCommitRequestId(reqId);

    setBusy(true);
    const res = await callAction(() =>
      commitCrmImportAction({
        jobId: preview.jobId,
        mappingVersion: preview.mappingVersion,
        requestId: reqId,
      }),
    );
    setBusy(false);

    if (res.ok) {
      setResult(res.data);
      setStep("done");
    } else {
      setServerError(res.error);
    }
  }

  function downloadUnimportedReport(rows: readonly ImportRowDto[]) {
    const csv = buildUnimportedReportCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lignes-non-importees-${fileName || "import"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const activeRows = result?.rows ?? preview?.rows ?? [];
  const counts = countByState(activeRows);
  const unimportedCount = counts.conflict + counts.invalid;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-[13px] font-medium tracking-wide text-ink-muted uppercase">
          Fichier clients · Import CSV
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Importer tes fiches clients
        </h1>
        <p className="text-[15px] text-ink-soft">
          Importe directement ton export CSV depuis Planity, Fresha, Treatwell,
          Excel ou Google Contacts. Rien n’est fusionné sans ton accord : chaque
          ligne est vérifiée avant création.
        </p>
      </header>

      {localError ? <Notice tone="error">{localError}</Notice> : null}
      {serverError ? (
        <Notice tone="error" title="Import impossible">
          {serverError.code === "validation_error"
            ? Object.values(serverError.fieldErrors ?? {})
                .flat()
                .join(" ") || "Vérifie ton fichier CSV."
            : serverError.code === "network" && step === "preview"
              ? "La connexion a coupé. Appuie encore sur Importer : rien ne sera créé en double."
              : "Une erreur est survenue. Aucun contact n’a été modifié."}
        </Notice>
      ) : null}

      {step === "file" ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
          <label
            htmlFor={fileInputId}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-paper px-6 py-12 text-center hover:bg-sand/40"
          >
            <span className="text-[16px] font-semibold text-ink">
              Sélectionner un fichier CSV
            </span>
            <span className="text-[13.5px] text-ink-muted">
              Séparateur « ; » ou « , » · jusqu’à 2 000 contacts (2 Mo max)
            </span>
            <input
              id={fileInputId}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </section>
      ) : null}

      {step === "columns" ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-paper-raised p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-semibold text-ink">
                Associer les colonnes ({fileName})
              </h2>
              <p className="text-[13.5px] text-ink-soft">
                Vérifie la correspondance détectée automatiquement.
              </p>
            </div>
            <Button variant="ghost" size="md" onClick={() => setStep("file")}>
              Changer de fichier
            </Button>
          </div>

          <div className="flex flex-col gap-3">
            {headers.map((header, idx) => (
              <div
                key={`${header}-${idx}`}
                className="grid grid-cols-1 items-end gap-3 rounded-xl border border-line bg-paper p-3.5 sm:grid-cols-2"
              >
                <div>
                  <p className="text-[14.5px] font-medium text-ink">
                    {header || `Colonne ${idx + 1}`}
                  </p>
                  <p className="truncate text-[13px] text-ink-muted">
                    Exemple : {sampleRow[idx] || "—"}
                  </p>
                </div>
                <SelectField
                  label="Champ Higani"
                  value={mapping[idx] ?? ""}
                  onChange={(e) =>
                    updateColumn(idx, e.target.value as ImportField | "")
                  }
                >
                  <option value="">Ignorer cette colonne</option>
                  {(Object.keys(FIELD_LABELS) as ImportField[]).map((f) => (
                    <option key={f} value={f}>
                      {FIELD_LABELS[f]}
                    </option>
                  ))}
                </SelectField>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button
              size="lg"
              state={busy ? "loading" : "idle"}
              loadingLabel="Analyse en cours…"
              onClick={handlePreview}
            >
              Analyser sans importer
            </Button>
          </div>
        </section>
      ) : null}

      {step === "preview" && preview ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">
              Aperçu avant import (rien n’est encore écrit)
            </h2>
            <p className="text-[14px] text-ink-soft">
              {counts.create} nouvelle(s) · {counts.unchanged} déjà présente(s)
              · {counts.conflict} à examiner · {counts.invalid} ignorée(s)
            </p>
          </div>

          <div className="max-h-72 overflow-auto rounded-xl border border-line bg-paper">
            <table className="w-full text-left text-[13.5px]">
              <thead className="border-b border-line bg-sand/40 text-ink-muted">
                <tr>
                  <th className="px-3 py-2">Ligne</th>
                  <th className="px-3 py-2">Contact</th>
                  <th className="px-3 py-2">Statut</th>
                  <th className="px-3 py-2">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {preview.rows.slice(0, 50).map((row) => (
                  <tr key={row.rowNumber}>
                    <td className="px-3 py-2 tabular-nums text-ink-muted">
                      {row.rowNumber}
                    </td>
                    <td className="px-3 py-2 font-medium text-ink">
                      {row.displayName}
                    </td>
                    <td className="px-3 py-2">
                      {IMPORT_STATE_LABELS[row.state]}
                    </td>
                    <td className="px-3 py-2 text-ink-muted">
                      {row.reason ? IMPORT_REASON_LABELS[row.reason] : "Prêt"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setStep("columns")}
            >
              Modifier les colonnes
            </Button>
            <Button
              size="lg"
              disabled={counts.create === 0}
              state={busy ? "loading" : "idle"}
              loadingLabel="Importation…"
              onClick={handleCommit}
            >
              Importer {counts.create} nouveau(x) contact(s)
            </Button>
          </div>
        </section>
      ) : null}

      {step === "done" && result ? (
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-paper-raised p-6">
          <Notice
            tone={result.status === "completed" ? "success" : "warning"}
            title={
              result.status === "completed"
                ? "Import terminé"
                : "Import terminé avec des lignes à examiner"
            }
          >
            {counts.create} contact(s) créé(s) · {counts.unchanged} déjà
            présent(s) · {counts.conflict} à examiner · {counts.invalid}{" "}
            ignorée(s).
          </Notice>

          <div className="flex flex-wrap items-center gap-3">
            {unimportedCount > 0 ? (
              <Button
                variant="secondary"
                size="md"
                onClick={() => downloadUnimportedReport(result.rows)}
              >
                Télécharger les {unimportedCount} ligne(s) non importée(s)
              </Button>
            ) : null}
            <Link href="/app/clients">
              <Button size="md">Voir mon fichier clients</Button>
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
