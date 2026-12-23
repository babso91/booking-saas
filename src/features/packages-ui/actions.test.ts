import { beforeEach, describe, expect, it, vi } from "vitest";

const searchAgendaClientsMock = vi.fn();

vi.mock("@/features/businesses/actions/run-business-action", () => ({
  runBusinessAction: async (
    schema: { safeParse: (i: unknown) => { success: boolean; data?: unknown } },
    input: unknown,
    handler: (
      ctx: { client: unknown; businessId: string },
      data: unknown,
    ) => Promise<unknown>,
  ) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: { code: "validation_error", message: "bad" } };
    }
    const data = await handler(
      { client: {}, businessId: "biz-1" },
      parsed.data,
    );
    return { ok: true, data };
  },
}));

vi.mock("@/features/agenda/data/lookups", () => ({
  searchAgendaClients: (...args: unknown[]) => searchAgendaClientsMock(...args),
}));

import { searchClientsUiAction } from "./actions";

describe("packages-ui searchClientsUiAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("delegates multi-word queries like 'Inès Martin' to searchAgendaClients", async () => {
    searchAgendaClientsMock.mockResolvedValueOnce([
      {
        id: "11111111-1111-4111-8111-111111111111",
        displayName: "Inès Martin",
        email: "ines@example.com",
        phone: null,
      },
    ]);

    const res = await searchClientsUiAction({ query: "Inès Martin" });
    expect(searchAgendaClientsMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ businessId: "biz-1" }),
      "Inès Martin",
    );
    expect(res).toEqual({
      ok: true,
      data: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          displayName: "Inès Martin",
        },
      ],
    });
  });
});
