import type {
  commitCrmImportAction,
  previewCrmImportAction,
} from "@/features/crm-import-server/actions/import";
import {
  applyImportMapping,
  parseCsvContent,
} from "@/features/crm-import-server/lib/csv-parser";
import type {
  ImportRowDto,
  PreviewCrmImportInput,
} from "@/features/crm-import-server/schemas/import";

// The preview sorts the chosen file itself: nothing is sent nor created.

export function sampleImport(knownEmails: readonly (string | null)[]) {
  const known = new Set(knownEmails);
  let rows: ImportRowDto[] = [];
  const preview: typeof previewCrmImportAction = async (input) => {
    const { content, mapping } = input as PreviewCrmImportInput;
    const seen = new Set<string>();
    rows = applyImportMapping(parseCsvContent(content), mapping).map(
      ({ rowNumber, firstName, lastName, email, phone }) => {
        const row = {
          rowNumber,
          displayName:
            [firstName, lastName].filter(Boolean).join(" ") ||
            email ||
            phone ||
            `Ligne ${rowNumber}`,
        };
        if (!email && !phone)
          return { ...row, state: "invalid", reason: "missing_contact" };
        if (email && seen.has(email))
          return { ...row, state: "conflict", reason: "duplicate_in_file" };
        if (email) seen.add(email);
        return email && known.has(email)
          ? { ...row, state: "unchanged", reason: "existing_contact" }
          : { ...row, state: "create", reason: null };
      },
    );
    return { ok: true, data: { jobId: "", mappingVersion: "", rows } };
  };
  const commit: typeof commitCrmImportAction = async () => ({
    ok: true,
    data: { status: "completed", rows },
  });
  return { preview, commit };
}
