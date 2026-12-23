// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientTermProvider } from "@/features/experience/studio/wording";

import { PackagesProcessingStudio } from "./packages-processing-studio";

const issueSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: {
    id: "99999999-9999-4999-8999-999999999999",
    serviceId: "33333333-3333-4333-8333-333333333333",
    sessions: 10,
    title: "Carnet 10 séances coaching",
    remaining: 10,
  },
});

const listPackagesSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      serviceId: "33333333-3333-4333-8333-333333333333",
      sessions: 5,
      title: "Carnet 5 séances existant",
      remaining: 3,
    },
  ],
});

const readProcessingSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: { enabled: true, applicationMin: 30, processingMin: 40, finishMin: 20 },
});

const saveProcessingSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: { enabled: true, applicationMin: 30, processingMin: 40, finishMin: 20 },
});

const searchClientsSpy = vi.fn().mockResolvedValue({
  ok: true,
  data: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      displayName: "Zoe Martin",
    },
  ],
});

vi.mock("../actions", () => ({
  issuePackageUiAction: (...args: unknown[]) => issueSpy(...args),
  listClientPackagesUiAction: (...args: unknown[]) => listPackagesSpy(...args),
  readServiceProcessingUiAction: (...args: unknown[]) =>
    readProcessingSpy(...args),
  saveServiceProcessingUiAction: (...args: unknown[]) =>
    saveProcessingSpy(...args),
  searchClientsUiAction: (...args: unknown[]) => searchClientsSpy(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sampleClients = [
  {
    id: "22222222-2222-4222-8222-222222222222",
    displayName: "Thomas L.",
  },
  {
    id: "55555555-5555-4555-8555-555555555555",
    displayName: "Camille B.",
  },
];

const sampleServices = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "Balayage complet",
    durationMinutes: 150,
  },
  {
    id: "66666666-6666-4666-8666-666666666666",
    name: "Coloration racines",
    durationMinutes: 90,
  },
];

describe("PackagesProcessingStudio", () => {
  it("loads existing client packages when switching client, searches clients, and issues a package", async () => {
    render(
      <ClientTermProvider term="cliente">
        <PackagesProcessingStudio
          clients={sampleClients}
          services={sampleServices}
          initialPackages={[]}
          initialProcessing={{ enabled: false }}
        />
      </ClientTermProvider>,
    );

    // Switch to second client -> calls listClientPackagesUiAction
    fireEvent.change(screen.getByLabelText(/^Cliente$/i), {
      target: { value: sampleClients[1]!.id },
    });
    expect(await screen.findByText(/3 \/ 5 restantes/i)).toBeTruthy();
    expect(listPackagesSpy).toHaveBeenCalledWith({
      clientId: sampleClients[1]!.id,
    });

    // Search clients beyond initial list
    fireEvent.change(screen.getByLabelText(/Rechercher une cliente/i), {
      target: { value: "Zoe" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Rechercher$/i }));
    expect(await screen.findByText("Zoe Martin")).toBeTruthy();
    expect(searchClientsSpy).toHaveBeenCalledWith({ query: "Zoe" });

    // Issue a new package
    fireEvent.click(screen.getByRole("button", { name: /Créer le carnet/i }));
    expect(await screen.findByText(/10 \/ 10 restantes/i)).toBeTruthy();
  });

  it("reads real saved processing phases when switching service and blocks save if read fails", async () => {
    render(
      <PackagesProcessingStudio
        clients={sampleClients}
        services={sampleServices}
        initialProcessing={{ enabled: false }}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: /Temps de pose/i }));
    // Initial config is disabled — NOT hardcoded 45/45/60 enabled
    expect(screen.getByText(/actuellement désactivé/i)).toBeTruthy();

    // Switch to second service -> reads real saved phases (30/40/20)
    fireEvent.change(screen.getByLabelText(/^Prestation$/i), {
      target: { value: sampleServices[1]!.id },
    });
    expect(await screen.findByText(/Pose libre \(40 min\)/i)).toBeTruthy();
    expect(readProcessingSpy).toHaveBeenCalledWith({
      serviceId: sampleServices[1]!.id,
    });

    // Save works when read succeeded
    fireEvent.click(
      screen.getByRole("button", { name: /Enregistrer la découpe/i }),
    );
    expect(
      await screen.findByText(
        /Temps de pose activé sur « Coloration racines »/i,
      ),
    ).toBeTruthy();

    // If read fails on another switch, save button is disabled to prevent overwriting
    readProcessingSpy.mockResolvedValueOnce({
      ok: false,
      error: { code: "internal", message: "boom" },
    });
    fireEvent.change(screen.getByLabelText(/^Prestation$/i), {
      target: { value: sampleServices[0]!.id },
    });
    expect(await screen.findByText(/Réglage actuel illisible/i)).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: /Enregistrer la découpe/i,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("surfaces initial read errors explicitly instead of showing empty lists", () => {
    render(
      <PackagesProcessingStudio
        clients={[]}
        services={[]}
        clientsLoadError
        servicesLoadError
        packagesLoadError
        processingLoadError
      />,
    );

    expect(screen.getByText(/Fiches indisponibles/i)).toBeTruthy();
    expect(
      screen.getAllByText(/Prestations indisponibles/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Carnets indisponibles/i)).toBeTruthy();
  });

  it("locks client selection while issuing and reloads packages on idempotency_conflict", async () => {
    let resolveIssue!: (v: unknown) => void;
    issueSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveIssue = resolve;
        }),
    );

    render(
      <ClientTermProvider term="cliente">
        <PackagesProcessingStudio
          clients={sampleClients}
          services={sampleServices}
          initialPackages={[]}
          initialProcessing={{ enabled: false }}
        />
      </ClientTermProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Créer le carnet/i }));
    const clientSelect = screen.getByLabelText(
      /^Cliente$/i,
    ) as HTMLSelectElement;
    expect(clientSelect.disabled).toBe(true);

    resolveIssue({
      ok: false,
      error: { code: "idempotency_conflict", message: "conflict" },
    });

    expect(
      await screen.findByText(/existe peut-être déjà suite à une coupure/i),
    ).toBeTruthy();
    expect(listPackagesSpy).toHaveBeenCalledWith({
      clientId: sampleClients[0]!.id,
    });
    expect(clientSelect.disabled).toBe(false);
  });
});
