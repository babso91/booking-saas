// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Invoices, type Invoice } from "./invoices";

const paid: Invoice = {
  invoiceId: "a",
  periodStart: "2026-12-12T10:00:00Z",
  periodEnd: "2027-01-12T10:00:00Z",
  status: "issued",
  amountMinor: 2900,
  currency: "EUR",
};

describe("« Mes factures » and « Gérer mon paiement »", () => {
  it("lists each invoice with its period, state and amount", () => {
    render(
      <Invoices
        invoices={[
          paid,
          { ...paid, invoiceId: "b", status: "preparing", amountMinor: null },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Mes factures" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getAllByText("12 décembre 2026")).toHaveLength(2);
    expect(screen.getByText(/Payée/)).toBeTruthy();
    expect(screen.getByText(/En préparation/)).toBeTruthy();
    expect(screen.getByText(/29/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Gérer mon paiement" }),
    ).toBeNull();
  });

  it("links Stripe's PDF only when there is one", () => {
    render(
      <Invoices
        invoices={[
          { ...paid, pdfUrl: "https://pay.stripe.com/invoice/x/pdf" },
          { ...paid, invoiceId: "b", pdfUrl: null },
          { ...paid, invoiceId: "c", pdfUrl: "javascript:alert(1)" },
        ]}
      />,
    );
    const links = screen.getAllByRole("link", { name: /Facture PDF/ });
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe(
      "https://pay.stripe.com/invoice/x/pdf",
    );
  });

  it("shows nothing before her first payment", () => {
    const { container } = render(<Invoices invoices={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("opens Stripe's portal, and says why when it cannot", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const openPortal = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "billing_unavailable", message: "Pas disponible." },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { url: "https://billing.stripe.com/p/x" },
      });
    render(<Invoices invoices={[paid]} openPortal={openPortal} />);
    const button = screen.getByRole("button", { name: "Gérer mon paiement" });
    await userEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Pas disponible.",
    );
    expect(assign).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(assign).toHaveBeenCalledWith("https://billing.stripe.com/p/x");
    vi.unstubAllGlobals();
  });
});
