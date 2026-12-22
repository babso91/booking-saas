// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ClientPackagesCard } from "./client-packages-card";
import { ClientReceiptsCard } from "./client-receipts-card";
import { GiftCardRedeemBlock } from "./gift-card-redeem-block";
import { PaymentGuaranteeBlock } from "./payment-guarantee-block";
import { RequestPhotosBlock } from "./request-photos-block";
import { TravelAddressBlock } from "./travel-address-block";
import { ClientJourneysUniversesPreview } from "./universes-preview";

describe("client-journeys multi-universe components", () => {
  it("renders TravelAddressBlock with arrival window and zone coverage feedback", () => {
    render(
      <TravelAddressBlock
        value={{
          address: "12 rue de la Paix",
          postalCode: "35000",
          city: "Rennes",
          lat: null,
          lng: null,
          accessNotes: "",
        }}
        onChange={vi.fn()}
        weekday={2}
        startTimeHHMM="14:00"
        arrivalWindowMinutes={30}
        travelFeeCents={1500}
        zones={[
          { id: "1", weekday: 2, label: "Rennes Nord", postalCodes: ["35000"] },
        ]}
      />,
    );

    expect(screen.getByText(/14 h 00 – 14 h 30/)).toBeTruthy();
    expect(screen.getByText(/Secteur couvert ce jour/)).toBeTruthy();
  });

  it("renders RequestPhotosBlock, PaymentGuaranteeBlock and GiftCardRedeemBlock", () => {
    render(
      <div>
        <RequestPhotosBlock
          brief="Projet floral"
          onBriefChange={vi.fn()}
          photos={[]}
          onPhotosChange={vi.fn()}
        />
        <PaymentGuaranteeBlock
          servicePriceCents={10000}
          policy={{
            mode: "deposit",
            amountCents: null,
            percent: 30,
            cancelNoticeHours: 24,
            currency: "EUR",
          }}
        />
        <GiftCardRedeemBlock
          appliedCode="HIG-AB12-CD34"
          appliedAmountCents={2000}
          onApply={vi.fn()}
          onClear={vi.fn()}
        />
      </div>,
    );

    expect(screen.getByText(/Validation par l’établissement/)).toBeTruthy();
    expect(screen.getByText(/Acompte à la réservation/)).toBeTruthy();
    expect(screen.getByText("HIG-AB12-CD34")).toBeTruthy();
  });

  it("renders ClientPackagesCard and ClientReceiptsCard with safe PDF links only", () => {
    render(
      <div>
        <ClientPackagesCard
          packages={[
            {
              id: "p1",
              title: "Carnet 5 séances",
              serviceName: "Massage",
              totalSessions: 5,
              remainingSessions: 3,
              expiresAt: null,
            },
          ]}
        />
        <ClientReceiptsCard
          receipts={[
            {
              id: "r1",
              number: "FAC-2026-0001",
              kind: "invoice",
              issuedAt: "2026-12-10T10:00:00Z",
              amountCents: 6500,
              currency: "EUR",
              serviceName: "Massage 1 h",
              downloadPath: "/api/client-hub/receipts?id=r1",
            },
            {
              id: "r2",
              number: "BAD-1",
              kind: "invoice",
              issuedAt: "2026-12-10T10:00:00Z",
              amountCents: 6500,
              currency: "EUR",
              serviceName: "Lien refusé",
              downloadPath: "https://evil.example/file.pdf",
            },
          ]}
        />
      </div>,
    );

    expect(screen.getByText("3/5 restantes")).toBeTruthy();
    const links = screen.getAllByRole("link", { name: "PDF" });
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe(
      "/api/client-hub/receipts?id=r1",
    );
  });

  it("switches cleanly between the 3 mini-site universes (.universe) and 4 dashboard styles in preview", () => {
    const { container } = render(<ClientJourneysUniversesPreview />);
    // Default mode: Mini-site (Éditorial, Sensoriel, Expressif) inside real .universe container
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-preview-surface")).toBe("minisite");
    expect(root.style.getPropertyValue("--u-paper")).not.toBe("");
    expect(root.style.getPropertyValue("--booking-cta")).not.toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Sensoriel" }));
    expect(root.getAttribute("data-preview-universe")).toBe("alma");

    fireEvent.click(screen.getByRole("button", { name: "Expressif" }));
    expect(root.getAttribute("data-preview-universe")).toBe("nail-lab");

    // Switch to Tableau de bord (4 styles × Clair/Sombre)
    fireEvent.click(
      screen.getByRole("button", { name: "Tableau de bord (4 styles)" }),
    );
    expect(root.getAttribute("data-preview-surface")).toBe("dashboard");
    fireEvent.click(screen.getByRole("button", { name: "Écrin" }));
    fireEvent.click(screen.getByRole("button", { name: "Sombre" }));
    fireEvent.click(screen.getByRole("button", { name: "Carnet" }));
    expect(screen.getByText(/Parcours client & Espace Client/)).toBeTruthy();
  });

  it("unwraps { data: { suggestions } } from GET /api/public/address-search in TravelAddressBlock", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            suggestions: [
              {
                label: "14 Rue de Nemours 35000 Rennes",
                postalCode: "35000",
                city: "Rennes",
                lat: 48.1087,
                lng: -1.6802,
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const onChange = vi.fn();

    render(
      <TravelAddressBlock
        value={{
          address: "",
          postalCode: "",
          city: "",
          lat: null,
          lng: null,
          accessNotes: "",
        }}
        onChange={onChange}
        weekday={4}
        zones={[
          {
            id: "z-thu",
            weekday: 4,
            label: "Rennes Centre",
            postalCodes: ["35000"],
          },
        ]}
      />,
    );

    const input = screen.getByRole("textbox", {
      name: /Adresse/i,
    });
    fireEvent.change(input, { target: { value: "14 Rue de Nemours" } });

    const option = await screen.findByRole("button", {
      name: /14 Rue de Nemours 35000 Rennes/i,
    });
    fireEvent.click(option);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        address: "14 Rue de Nemours 35000 Rennes",
        postalCode: "35000",
        city: "Rennes",
      }),
    );
  });
});
