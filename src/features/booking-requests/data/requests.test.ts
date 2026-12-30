import { describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  BOOKING_PHOTO_BUCKET,
  createBookingRequestWithPhotos,
} from "./requests";

const VALID_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

const BASE_INPUT = {
  slug: "atelier-encre",
  serviceId: "11111111-1111-4111-8111-111111111111",
  startsAt: "2026-12-20T14:00:00+01:00",
  requestId: "22222222-2222-4222-8222-222222222222",
  firstName: "Lucas",
  email: "lucas@example.com",
  optionChoiceIds: [],
};

describe("createBookingRequestWithPhotos", () => {
  it("rolls back uploaded storage photos if the SQL RPC fails", async () => {
    const uploaded: string[] = [];
    const removed: string[][] = [];

    const mockClient = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: "33333333-3333-4333-8333-333333333333" },
              error: null,
            }),
          }),
        }),
      }),
      storage: {
        from: vi.fn().mockReturnValue({
          upload: vi.fn().mockImplementation(async (path: string) => {
            uploaded.push(path);
            return { error: null };
          }),
          remove: vi.fn().mockImplementation(async (paths: string[]) => {
            removed.push(paths);
            return { error: null };
          }),
        }),
      },
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "P0002", message: "service_not_found" },
      }),
    } as unknown as AppSupabaseClient;

    await expect(
      createBookingRequestWithPhotos(mockClient, BASE_INPUT, [
        { bytes: VALID_JPEG },
      ]),
    ).rejects.toThrow();

    expect(mockClient.storage.from).toHaveBeenCalledWith(BOOKING_PHOTO_BUCKET);
    expect(uploaded).toHaveLength(1);
    expect(removed).toEqual([uploaded]);
  });

  it("rejects spoofed non-image bytes before touching Supabase", async () => {
    const fromSpy = vi.fn();
    const mockClient = { from: fromSpy } as unknown as AppSupabaseClient;

    await expect(
      createBookingRequestWithPhotos(mockClient, BASE_INPUT, [
        { bytes: new TextEncoder().encode("<script>alert(1)</script>") },
      ]),
    ).rejects.toThrow();

    expect(fromSpy).not.toHaveBeenCalled();
  });
});
