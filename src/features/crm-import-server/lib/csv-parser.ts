import type {
  ImportField,
  ImportMapping,
  ImportRowDto,
} from "../schemas/import";
import { IMPORT_REASON_LABELS, IMPORT_STATE_LABELS } from "../schemas/import";

export type ParsedCsv = {
  delimiter: "," | ";";
  headers: string[];
  rows: Array<{ rowNumber: number; cells: string[] }>;
};

export type MappedImportRow = {
  rowNumber: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  tags?: string;
};

/**
 * Detects whether a CSV uses `;` (French Excel / Planity exports) or `,`.
 */
export function detectCsvDelimiter(content: string): "," | ";" {
  const clean = content.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  let commas = 0;
  let semis = 0;
  let inQuotes = false;

  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commas += 1;
      else if (ch === ";") semis += 1;
    }
  }

  return semis >= commas && semis > 0 ? ";" : ",";
}

/**
 * RFC 4180 compliant CSV parser handling UTF-8 BOM, quoted fields, escaped quotes,
 * embedded newlines, and `;` or `,` delimiters.
 */
export function parseCsvContent(rawContent: string): ParsedCsv {
  const content = rawContent.replace(/^\uFEFF/, "");
  const delimiter = detectCsvDelimiter(content);

  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i]!;
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    records.push(row);
  }

  const nonEmpty = records.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length === 0) {
    return { delimiter, headers: [], rows: [] };
  }

  const headers = nonEmpty[0]!.map((h) => h.trim());
  const rows = nonEmpty.slice(1).map((cells, idx) => ({
    rowNumber: idx + 2,
    cells,
  }));

  return { delimiter, headers, rows };
}

function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Best-effort column auto-mapping tuned for Planity, Fresha, Treatwell, Excel,
 * and Google Contacts French/English exports. Never assigns the same field twice.
 */
export function guessImportMapping(headers: readonly string[]): ImportMapping {
  const mapping: ImportMapping = {};
  const assigned = new Set<ImportField>();

  headers.forEach((header, idx) => {
    const norm = normalizeHeader(header);
    let candidate: ImportField | null = null;

    if (
      /^(prenom|first name|firstname|given name|client first)$/.test(norm) ||
      norm.includes("prenom")
    ) {
      candidate = "firstName";
    } else if (
      /^(nom|nom de famille|last name|lastname|family name|surname)$/.test(norm)
    ) {
      candidate = "lastName";
    } else if (
      norm.includes("email") ||
      norm.includes("e mail") ||
      norm.includes("courriel") ||
      norm === "mail"
    ) {
      candidate = "email";
    } else if (
      norm.includes("tel") ||
      norm.includes("phone") ||
      norm.includes("mobile") ||
      norm.includes("portable") ||
      norm.includes("gsm")
    ) {
      candidate = "phone";
    } else if (
      norm.includes("note") ||
      norm.includes("tag") ||
      norm.includes("comment") ||
      norm.includes("memo") ||
      norm.includes("remarque")
    ) {
      candidate = "tags";
    }

    if (candidate && !assigned.has(candidate)) {
      assigned.add(candidate);
      mapping[idx] = candidate;
    } else {
      mapping[idx] = null;
    }
  });

  return mapping;
}

export function applyImportMapping(
  parsed: ParsedCsv,
  mapping: ImportMapping,
): MappedImportRow[] {
  return parsed.rows.map((row) => {
    const mapped: MappedImportRow = { rowNumber: row.rowNumber };
    for (const [colIndexStr, field] of Object.entries(mapping)) {
      if (!field) continue;
      const colIndex = Number(colIndexStr);
      const raw = row.cells[colIndex]?.trim();
      if (!raw) continue;
      mapped[field] = raw;
    }
    return mapped;
  });
}

/**
 * Neutralizes CSV formula-injection prefixes (`= + - @ \t \r`) when exporting
 * downloadable reports for Excel / LibreOffice / Google Sheets.
 */
export function neutralizeCsvFormulaCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[;"\r\n,]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates a downloadable French CSV report (`;`-separated with UTF-8 BOM)
 * listing all unimported rows (`conflict` and `invalid`) so no client is ever lost.
 */
export function buildUnimportedReportCsv(
  rows: readonly ImportRowDto[],
): string {
  const unimported = rows.filter(
    (r) => r.state === "conflict" || r.state === "invalid",
  );
  const header = ["Ligne", "Contact", "Statut", "Raison"].join(";");
  const lines = unimported.map((r) =>
    [
      String(r.rowNumber),
      neutralizeCsvFormulaCell(r.displayName),
      neutralizeCsvFormulaCell(IMPORT_STATE_LABELS[r.state]),
      neutralizeCsvFormulaCell(r.reason ? IMPORT_REASON_LABELS[r.reason] : ""),
    ].join(";"),
  );
  return `\uFEFF${[header, ...lines].join("\r\n")}`;
}

/** French Excel saves its CSV in Windows-1252: read as UTF-8, « Zoé » would be saved broken. */
export function decodeCsv(bytes: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
