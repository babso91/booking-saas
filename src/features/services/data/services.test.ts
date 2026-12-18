import { describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import { createService, duplicateService } from "./services";

const BUSINESS_ID = "10000000-0000-4000-8000-000000000001";
const SERVICE_ID = "20000000-0000-4000-8000-000000000001";
const SOURCE_SERVICE_ID = "20000000-0000-4000-8000-000000000002";
const REQUEST_ID = "30000000-0000-4000-8000-000000000001";

function makeServiceRow(isMobile: boolean) {
  return {
    id: SERVICE_ID,
    name: "Pose complète",
    description: null,
    duration_minutes: 60,
    price_cents: 6500,
    active: true,
    is_mobile: isMobile,
    display_order: 2,
    version: isMobile ? 2 : 1,
    category_id: null,
  };
}

function createFakeClient(opts: {
  rpcStatus?: "created" | "replayed" | "deleted";
  travelEnabled: boolean | null;
  hasOtherLocalService: boolean;
  sourceIsMobile?: boolean;
}) {
  const updateCalls: Array<Record<string, unknown>> = [];

  const client = {
    rpc: vi.fn(() => ({
      single: vi.fn().mockResolvedValue({
        data: {
          status: opts.rpcStatus ?? "created",
          service_id: SERVICE_ID,
        },
        error: null,
      }),
    })),
    from: vi.fn((table: string) => {
      if (table === "business_travel_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data:
                  opts.travelEnabled === null
                    ? null
                    : { enabled: opts.travelEnabled },
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === "services") {
        return {
          select: (columns: string) => ({
            eq: () => ({
              neq: () => ({
                eq: () => ({
                  limit: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: opts.hasOtherLocalService
                        ? { id: "local-service-1" }
                        : null,
                      error: null,
                    }),
                  }),
                }),
              }),
              eq: (_col: string, idValue: string) => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data:
                    columns === "is_mobile" && idValue === SOURCE_SERVICE_ID
                      ? { is_mobile: Boolean(opts.sourceIsMobile) }
                      : makeServiceRow(false),
                  error: null,
                }),
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            updateCalls.push(patch);
            return {
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: makeServiceRow(Boolean(patch.is_mobile)),
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };

  return {
    client: client as unknown as AppSupabaseClient,
    updateCalls,
  };
}

describe("createService — default is_mobile in mobile-only mode", () => {
  const baseInput = {
    requestId: REQUEST_ID,
    name: "Pose complète",
    description: null,
    durationMinutes: 60,
    priceCents: 6500,
    active: true,
  };

  it("sets is_mobile = true by default when the pro is in 'À domicile' mode (all other services mobile)", async () => {
    const { client, updateCalls } = createFakeClient({
      travelEnabled: true,
      hasOtherLocalService: false,
    });

    const created = await createService(client, BUSINESS_ID, baseInput);

    expect(created.isMobile).toBe(true);
    expect(updateCalls).toEqual([{ is_mobile: true }]);
  });

  it("keeps is_mobile = false by default when the pro is in 'Les deux' mode (at least one local service)", async () => {
    const { client, updateCalls } = createFakeClient({
      travelEnabled: true,
      hasOtherLocalService: true,
    });

    const created = await createService(client, BUSINESS_ID, baseInput);

    expect(created.isMobile).toBe(false);
    expect(updateCalls).toEqual([]);
  });

  it("keeps is_mobile = false by default when travel mode is disabled", async () => {
    const { client, updateCalls } = createFakeClient({
      travelEnabled: false,
      hasOtherLocalService: false,
    });

    const created = await createService(client, BUSINESS_ID, baseInput);

    expect(created.isMobile).toBe(false);
    expect(updateCalls).toEqual([]);
  });

  it("respects an explicit isMobile: false even in 'À domicile' mode", async () => {
    const { client, updateCalls } = createFakeClient({
      travelEnabled: true,
      hasOtherLocalService: false,
    });

    const created = await createService(client, BUSINESS_ID, {
      ...baseInput,
      isMobile: false,
    });

    expect(created.isMobile).toBe(false);
    expect(updateCalls).toEqual([]);
  });

  it("does not overwrite is_mobile on an idempotent replay", async () => {
    const { client, updateCalls } = createFakeClient({
      rpcStatus: "replayed",
      travelEnabled: true,
      hasOtherLocalService: false,
    });

    const replayed = await createService(client, BUSINESS_ID, baseInput);

    expect(replayed.isMobile).toBe(false);
    expect(updateCalls).toEqual([]);
  });

  it("preserves is_mobile = true when duplicating a mobile service", async () => {
    const { client, updateCalls } = createFakeClient({
      travelEnabled: true,
      hasOtherLocalService: false,
      sourceIsMobile: true,
    });

    const copy = await duplicateService(client, BUSINESS_ID, {
      requestId: REQUEST_ID,
      serviceId: SOURCE_SERVICE_ID,
    });

    expect(copy.isMobile).toBe(true);
    expect(updateCalls).toEqual([{ is_mobile: true }]);
  });
});
