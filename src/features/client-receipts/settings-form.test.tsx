// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ReceiptSettingsForm } from "./settings-form";
import { saveReceiptSettings } from "./save-settings";
import { receiptChange } from "./settings";

vi.mock("./save-settings", () => ({ saveReceiptSettings: vi.fn() }));
const seller = {
  enabled: false,
  name: "Atelier Nuance EI",
  siren: "000000000",
  address: "15 rue des Dahlias",
  vatRateBps: 0,
  vatNumber: null,
  details: "Entreprise fictive",
};
it("requires a deliberate activation, then lets the owner turn it off without retyping the profile", async () => {
  const user = userEvent.setup();
  const action = vi
    .mocked(saveReceiptSettings)
    .mockResolvedValueOnce({ settings: { ...seller, enabled: true } })
    .mockResolvedValueOnce({ settings: seller });
  render(<ReceiptSettingsForm membershipId="owner" initial={seller} />);
  const toggle = screen.getByRole("switch", { name: "Factures automatiques" });
  expect((toggle as HTMLInputElement).checked).toBe(false);
  expect(screen.queryByLabelText("SIREN")).toBeNull();
  toggle.focus();
  await user.keyboard(" ");
  expect((toggle as HTMLInputElement).checked).toBe(true);
  const activate = screen.getByRole("button", { name: "Activer les factures" });
  await user.click(activate);
  expect(action).not.toHaveBeenCalled();
  await user.click(screen.getByRole("checkbox"));
  await user.click(activate);
  expect(action).toHaveBeenCalledWith(
    "owner",
    expect.objectContaining({
      mode: "activate",
      profile: expect.objectContaining({ verified: true, vatRateBps: 0 }),
    }),
  );
  expect(screen.getByRole("status").textContent).toContain("activée");
  await user.click(toggle);
  expect(action).toHaveBeenCalledTimes(1);
  await user.click(
    screen.getByRole("button", { name: "Désactiver les factures" }),
  );
  expect(action).toHaveBeenLastCalledWith("owner", { mode: "disable" });
  expect(screen.getByRole("status").textContent).toContain("conservés");
  expect((toggle as HTMLInputElement).checked).toBe(false);
  await user.click(toggle);
  expect(screen.getByDisplayValue(seller.siren)).toBeTruthy();
});
it("the buyer form never switches on invoices and a failed save does not report success", async () => {
  const user = userEvent.setup();
  const clientId = "670c1281-e226-45da-a7d3-699bba09681b";
  vi.mocked(saveReceiptSettings).mockResolvedValueOnce({
    error: "Accès refusé",
  });
  render(
    <ReceiptSettingsForm
      membershipId="owner"
      initial={{ enabled: false, name: "Louis", address: "11 rue des Lys" }}
      clientId={clientId}
    />,
  );
  expect(screen.queryByRole("switch")).toBeNull();
  await user.click(screen.getByRole("checkbox"));
  await user.click(
    screen.getByRole("button", { name: "Enregistrer les coordonnées" }),
  );
  expect(saveReceiptSettings).toHaveBeenLastCalledWith("owner", {
    mode: "buyer",
    clientId,
    profile: { name: "Louis", address: "11 rue des Lys", verified: true },
  });
  expect(screen.getByRole("alert").textContent).toContain("Accès refusé");
  expect(screen.queryByRole("status")).toBeNull();
});
it("requires an explicit tax selection and the seller’s matching VAT number", () => {
  const valid = {
    ...seller,
    verified: true,
    vatRateBps: 2000,
    vatNumber: "FR00000000000",
  };
  expect(
    receiptChange.safeParse({ mode: "activate", profile: valid }).success,
  ).toBe(true);
  for (const patch of [
    { verified: false },
    { vatRateBps: null },
    { vatNumber: "FR00000000001" },
    { vatRateBps: 0 },
    { address: " " },
  ]) {
    expect(
      receiptChange.safeParse({
        mode: "activate",
        profile: { ...valid, ...patch },
      }).success,
    ).toBe(false);
  }
});
