"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type DragEvent } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SelectField } from "@/components/ui/select-field";
import { Crystal } from "@/features/appearance/optics/crystal";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import { Monogram } from "@/features/crm/components/monogram";
import { useClientWords } from "@/features/experience/studio/wording";
import { cn } from "@/lib/cn";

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
  IMPORT_FIELDS,
  IMPORT_REASON_LABELS,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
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
  email: "Email",
  phone: "Téléphone",
  tags: "Note",
};

/** Names shown before « et N autres ». */
const SHOWN = 50;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("fr-FR")} ${count > 1 ? many : one}`;

const box =
  "glass-surface relative rounded-[22px] border border-line bg-paper-raised";
const quietLink =
  "w-fit cursor-pointer text-[14px] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink";

function countByState(rows: readonly ImportRowDto[]) {
  return {
    create: rows.filter((r) => r.state === "create").length,
    unchanged: rows.filter((r) => r.state === "unchanged").length,
    conflict: rows.filter((r) => r.state === "conflict").length,
    invalid: rows.filter((r) => r.state === "invalid").length,
  };
}

/** The preview answers with invented rows instead of the server. */
type ImportActions = {
  preview: typeof previewCrmImportAction;
  commit: typeof commitCrmImportAction;
};

/**
 * Her people from another tool, in three looks: the file, the first record
 * as it will be written, then every line sorted before anything is created.
 */
export function CrmImportClient({ sample }: { sample?: ImportActions }) {
  const words = useClientWords();
  const [step, setStep] = useState<Step>("file");
  const [fileName, setFileName] = useState("");
  const [csvContent, setCsvContent] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [firstRow, setFirstRow] = useState<string[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [commitRequestId, setCommitRequestId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<UiError | null>(null);

  // Each step replaces the last: the reader and the keyboard follow it.
  const stage = useRef<HTMLHeadingElement>(null);
  const shown = useRef<Step>("file");
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    stage.current?.focus();
  }, [step]);

  async function readFile(file: File | undefined) {
    setLocalError(null);
    setServerError(null);
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setLocalError("Le fichier dépasse 2 Mo. Découpe-le en plusieurs lots.");
      return;
    }

    const bytes = await file.arrayBuffer();
    // « PK »: an Excel or Numbers file is a zip, never readable as text.
    const [first, second] = new Uint8Array(bytes);
    if (first === 0x50 && second === 0x4b) {
      setLocalError(
        "C’est un fichier Excel ou Numbers. Ouvre-le, enregistre-le au format CSV, puis choisis ce nouveau fichier.",
      );
      return;
    }

    const text = decodeCsv(bytes);
    const parsed = parseCsvContent(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setLocalError(
        "Je ne trouve personne dans ce fichier. La première ligne doit donner le nom des colonnes, et chaque ligne suivante une personne.",
      );
      return;
    }
    if (parsed.rows.length > MAX_IMPORT_ROWS) {
      setLocalError(
        `Ce fichier compte ${plural(parsed.rows.length, "personne")}. Le maximum est de ${MAX_IMPORT_ROWS.toLocaleString("fr-FR")} à la fois : coupe-le en plusieurs fichiers.`,
      );
      return;
    }

    setFileName(file.name);
    setCsvContent(text);
    setHeaders(parsed.headers);
    setFirstRow(parsed.rows[0]?.cells ?? []);
    setRowCount(parsed.rows.length);
    setMapping(guessImportMapping(parsed.headers));
    setPreview(null);
    setResult(null);
    setStep("columns");
  }

  const columnOf = (field: ImportField) =>
    headers.findIndex((_, index) => mapping[index] === field);

  function chooseColumn(field: ImportField, column: string) {
    const next: ImportMapping = {};
    headers.forEach((_, index) => {
      next[index] = mapping[index] === field ? null : (mapping[index] ?? null);
    });
    if (column !== "") next[Number(column)] = field;
    setMapping(next);
  }

  async function handlePreview() {
    setLocalError(null);
    setServerError(null);
    const hasContactCol = Object.values(mapping).some(
      (f) => f === "email" || f === "phone",
    );
    if (!hasContactCol) {
      setLocalError(
        "Indique au moins la colonne des emails ou celle des téléphones.",
      );
      return;
    }

    const wireMapping: Record<string, ImportField | null> = {};
    for (const [k, v] of Object.entries(mapping)) {
      wireMapping[String(k)] = v;
    }

    setBusy(true);
    const res = await callAction(() =>
      (sample?.preview ?? previewCrmImportAction)({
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
      (sample?.commit ?? commitCrmImportAction)({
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

  const counts = countByState(result?.rows ?? preview?.rows ?? []);
  const leftOut = counts.conflict + counts.invalid;
  const cellOf = (field: ImportField) =>
    firstRow[columnOf(field)]?.trim() || null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-10">
        <header className="flex flex-col gap-2">
          <Link href="/app/clients" className={quietLink}>
            Retour aux fiches
          </Link>
          <h1 className="font-display text-[34px] leading-none wrap-anywhere text-ink sm:text-[44px]">
            Importer tes {words.clients}
          </h1>
          {step === "file" ? (
            <p className="max-w-prose text-[14.5px] text-ink-muted">
              Depuis ton ancien logiciel, Excel ou Google Contacts. Tu vois tout
              avant, tes fiches actuelles ne changent pas, et personne ne reçoit
              de message.
            </p>
          ) : null}
        </header>

        {localError ? <Notice tone="error">{localError}</Notice> : null}
        {serverError ? (
          <Notice tone="error" title="Import impossible">
            {importError(serverError, step)}
          </Notice>
        ) : null}

        {step === "file" ? (
          <>
            <label
              onDragOver={(event: DragEvent) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event: DragEvent) => {
                event.preventDefault();
                setDragging(false);
                void readFile(event.dataTransfer.files[0]);
              }}
              className={cn(
                box,
                "flex cursor-pointer flex-col items-center gap-6 overflow-hidden px-5 pt-7 pb-8 text-center transition-colors duration-200",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                dragging ? "border-accent" : "hover:border-line-strong",
              )}
            >
              <Crystal />
              <BlankRecords />
              <span
                className={cn(
                  buttonVariants.primary,
                  "relative inline-flex h-14 items-center justify-center rounded-2xl px-6 text-base font-medium max-sm:w-full",
                )}
              >
                {dragging ? "Lâche-le ici" : "Choisir mon fichier"}
              </span>
              <span className="relative -mt-3 text-[13.5px] text-ink-muted">
                Un fichier CSV, jusqu’à 2 000 personnes
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Choisir mon fichier CSV"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void readFile(file);
                }}
                className="sr-only"
              />
            </label>
            <details className="group">
              <summary className={cn(quietLink, "list-none py-2")}>
                Où trouver ce fichier ?
              </summary>
              <ul className="flex max-w-prose flex-col gap-3 pt-2 text-[14.5px] text-ink-soft">
                <li>
                  <strong className="text-ink">Ton ancien logiciel.</strong>{" "}
                  Dans la liste de tes {words.clients}, cherche « Exporter ».
                </li>
                <li>
                  <strong className="text-ink">Excel ou Numbers.</strong>{" "}
                  Enregistre ou exporte ton tableau au format CSV.
                </li>
                <li>
                  <strong className="text-ink">Google Contacts.</strong> Sur
                  ordinateur, « Exporter », puis « CSV Google ».
                </li>
              </ul>
            </details>
          </>
        ) : null}

        {step === "columns" ? (
          <>
            <StepTitle
              ref={stage}
              title="La première fiche"
              text="Elle se remplit avec la première ligne de ton fichier. Si quelque chose n’est pas à sa place, change la colonne en dessous."
            />
            <div className={cn(box, "flex items-start gap-4 p-5")}>
              <Crystal />
              <Monogram
                size="lg"
                firstName={cellOf("firstName") ?? cellOf("lastName") ?? "?"}
                lastName={cellOf("firstName") ? cellOf("lastName") : null}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1 text-[14.5px] text-ink-soft">
                <p className="font-display text-[26px] leading-tight wrap-anywhere text-ink">
                  {[cellOf("firstName"), cellOf("lastName")]
                    .filter(Boolean)
                    .join(" ") || "Sans nom"}
                </p>
                {(["email", "phone", "tags"] as const).map((field) =>
                  cellOf(field) ? (
                    <p key={field} className="wrap-anywhere">
                      {cellOf(field)}
                    </p>
                  ) : null,
                )}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {IMPORT_FIELDS.map((field) => (
                <SelectField
                  key={field}
                  label={FIELD_LABELS[field]}
                  value={columnOf(field) < 0 ? "" : columnOf(field)}
                  onChange={(event) => chooseColumn(field, event.target.value)}
                >
                  <option value="">Pas dans mon fichier</option>
                  {headers.map((header, index) => (
                    <option key={index} value={index}>
                      {header || `Colonne ${index + 1}`}
                    </option>
                  ))}
                </SelectField>
              ))}
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setLocalError(null);
                  setServerError(null);
                  setStep("file");
                }}
              >
                Changer de fichier
              </Button>
              <Button
                state={busy ? "loading" : "idle"}
                loadingLabel="Vérification…"
                onClick={handlePreview}
              >
                Vérifier {plural(rowCount, "ligne")}
              </Button>
            </div>
          </>
        ) : null}

        {step === "preview" && preview ? (
          <>
            <StepTitle
              ref={stage}
              title={
                counts.create
                  ? plural(counts.create, "nouvelle fiche", "nouvelles fiches")
                  : "Aucune nouvelle fiche"
              }
              text="Rien n’est encore créé."
            />
            <Shares counts={counts} total={preview.rows.length} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setServerError(null);
                  setStep("columns");
                }}
              >
                Revoir les colonnes
              </Button>
              {counts.create ? (
                <Button
                  state={busy ? "loading" : "idle"}
                  loadingLabel="Import en cours…"
                  onClick={handleCommit}
                >
                  Importer {plural(counts.create, "fiche")}
                </Button>
              ) : null}
            </div>
            <Rows
              title="Laissées de côté"
              rows={preview.rows.filter(
                (row) => row.state === "conflict" || row.state === "invalid",
              )}
            />
            <Rows
              title="Nouvelles fiches"
              rows={preview.rows.filter((row) => row.state === "create")}
            />
          </>
        ) : null}

        {step === "done" && result ? (
          <>
            <StepTitle
              ref={stage}
              title={
                counts.create
                  ? plural(counts.create, "fiche ajoutée", "fiches ajoutées")
                  : "Aucune fiche ajoutée"
              }
              text={
                leftOut
                  ? "Import terminé. Garde la liste des lignes laissées de côté pour les reprendre à la main."
                  : "Import terminé. Tout le monde est là."
              }
            />
            <Shares counts={counts} total={result.rows.length} done />
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              {leftOut ? (
                <Button
                  variant="secondary"
                  onClick={() => downloadUnimportedReport(result.rows)}
                >
                  Télécharger {plural(leftOut, "ligne")}
                </Button>
              ) : null}
              <Link
                href="/app/clients"
                className={cn(
                  buttonVariants.primary,
                  "inline-flex h-14 items-center justify-center rounded-2xl px-6 text-base font-medium",
                )}
              >
                Voir mes {words.clients}
              </Link>
            </div>
            <Rows
              title="Laissées de côté"
              rows={result.rows.filter(
                (row) => row.state === "conflict" || row.state === "invalid",
              )}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function importError(error: UiError, step: Step) {
  if (error.code === "validation_error")
    return (
      Object.values(error.fieldErrors ?? {})
        .flat()
        .join(" ") || "Vérifie ton fichier CSV."
    );
  if (step === "preview" && error.code === "network")
    return "La connexion a coupé. Appuie encore sur Importer : rien ne sera créé en double.";
  if (step === "preview" && error.code === "rate_limited")
    return "Tu as atteint 5 000 fiches importées en 24 heures. Reprends demain : aucune fiche de ce fichier n’a été créée.";
  return describeError(error).message;
}

function StepTitle({
  ref,
  title,
  text,
}: {
  ref: React.Ref<HTMLHeadingElement>;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 pt-2">
      <h2
        ref={ref}
        tabIndex={-1}
        className="font-display text-[28px] leading-tight text-ink tabular-nums outline-none sm:text-[34px]"
      >
        {title}
      </h2>
      <p className="max-w-prose text-[14.5px] text-ink-muted">{text}</p>
    </div>
  );
}

/** The records to come, still blank: what the file will fill. */
function BlankRecords() {
  return (
    <span aria-hidden="true" className="relative flex w-full max-w-sm flex-col">
      {[52, 38, 46].map((width, index) => (
        <span
          key={width}
          className="flex items-center gap-3.5 border-line py-3 not-last:border-b"
          style={{ opacity: 1 - index * 0.3 }}
        >
          <span className="size-10 shrink-0 rounded-full bg-accent-soft" />
          <span className="flex flex-1 flex-col gap-2">
            <span
              className="h-2 rounded-full bg-line-strong"
              style={{ width: `${width}%` }}
            />
            <span
              className="h-1.5 rounded-full bg-line"
              style={{ width: `${width + 22}%` }}
            />
          </span>
        </span>
      ))}
    </span>
  );
}

/** What becomes of the file, as shares of one bar and in words. */
function Shares({
  counts,
  total,
  done = false,
}: {
  counts: ReturnType<typeof countByState>;
  total: number;
  done?: boolean;
}) {
  const shares = [
    {
      count: counts.create,
      color: "bg-accent",
      label: done ? "ajoutées" : "à créer",
    },
    {
      count: counts.unchanged,
      color: "bg-line-strong",
      label: "déjà dans tes fiches",
    },
    {
      count: counts.conflict + counts.invalid,
      color: "bg-ink",
      label: "de côté",
    },
  ].filter(({ count }) => count > 0);
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="flex h-3 gap-1">
        {shares.map(({ count, color, label }) => (
          <span
            key={label}
            className={cn("min-w-3 rounded-full", color)}
            style={{ flexGrow: count / total }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-ink-soft">
        {shares.map(({ count, color, label }) => (
          <li key={label} className="flex items-center gap-2 tabular-nums">
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", color)}
            />
            {count.toLocaleString("fr-FR")} {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Rows({
  title,
  rows,
}: {
  title: string;
  rows: readonly ImportRowDto[];
}) {
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2 pt-3">
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      <ul className={box}>
        <Crystal />
        {rows.slice(0, SHOWN).map((row) => (
          <li
            key={row.rowNumber}
            className="relative flex items-center gap-3.5 border-line px-4 py-3 not-last:border-b"
          >
            <Monogram firstName={row.displayName} lastName={null} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[16px] font-semibold wrap-anywhere text-ink">
                {row.displayName}
              </span>
              {row.reason ? (
                <span className="text-[14px] text-ink-muted">
                  Ligne {row.rowNumber} : {IMPORT_REASON_LABELS[row.reason]}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN ? (
        <p className="text-[13.5px] text-ink-muted">
          et {plural(rows.length - SHOWN, "autre")}
        </p>
      ) : null}
    </section>
  );
}
