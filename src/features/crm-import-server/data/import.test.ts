import { describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  commitCrmImport,
  computeMappingVersion,
  previewCrmImport,
} from "./import";

describe("CRM import DAL", () => {
  it("computes deterministic mappingVersion that changes when mapping changes", () => {
    const csv = "Prénom;Email\nNadia;nadia@example.com";
    const v1 = computeMappingVersion("planity.csv", csv, {
      0: "firstName",
      1: "email",
    });
    const v2 = computeMappingVersion("planity.csv", csv, {
      0: "lastName",
      1: "email",
    });
    expect(v1).not.toBe(v2);
    expect(v1).toHaveLength(32);
  });

  it("calls preview_crm_import with parsed rows and commit_crm_import with requestId", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          jobId: "11111111-1111-4111-8111-111111111111",
          mappingVersion: "abc123456789",
          rows: [
            {
              rowNumber: 2,
              state: "create",
              reason: null,
              displayName: "Nadia Ben",
            },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          status: "completed",
          rows: [
            {
              rowNumber: 2,
              state: "create",
              reason: null,
              displayName: "Nadia Ben",
            },
          ],
        },
        error: null,
      });

    const mockClient = { rpc } as unknown as AppSupabaseClient;

    const preview = await previewCrmImport(
      mockClient,
      "22222222-2222-4222-8222-222222222222",
      {
        fileName: "planity.csv",
        content: "Prénom;Nom;Email\nNadia;Ben;nadia@example.com",
        mapping: { "0": "firstName", "1": "lastName", "2": "email" },
      },
    );

    expect(preview.rows).toHaveLength(1);
    expect(rpc).toHaveBeenNthCalledWith(
      1,
      "preview_crm_import",
      expect.objectContaining({
        p_file_name: "planity.csv",
        p_rows: [
          expect.objectContaining({
            rowNumber: 2,
            firstName: "Nadia",
            lastName: "Ben",
            email: "nadia@example.com",
          }),
        ],
      }),
    );

    const committed = await commitCrmImport(
      mockClient,
      "22222222-2222-4222-8222-222222222222",
      {
        jobId: preview.jobId,
        mappingVersion: preview.mappingVersion,
        requestId: "33333333-3333-4333-8333-333333333333",
      },
    );

    expect(committed.status).toBe("completed");
    expect(rpc).toHaveBeenNthCalledWith(2, "commit_crm_import", {
      p_business_id: "22222222-2222-4222-8222-222222222222",
      p_job_id: "11111111-1111-4111-8111-111111111111",
      p_mapping_version: "abc123456789",
      p_request_id: "33333333-3333-4333-8333-333333333333",
    });
  });

  it("rejects empty / header-only CSV files before calling Supabase", async () => {
    const rpc = vi.fn();
    const mockClient = { rpc } as unknown as AppSupabaseClient;

    await expect(
      previewCrmImport(mockClient, "22222222-2222-4222-8222-222222222222", {
        fileName: "empty.csv",
        content: "Prénom;Email\n",
        mapping: { "0": "firstName", "1": "email" },
      }),
    ).rejects.toThrow();

    expect(rpc).not.toHaveBeenCalled();
  });
});
