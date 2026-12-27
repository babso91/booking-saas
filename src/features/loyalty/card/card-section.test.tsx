// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CardSection } from "./card-section";
import { models } from "./print";
import { setLoyaltyCardLookSchema } from "./schemas";

const { actions } = vi.hoisted(() => ({
  actions: {
    getLoyaltyCardAction: vi.fn(),
    setLoyaltyCardAction: vi.fn(),
    loyaltyLogoUrl: (id: string) => id,
  },
}));
// The drawing itself is looked at in a browser: jsdom has no canvas.
vi.mock("./live-card", () => ({
  LiveCard: ({
    look,
    children,
  }: {
    look: { salon: string };
    children?: React.ReactNode;
  }) => (
    <div>
      <span>carte de {look.salon}</span>
      {children}
    </div>
  ),
  useLogo: () => ({ ready: true, logo: undefined }),
}));
vi.mock("../client/loyalty-actions", () => ({
  useLoyaltyActions: () => actions,
}));

HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
window.matchMedia ??= () =>
  ({ matches: true, addEventListener() {}, removeEventListener() {} }) as never;
HTMLCanvasElement.prototype.getContext = () => null;

const mine = {
  v: 1 as const,
  name: null,
  letter: null,
  logo: null,
  ...models.Encre!,
};
const show = () =>
  render(
    <CardSection
      business={{ id: "b1", name: "Atelier Maëlys" }}
      rewards={[]}
    />,
  );
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const sent = () => {
  const input = actions.setLoyaltyCardAction.mock.calls.at(-1)![0];
  return setLoyaltyCardLookSchema.parse(input);
};

beforeEach(() => {
  actions.getLoyaltyCardAction.mockReset();
  actions.setLoyaltyCardAction.mockReset();
  actions.getLoyaltyCardAction.mockResolvedValue({
    ok: true,
    data: { look: null, version: 0 },
  });
});

describe("her loyalty card", () => {
  it("saves what she made in the workshop, then shows it", async () => {
    actions.setLoyaltyCardAction.mockImplementation(async ({ look }) => ({
      ok: true,
      data: { look, version: 1 },
    }));
    show();
    await press("Personnaliser ma carte");
    await press("Encre");
    fireEvent.click(screen.getByRole("tab", { name: "Couleurs" }));
    await press("Sable");
    await press("Enregistrer");
    await screen.findByText("C’est enregistré : ta carte est en place.");
    expect(sent()).toMatchObject({
      expectedVersion: 0,
      look: { matter: "papier", base: "#f0e5db", name: null, logo: null },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Modifier ma carte" }));
  });

  it("asks before losing changes, and undoes them one by one", async () => {
    show();
    await press("Personnaliser ma carte");
    await press("Encre");
    await press("Fermer");
    expect(screen.getByRole("alert").textContent).toContain("pas enregistrés");
    await press("Continuer");
    await press("Annuler");
    await press("Fermer");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.setLoyaltyCardAction).not.toHaveBeenCalled();
  });

  it("changed elsewhere: nothing is overwritten until she saves again", async () => {
    actions.setLoyaltyCardAction.mockResolvedValueOnce({
      ok: false,
      error: { code: "version_conflict", message: "" },
    });
    show();
    await press("Personnaliser ma carte");
    await press("Encre");
    actions.getLoyaltyCardAction.mockResolvedValue({
      ok: true,
      data: { look: mine, version: 4 },
    });
    await press("Enregistrer");
    await screen.findByText(/changée ailleurs/);
    actions.setLoyaltyCardAction.mockResolvedValueOnce({
      ok: true,
      data: { look: mine, version: 5 },
    });
    await press("Enregistrer");
    await screen.findByText("C’est enregistré : ta carte est en place.");
    expect(sent().expectedVersion).toBe(4);
  });

  it("goes back to the simple card only once confirmed", async () => {
    actions.getLoyaltyCardAction.mockResolvedValue({
      ok: true,
      data: { look: mine, version: 2 },
    });
    actions.setLoyaltyCardAction.mockResolvedValue({
      ok: true,
      data: { look: null, version: 3 },
    });
    show();
    await press("Reprendre la carte simple");
    expect(actions.setLoyaltyCardAction).not.toHaveBeenCalled();
    fireEvent.click(
      screen
        .getAllByRole("button", { name: "Reprendre la carte simple" })
        .at(-1)!,
    );
    await screen.findByRole("button", { name: "Personnaliser ma carte" });
    expect(sent()).toEqual({ look: null, expectedVersion: 2 });
  });
});
