import { expect, it, vi } from "vitest";
import { GET } from "./route";
const { rpc, session } = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock("@/features/auth/data/guards", () => ({
  currentSessionState: session,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ rpc }),
}));
const id = "e5791c4c-e6e3-469e-94be-d95b037cf40d";
const appointment = "17404d2c-7f57-488b-a237-18a2abf9b9af";
const read = () =>
  GET(
    new Request(
      "http://localhost/api/client-receipts?id=" +
        id +
        "&kind=visit&appointment=" +
        appointment,
    ),
  );
const owner = { status: "ready", business: { role: "owner", id: "business" } };
it("serves only the requested file privately using the current business", async () => {
  session.mockResolvedValue(owner);
  rpc.mockResolvedValue({
    data: {
      id,
      state: "ready",
      base64: Buffer.from("%PDF-example").toString("base64"),
    },
  });
  const response = await read();
  expect(rpc).toHaveBeenCalledWith("receipt_read", {
    p_business_id: "business",
    p_appointment_id: appointment,
    p_kind: "visit",
  });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("content-disposition")).toContain("attachment");
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(await response.text()).toBe("%PDF-example");
});
it("refuses other roles, stale links and incomplete renderings", async () => {
  for (const role of ["admin", "practitioner"]) {
    session.mockResolvedValue({ status: "ready", business: { role } });
    expect((await read()).status).toBe(404);
  }
  session.mockResolvedValue(owner);
  for (const data of [
    null,
    { id, state: "pending" },
    { id: appointment, state: "ready", base64: "YQ==" },
  ]) {
    rpc.mockResolvedValue({ data });
    expect((await read()).status).toBe(404);
  }
});
