import "server-only";

import { createHash } from "node:crypto";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import { applyImportMapping, parseCsvContent } from "../lib/csv-parser";
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  type CommitCrmImportInput,
  type ImportMapping,
  type ImportPreviewDto,
  type ImportResultDto,
  type ImportRowDto,
  type PreviewCrmImportInput,
} from "../schemas/import";

type UntypedSupabase = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
};

export function computeMappingVersion(
  fileName: string,
  content: string,
  mapping: ImportMapping,
): string {
  const canonicalMapping = Object.keys(mapping)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => `${k}:${mapping[Number(k)] ?? ""}`)
    .join("|");

  return createHash("sha256")
    .update(fileName)
    .update("\0")
    .update(canonicalMapping)
    .update("\0")
    .update(content)
    .digest("hex")
    .slice(0, 32);
}

export function computeRowDigest(row: Record<string, unknown>): string {
  return createHash("sha256")
    .update(JSON.stringify(row))
    .digest("hex")
    .slice(0, 32);
}

/**
 * Server-side CSV preview: re-parses the CSV, validates limits, computes
 * digests, and evaluates each row against `public.clients` without writing to
 * `public.clients`.
 */
export async function previewCrmImport(
  client: AppSupabaseClient,
  businessId: string,
  input: PreviewCrmImportInput,
): Promise<ImportPreviewDto> {
  if (Buffer.byteLength(input.content, "utf8") > MAX_IMPORT_BYTES) {
    throw new AppException("validation_error", {
      fieldErrors: { file: ["Le fichier dépasse 2 Mo (file_too_large)."] },
    });
  }

  const parsed = parseCsvContent(input.content);
  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    throw new AppException("validation_error", {
      fieldErrors: {
        file: [
          "Le fichier ne contient aucune ligne exploitable (file_unreadable).",
        ],
      },
    });
  }

  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw new AppException("validation_error", {
      fieldErrors: {
        file: [
          `Maximum ${MAX_IMPORT_ROWS} contacts par import (file_too_large).`,
        ],
      },
    });
  }

  const numericMapping: ImportMapping = {};
  for (const [key, field] of Object.entries(input.mapping)) {
    numericMapping[Number(key)] = field;
  }

  const mappedRows = applyImportMapping(parsed, numericMapping);
  const mappingVersion = computeMappingVersion(
    input.fileName,
    input.content,
    numericMapping,
  );

  const payloadRows = mappedRows.map((row) => ({
    rowNumber: row.rowNumber,
    firstName: row.firstName ?? null,
    lastName: row.lastName ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    tags: row.tags ?? null,
    digest: computeRowDigest(row),
  }));

  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("preview_crm_import", {
    p_business_id: businessId,
    p_file_name: input.fileName,
    p_mapping_version: mappingVersion,
    p_rows: payloadRows,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const result = data as {
    jobId: string;
    mappingVersion: string;
    rows: ImportRowDto[];
  } | null;

  if (!result) {
    throw new AppException("internal", {
      message: "CRM import preview returned no data.",
    });
  }

  return {
    jobId: result.jobId,
    mappingVersion: result.mappingVersion,
    rows: Array.isArray(result.rows) ? result.rows : [],
  };
}

/**
 * Commits a previously previewed import job row by row, re-checking
 * `public.clients` on each row. Idempotent by `requestId`.
 */
export async function commitCrmImport(
  client: AppSupabaseClient,
  businessId: string,
  input: CommitCrmImportInput,
): Promise<ImportResultDto> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("commit_crm_import", {
    p_business_id: businessId,
    p_job_id: input.jobId,
    p_mapping_version: input.mappingVersion,
    p_request_id: input.requestId,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const result = data as {
    status: "completed" | "completed_with_errors";
    rows: ImportRowDto[];
  } | null;

  if (!result) {
    throw new AppException("internal", {
      message: "CRM import commit returned no data.",
    });
  }

  return {
    status: result.status,
    rows: Array.isArray(result.rows) ? result.rows : [],
  };
}
