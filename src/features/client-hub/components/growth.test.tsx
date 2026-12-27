// @vitest-environment jsdom
import { configure, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type {
  ReferralLinkDto,
  TierProgressDto,
} from "@/features/loyalty/growth/data";

import {
  B1,
  business,
  fail,
  fakeApi,
  inDays,
  loyalty,
  ok,
  profile,
} from "../testing/fake-api";
import { HubRoot } from "./hub-shell";
import { HubLoyalty } from "./loyalty";

configure({ asyncUtilTimeout: 4000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const progress = (patch: Partial<TierProgressDto> = {}): TierProgressDto => ({
  tiers: [
    { id: "t3", name: "Fidèle", threshold: 3, perk: "Café offert" },
    { id: "t8", name: "Complice", threshold: 8, perk: null },
  ],
  tierId: "t3",
  currentValue: 6,
  nextThreshold: 8,
  windowDays: 365,
  windowEnd: inDays(30),
  ruleVersion: 1,
  ...patch,
});
const link: ReferralLinkDto = {
  url: "https://app.test/b/mila?parrainage=abcdefghijklmnopqrstuv",
  expiresAt: inDays(90),
  state: "active",
};

let api: ReturnType<typeof fakeApi>;
beforeEach(() => {
  api = fakeApi()
    .on(
      "GET",
      /\/me$/,
      ok(profile("camille@exemple.fr", [business(B1, "Studio Mila")])),
    )
    .on("GET", /\/loyalty$/, ok(loyalty(340)))
    .on("GET", /\/loyalty\/card$/, ok({ look: null }))
    .on("GET", /\/ledger$/, ok({ items: [], nextCursor: null }))
    .on("GET", /\/tier-progress$/, ok(progress()))
    .on("GET", /\/referral$/, ok({ offered: true, link: null }))
    .on("POST", /\/referral$/, ok(link))
    .install();
});
const show = () =>
  render(
    <HubRoot>
      <HubLoyalty businessId={B1} />
    </HubRoot>,
  );

it("says the level, what is left before the next one, and the perk", async () => {
  show();
  const level = await screen.findByRole("region", { name: "Votre niveau" });
  expect(level.textContent).toMatch(/Fidèle6.visites sur les 12 derniers mois/);
  expect(level.textContent).toMatch(/Encore 2.visites avant Complice/);
  expect(level.textContent).toContain("Café offert");
});

it("no level yet, then the highest one", async () => {
  api.on(
    "GET",
    /\/tier-progress$/,
    ok(progress({ tierId: null, currentValue: 0, windowEnd: null })),
  );
  const { unmount } = show();
  expect(await screen.findByText("Bientôt Fidèle")).toBeTruthy();
  unmount();
  api.on(
    "GET",
    /\/tier-progress$/,
    ok(progress({ tierId: "t8", currentValue: 12, nextThreshold: null })),
  );
  show();
  expect(await screen.findByText(/C’est le plus haut niveau/)).toBeTruthy();
});

it("nothing about levels nor referral when the business has none", async () => {
  api
    .on("GET", /\/tier-progress$/, ok(progress({ tiers: [], tierId: null })))
    .on("GET", /\/referral$/, ok({ offered: false, link: null }));
  show();
  await screen.findByText("Aucun mouvement pour l’instant");
  expect(screen.queryByText("Votre niveau")).toBeNull();
  expect(screen.queryByText("Invitez quelqu’un")).toBeNull();
});

it("creates the link when asked, once, and copies it", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Créer mon lien" }),
  );
  expect(await screen.findByText(link.url)).toBeTruthy();
  expect(api.to(/\/referral$/, "POST")).toHaveLength(1);
  expect(api.to(/\/referral$/, "POST")[0]!.body).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  fireEvent.click(screen.getByRole("button", { name: "Copier le lien" }));
  expect(await screen.findByText("Lien copié")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(link.url);
  vi.unstubAllGlobals();
});

it("an old link is never offered to share; a lost answer keeps its request", async () => {
  api
    .on(
      "GET",
      /\/referral$/,
      ok({ offered: true, link: { ...link, state: "expired" } }),
    )
    .on("POST", /\/referral$/, fail("internal", 500));
  show();
  const button = { name: "Créer un nouveau lien" };
  fireEvent.click(await screen.findByRole("button", button));
  await screen.findByText("Votre lien n’a pas pu être créé.");
  expect(screen.queryByText(link.url)).toBeNull();
  api.on("POST", /\/referral$/, ok(link));
  fireEvent.click(screen.getByRole("button", button));
  await screen.findByText(link.url);
  const [first, second] = api.to(/\/referral$/, "POST");
  expect(second!.body).toEqual(first!.body);
});
