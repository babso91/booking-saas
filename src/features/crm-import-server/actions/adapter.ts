"use client";

import { callAction } from "@/features/auth/client/call-action";

import {
  commitCrmImportAction,
  previewCrmImportAction,
} from "./import";
import type {
  ImportMapping,
  ImportPreviewDto,
  ImportResultDto,
} from "../schemas/import";

export type DropInImportResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string } };

/**
 * Drop-in adapter matching `CrmImportActions` from `docs/CRM_IMPORT_PROPOSAL.md`
 * (`origin/ui/m3-import`), so Claude UI's import wizard can switch from
 * in-memory actions to the real PostgreSQL backend in one line.
 */
export function createServerCrmImportActions() {
  return {
    async preview(input: {
      fileName: string;
      content: string;
      mapping: ImportMapping;
    }): Promise<DropInImportResult<ImportPreviewDto>> {
      const wireMapping: Record<string, ImportMapping[number]> = {};
      for (const [k, v] of Object.entries(input.mapping)) {
        wireMapping[String(k)] = v;
      }
      const res = await callAction(() =>
        previewCrmImportAction({
          fileName: input.fileName,
          content: input.content,
          mapping: wireMapping,
        }),
      );
      if (res.ok) return { ok: true, data: res.data };
      return { ok: false, error: { code: res.error.code } };
    },

    async commit(input: {
      jobId: string;
      mappingVersion: string;
      requestId: string;
    }): Promise<DropInImportResult<ImportResultDto>> {
      const res = await callAction(() => commitCrmImportAction(input));
      if (res.ok) return { ok: true, data: res.data };
      return { ok: false, error: { code: res.error.code } };
    },
  };
}
