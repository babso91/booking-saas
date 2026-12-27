// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { UiError } from "@/features/auth/client/call-action";

import type { GrowthRulesDto } from "../growth/data";
import { growthRulesSchema } from "../growth/schemas";
import { GrowthSection } from "./growth-section";

const { read, write } = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn() }));
vi.mock("../client/loyalty-actions", () => ({
  useLoyaltyActions: () => ({
    getLoyaltyGrowthRulesAction: read,
    setLoyaltyGrowthRulesAction: write,
  }),
}));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (code: string) => ({
  ok: false as const,
  error: { code, message: "backend text never shown" } as UiError,
});
const saved: GrowthRulesDto = {
  tiers: [{ id: "t5", name: "Habitué", threshold: 5, perk: "Café offert" }],
  windowDays: 365,
  referralPoints: null,
  version: 3,
};

beforeEach(() => {
  read.mockReset().mockResolvedValue(ok(saved));
  write.mockReset();
});

const show = (programActive = true) =>
  render(<GrowthSection programActive={programActive} />);
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

it("starts from a ladder that is ready, and sends it whole", async () => {
  read.mockResolvedValue(
    ok({ tiers: [], windowDays: 365, referralPoints: null, version: 0 }),
  );
  write.mockImplementation(async (input) =>
    ok({ ...growthRulesSchema.parse(input), version: 1 }),
  );
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Commencer avec trois niveaux" }),
  );
  fireEvent.click(screen.getByRole("switch", { name: /Proposer/ }));
  save();
  await screen.findByText("Niveaux et parrainage enregistrés.");
  expect(write).toHaveBeenCalledExactlyOnceWith({
    tiers: [
      { name: "Fidèle", threshold: 3, perk: null },
      { name: "Complice", threshold: 8, perk: null },
      { name: "Privilège", threshold: 15, perk: null },
    ],
    windowDays: 365,
    referralPoints: 50,
    expectedVersion: 0,
  });
  // Saved: nothing left to save.
  expect(screen.queryByRole("button", { name: "Enregistrer" })).toBeNull();
});

it("a wrong number is said beside it, focused, and nothing leaves", async () => {
  show();
  const field = await screen.findByLabelText("Dès");
  fireEvent.change(field, { target: { value: "0" } });
  save();
  expect(await screen.findByText("De 1 à 500.")).toBeTruthy();
  expect(document.activeElement).toBe(field);
  expect(write).not.toHaveBeenCalled();
});

it("changed elsewhere: shows what it is now, and keeps hers if she says so", async () => {
  const current = { ...saved, version: 4, referralPoints: 20 };
  write.mockResolvedValueOnce(fail("version_conflict"));
  show();
  fireEvent.change(await screen.findByLabelText("Nom"), {
    target: { value: "Fidèle" },
  });
  read.mockResolvedValue(ok(current));
  save();
  expect(
    (await screen.findByText(/Rien n’a été enregistré/)).textContent,
  ).toMatch(/Habitué dès 5.visites ; parrainage proposé/);

  write.mockResolvedValueOnce(ok({ ...current, version: 5 }));
  fireEvent.click(screen.getByRole("button", { name: "Garder mes réglages" }));
  save();
  await screen.findByText("Niveaux et parrainage enregistrés.");
  expect(write).toHaveBeenLastCalledWith(
    expect.objectContaining({
      expectedVersion: 4,
      tiers: [{ name: "Fidèle", threshold: 5, perk: "Café offert" }],
    }),
  );
});

it("without a programme, says the referral waits for it", async () => {
  read.mockResolvedValue(ok({ ...saved, referralPoints: 50 }));
  show(false);
  expect(
    await screen.findByText(/apparaîtra quand le programme sera activé/),
  ).toBeTruthy();
});

it("a read that failed is said, with a retry", async () => {
  read.mockResolvedValueOnce(fail("internal"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));
  expect(await screen.findByDisplayValue("Habitué")).toBeTruthy();
});
