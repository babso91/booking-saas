import { z } from "zod";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "tags",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportMapping = Record<number, ImportField | null>;

export type RowState = "create" | "unchanged" | "conflict" | "invalid";

export type RowReason =
  | "duplicate_in_file"
  | "existing_contact"
  | "shared_phone"
  | "missing_contact"
  | "invalid_email"
  | "contact_changed"
  | null;

export type ImportRowDto = {
  /** Line number in the CSV file (header = 1, first data row = 2). */
  rowNumber: number;
  state: RowState;
  reason: RowReason;
  displayName: string;
};

export type ImportPreviewDto = {
  jobId: string;
  mappingVersion: string;
  rows: ImportRowDto[];
};

export type ImportResultDto = {
  status: "completed" | "completed_with_errors";
  rows: ImportRowDto[];
};

export const importFieldSchema = z.enum(IMPORT_FIELDS);

export const importMappingSchema = z.record(
  z.string().regex(/^[0-9]+$/),
  importFieldSchema.nullable(),
);

export const previewCrmImportSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  content: z
    .string()
    .min(1, "Le fichier CSV est vide.")
    .max(MAX_IMPORT_BYTES, "Le fichier dépasse 2 Mo."),
  mapping: importMappingSchema,
});

export type PreviewCrmImportInput = z.output<typeof previewCrmImportSchema>;

export const commitCrmImportSchema = z.object({
  jobId: z.uuid(),
  mappingVersion: z.string().trim().min(8).max(128),
  requestId: z.uuid(),
});

export type CommitCrmImportInput = z.output<typeof commitCrmImportSchema>;

export const IMPORT_REASON_LABELS: Record<NonNullable<RowReason>, string> = {
  duplicate_in_file: "même e-mail qu’une ligne plus haut",
  existing_contact: "ce contact existe déjà",
  shared_phone: "téléphone seul déjà utilisé : à examiner",
  missing_contact: "ni e-mail ni téléphone",
  invalid_email: "e-mail invalide",
  contact_changed: "une fiche a été créée entre-temps : à examiner",
};

export const IMPORT_STATE_LABELS: Record<RowState, string> = {
  create: "Nouvelle",
  unchanged: "Déjà là",
  conflict: "À examiner",
  invalid: "Ignorée",
};
