// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderConfigOf } from "@/features/experience/engine/from-site";
import { sampleSite } from "@/features/experience/fixtures/sample-sites";

import type { ServiceView } from "../client/service-form";
import { ServicesManager } from "./services-manager";

// The services screen, from what the professional sees and does. The
// existing Server Actions are mocked at their module boundary with their
// real result shapes (ActionResult<ServiceDto…>).
//
// The screen reads her whole catalogue at once (getCatalogAction). Here it
// is answered from the services list mock (`listServicesAction`) and the
// test's categories (`catalogCategories`), so that every list answer — and
// every late or refused one — is the catalogue's.

const { actions } = vi.hoisted(() => ({
  actions: {
    listServicesAction: vi.fn(),
    createServiceAction: vi.fn(),
    updateServiceAction: vi.fn(),
    setServiceActiveAction: vi.fn(),
    setServiceMobileAction: vi.fn(),
    setServiceApprovalAction: vi.fn(),
    setAllServicesApprovalAction: vi.fn(),
    reorderServicesAction: vi.fn(),
    deleteServiceAction: vi.fn(),
    duplicateServiceAction: vi.fn(),
    getBookingSettingsAction: vi.fn(),
    getCatalogAction: vi.fn(),
    createCategoryAction: vi.fn(),
    updateCategoryAction: vi.fn(),
    reorderCategoriesAction: vi.fn(),
    moveCategoryAction: vi.fn(),
    deleteCategoryAction: vi.fn(),
  },
}));
vi.mock("@/features/catalog/actions/catalog", () => ({
  getCatalogAction: (...args: unknown[]) => actions.getCatalogAction(...args),
  setServiceApprovalAction: (...args: unknown[]) =>
    actions.setServiceApprovalAction(...args),
  setAllServicesApprovalAction: (...args: unknown[]) =>
    actions.setAllServicesApprovalAction(...args),
  createCategoryAction: (...args: unknown[]) =>
    actions.createCategoryAction(...args),
  updateCategoryAction: (...args: unknown[]) =>
    actions.updateCategoryAction(...args),
  reorderCategoriesAction: (...args: unknown[]) =>
    actions.reorderCategoriesAction(...args),
  moveCategoryAction: (...args: unknown[]) =>
    actions.moveCategoryAction(...args),
  deleteCategoryAction: (...args: unknown[]) =>
    actions.deleteCategoryAction(...args),
}));
vi.mock("@/features/services/actions/services", () => ({
  listServicesAction: (...args: unknown[]) =>
    actions.listServicesAction(...args),
  createServiceAction: (...args: unknown[]) =>
    actions.createServiceAction(...args),
  updateServiceAction: (...args: unknown[]) =>
    actions.updateServiceAction(...args),
  setServiceActiveAction: (...args: unknown[]) =>
    actions.setServiceActiveAction(...args),
  setServiceMobileAction: (...args: unknown[]) =>
    actions.setServiceMobileAction(...args),
  reorderServicesAction: (...args: unknown[]) =>
    actions.reorderServicesAction(...args),
  deleteServiceAction: (...args: unknown[]) =>
    actions.deleteServiceAction(...args),
  duplicateServiceAction: (...args: unknown[]) =>
    actions.duplicateServiceAction(...args),
}));
vi.mock("@/features/availability/actions/schedule", () => ({
  getBookingSettingsAction: (...args: unknown[]) =>
    actions.getBookingSettingsAction(...args),
}));

const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (code: string, fieldErrors?: Record<string, string[]>) => ({
  ok: false as const,
  error: { code, message: "backend text never shown", fieldErrors },
});
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
const deferred = () => {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

let sequence = 0;
const service = (overrides: Partial<ServiceView> = {}): ServiceView => {
  sequence += 1;
  return {
    id: `30000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
    name: "Rehaussement de cils",
    description: null,
    durationMinutes: 75,
    priceCents: 6500,
    active: true,
    displayOrder: sequence,
    categoryId: null,
    version: 1,
    ...overrides,
  };
};

type TestCategory = {
  id: string;
  name: string;
  visible: boolean;
  displayOrder: number;
  version: number;
};
/** Her categories, as getCatalogAction answers them. */
let catalogCategories: TestCategory[] = [];
const category = (overrides: Partial<TestCategory> = {}): TestCategory => {
  sequence += 1;
  return {
    id: `40000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`,
    name: "Regard",
    visible: true,
    displayOrder: sequence,
    version: 1,
    ...overrides,
  };
};
const settings = ok({
  currency: "EUR",
  slotIntervalMinutes: 15,
  bufferMinutes: 10,
  minimumBookingNoticeMinutes: 120,
  maximumBookingAdvanceDays: 90,
});

// Two identities (signed-in user and business), as the page passes them.
const A = { userId: "user-a", businessId: "business-a" };
const B = { userId: "user-b", businessId: "business-b" };

async function renderManager(services: ServiceView[], scope = A) {
  actions.listServicesAction.mockResolvedValue(ok(services));
  actions.getBookingSettingsAction.mockResolvedValue(settings);
  const view = render(<ServicesManager scope={scope} slug="studio-test" />);
  await flush();
  return view;
}

const openCreate = () =>
  fireEvent.click(
    screen.getAllByRole("button", { name: /Ajouter une prestation/ })[0]!,
  );
const fillSoin = () => {
  type(/^Nom/, "Soin");
  type(/^Durée/, "60");
  type(/^Prix/, "40");
};
const requestIds = () =>
  actions.createServiceAction.mock.calls.map(
    ([command]) => (command as { requestId: string }).requestId,
  );

const dialog = () => within(screen.getByRole("dialog"));
const field = (name: RegExp) =>
  dialog().getByLabelText(name) as HTMLInputElement | HTMLTextAreaElement;
const type = (name: RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const save = () =>
  fireEvent.click(dialog().getByRole("button", { name: /^Enregistrer/ }));
const list = () =>
  within(screen.getByRole("list", { name: "Tes prestations, dans l’ordre" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  Object.values(actions).forEach((mock) => mock.mockReset());
  window.sessionStorage.clear();
  catalogCategories = [];
  actions.getCatalogAction.mockImplementation(async () => {
    const listed = (await actions.listServicesAction()) as
      { ok: true; data: ServiceView[] } | { ok: false; error: unknown };
    return listed.ok
      ? ok({
          categories: catalogCategories,
          services: listed.data.map((item) => ({
            ...item,
            options: [],
            approval: { required: false, photos: false, photoPrompt: null },
          })),
        })
      : listed;
  });
});
afterEach(() => {
  vi.useRealTimers();
  // jsdom has no scrollIntoView; some tests add one.
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("services list", () => {
  it("shows the services in their order, with duration, price in the business currency, and status", async () => {
    await renderManager([
      service({
        name: "Pose cil à cil",
        durationMinutes: 120,
        priceCents: 11000,
      }),
      service({
        name: "Retouche",
        durationMinutes: 45,
        priceCents: 4550,
        active: false,
      }),
    ]);
    const items = list().getAllByRole("listitem");
    expect(
      items.map((item) => within(item).getByRole("heading").textContent),
    ).toEqual(["Pose cil à cil", "RetoucheDésactivée"]);
    // A round price is written without its cents, and read out the same.
    expect(within(items[0]!).getByText(/^110\s€$/)).toBeTruthy();
    expect(
      within(items[0]!).getByRole("button", { name: /^2 h, 110\s€/ }),
    ).toBeTruthy();
    expect(within(items[1]!).getByText("45 min")).toBeTruthy();
    expect(within(items[1]!).getByText(/^45,50\s€$/)).toBeTruthy();
    expect(
      (
        within(items[1]!).getByRole("switch", {
          name: /^Proposer/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
  });

  it("a new business: explains what a service is and offers to add one", async () => {
    await renderManager([]);
    expect(screen.getByText("Ajoute ta première prestation")).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: /Ajouter une prestation/ }).length,
    ).toBeGreaterThan(0);
  });

  it("a failed read says so and retries", async () => {
    actions.listServicesAction.mockResolvedValueOnce(fail("network"));
    actions.getBookingSettingsAction.mockResolvedValue(settings);
    render(<ServicesManager scope={A} slug="studio-test" />);
    await flush();
    expect(
      screen.getByText("Tes prestations n’ont pas pu être chargées."),
    ).toBeTruthy();
    actions.listServicesAction.mockResolvedValueOnce(ok([service()]));
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await flush();
    expect(list().getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("she approves first", () => {
  it("is off by default; turned on, the service says so and photos can be asked", async () => {
    const mine = service();
    await renderManager([mine]);
    expect(screen.queryByText("À valider")).toBeNull();
    actions.setServiceApprovalAction.mockImplementation(async (input) => {
      const sent = input as Record<string, unknown>;
      return ok({
        serviceId: mine.id,
        approval: {
          required: sent.requiresApproval,
          photos: sent.photos,
          photoPrompt: sent.photoPrompt,
        },
      });
    });
    fireEvent.click(
      screen.getByRole("switch", {
        name: /Valider les demandes/,
        hidden: true,
      }),
    );
    await flush();
    expect(actions.setServiceApprovalAction).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: mine.id,
        requiresApproval: true,
        photos: false,
      }),
    );
    expect(screen.getByText("À valider")).toBeTruthy();
    expect(
      screen.getByRole("switch", { name: /envoyer des photos/, hidden: true }),
    ).toBeTruthy();
  });
});

describe("she approves everything at once", () => {
  const everySwitch = () =>
    screen.getByRole("switch", {
      name: "Valider tous mes rendez-vous",
    }) as HTMLInputElement;

  it("says what it changes before turning on, then every service follows; off at once", async () => {
    const mine = [service(), service({ name: "Retouche" })];
    await renderManager(mine);
    actions.setAllServicesApprovalAction.mockImplementation(async (input) =>
      ok({
        categories: [],
        services: mine.map((item) => ({
          ...item,
          options: [],
          approval: {
            required: (input as { requiresApproval: boolean }).requiresApproval,
            photos: false,
            photoPrompt: null,
          },
        })),
      }),
    );
    fireEvent.click(everySwitch());
    await flush();
    expect(actions.setAllServicesApprovalAction).not.toHaveBeenCalled();
    expect(dialog().getByText(/ne demandent plus d’acompte/)).toBeTruthy();
    fireEvent.click(
      dialog().getByRole("button", { name: "Tout valider moi-même" }),
    );
    await flush();
    expect(actions.setAllServicesApprovalAction).toHaveBeenLastCalledWith({
      requiresApproval: true,
    });
    expect(everySwitch().checked).toBe(true);
    expect(screen.getAllByText("À valider")).toHaveLength(2);
    fireEvent.click(everySwitch());
    await flush();
    expect(actions.setAllServicesApprovalAction).toHaveBeenLastCalledWith({
      requiresApproval: false,
    });
    expect(everySwitch().checked).toBe(false);
    expect(screen.queryByText("À valider")).toBeNull();
  });

  it("some of them only: off, with how many; a refusal changes nothing", async () => {
    const mine = [service(), service({ name: "Retouche" })];
    actions.getCatalogAction.mockResolvedValue(
      ok({
        categories: [],
        services: mine.map((item, index) => ({
          ...item,
          options: [],
          approval: { required: index === 0, photos: false, photoPrompt: null },
        })),
      }),
    );
    await renderManager(mine);
    expect(everySwitch().checked).toBe(false);
    expect(screen.getByText(/1 prestation sur 2/)).toBeTruthy();
    actions.setAllServicesApprovalAction.mockResolvedValue(fail("internal"));
    fireEvent.click(everySwitch());
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Tout valider moi-même" }),
    );
    await flush();
    expect(screen.getByText(/n’a pas pu être enregistré/)).toBeTruthy();
    expect(everySwitch().checked).toBe(false);
  });
});

describe("creating a service", () => {
  it("sends name, minutes and exact cents; the list shows it once the backend confirmed it", async () => {
    await renderManager([]);
    fireEvent.click(
      screen.getAllByRole("button", { name: /Ajouter une prestation/ })[0]!,
    );
    await flush();
    type(/^Nom/, " Pose cil à cil ");
    type(/^Durée/, "120");
    type(/^Prix/, "110,50");
    const created = service({
      name: "Pose cil à cil",
      durationMinutes: 120,
      priceCents: 11050,
    });
    const pending = deferred();
    actions.createServiceAction.mockReturnValueOnce(pending.promise);
    save();
    save(); // double tap
    await flush();
    expect(actions.createServiceAction).toHaveBeenCalledTimes(1);
    expect(actions.createServiceAction.mock.calls[0]![0]).toEqual({
      name: "Pose cil à cil",
      description: null,
      durationMinutes: 120,
      priceCents: 11050,
      // Without a category (she has none yet).
      categoryId: null,
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    // Locked while it is sent: typing cannot slip in and be dropped.
    expect((field(/^Nom/) as HTMLInputElement).readOnly).toBe(true);
    type(/^Nom/, "Autre chose");
    expect(field(/^Nom/).value).toBe(" Pose cil à cil ");
    fireEvent.keyDown(document, { key: "Escape" });
    await flush();
    expect(screen.getByRole("dialog")).toBeTruthy();
    // Not confirmed yet: not in the list.
    expect(screen.queryByRole("list", { name: /Tes prestations/ })).toBeNull();

    actions.listServicesAction.mockResolvedValue(ok([created]));
    pending.resolve(ok(created));
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      list().getByRole("heading", { name: "Pose cil à cil" }),
    ).toBeTruthy();
    expect(screen.getByText("Pose cil à cil a été ajoutée.")).toBeTruthy();
  });

  it("explains invalid values before sending, and the backend's refusals by field", async () => {
    await renderManager([]);
    fireEvent.click(
      screen.getAllByRole("button", { name: /Ajouter une prestation/ })[0]!,
    );
    await flush();
    type(/^Durée/, "3");
    type(/^Prix/, "abc");
    save();
    await flush();
    expect(actions.createServiceAction).not.toHaveBeenCalled();
    expect(dialog().getByText("Donne un nom à la prestation.")).toBeTruthy();
    expect(document.activeElement).toBe(field(/^Nom/));

    type(/^Nom/, "Soin");
    type(/^Durée/, "60");
    type(/^Prix/, "40");
    actions.createServiceAction.mockResolvedValueOnce(
      fail("validation_error", { durationMinutes: ["x"] }),
    );
    save();
    await flush();
    expect(
      dialog().getByText("Durée entre 5 minutes et 12 heures."),
    ).toBeTruthy();
    expect(dialog().queryByText(/backend text/)).toBeNull();
  });

  it("A. a lost answer: the same values are resent with the same request id, and the service is listed once", async () => {
    await renderManager([service({ name: "Existante" })]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    expect(dialog().getByText("Création non confirmée")).toBeTruthy();
    expect(field(/^Nom/).value).toBe("Soin");
    expect((field(/^Nom/) as HTMLInputElement).readOnly).toBe(false);

    // The first request had been written: the backend answers that service.
    const written = service({
      name: "Soin",
      durationMinutes: 60,
      priceCents: 4000,
    });
    actions.createServiceAction.mockResolvedValueOnce(ok(written));
    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Existante" }), written]),
    );
    fireEvent.click(dialog().getByRole("button", { name: "Réessayer" }));
    await flush();
    expect(actions.createServiceAction).toHaveBeenCalledTimes(2);
    expect(requestIds()).toEqual([requestIds()[0], requestIds()[0]]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Soin a été ajoutée.")).toBeTruthy();
    expect(list().getAllByRole("heading", { name: "Soin" })).toHaveLength(1);
    // Nothing left to resume.
    expect(screen.queryByText("Une création n’a pas été confirmée")).toBeNull();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("");
  });

  it("B. closed after a lost answer: the list says so, and resuming resends with the same request id", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );
    await flush();
    expect(screen.getByText("Une création n’a pas été confirmée")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Reprendre la création" }),
    );
    await flush();
    expect(field(/^Nom/).value).toBe("Soin");
    expect(
      dialog().getByText(/si la prestation avait déjà été créée/),
    ).toBeTruthy();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    expect(requestIds()[1]).toBe(requestIds()[0]);
  });

  it("B. …even after leaving the page and coming back", async () => {
    const view = await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("internal"));
    save();
    await flush();
    view.unmount();

    await renderManager([]);
    expect(screen.getByText("Une création n’a pas été confirmée")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Reprendre la création" }),
    );
    await flush();
    const created = service({ name: "Soin" });
    actions.createServiceAction.mockResolvedValueOnce(ok(created));
    save();
    await flush();
    expect(requestIds()[1]).toBe(requestIds()[0]);
    expect(screen.queryByText("Une création n’a pas été confirmée")).toBeNull();
  });

  it("C. a second service with the same details, on purpose, is a new request", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin" })),
    );
    save();
    await flush();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("");
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin" })),
    );
    save();
    await flush();
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
  });

  it("C. values changed after a lost answer: said, and sent as a new request", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    type(/^Prix/, "45");
    expect(
      dialog().getByText(/l’enregistrer en créera une nouvelle/),
    ).toBeTruthy();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
  });

  it("D. a request id already used for other values: nothing is resent until the professional chooses", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(
      fail("idempotency_conflict"),
    );
    save();
    await flush();
    expect(dialog().getByText("Rien n’a été créé")).toBeTruthy();
    expect(actions.createServiceAction).toHaveBeenCalledTimes(1);
    expect(field(/^Nom/).value).toBe("Soin");

    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin" })),
    );
    fireEvent.click(
      dialog().getByRole("button", {
        name: "La créer comme nouvelle prestation",
      }),
    );
    await flush();
    expect(actions.createServiceAction).toHaveBeenCalledTimes(2);
    expect(requestIds()[1]).not.toBe(requestIds()[0]);
    expect(screen.getByText("Soin a été ajoutée.")).toBeTruthy();
  });

  it("E. created then deleted meanwhile: never recreated implicitly, the list is read again", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    actions.createServiceAction.mockResolvedValueOnce(fail("service_deleted"));
    fireEvent.click(dialog().getByRole("button", { name: "Réessayer" }));
    await flush();
    expect(dialog().getByText("Prestation supprimée depuis")).toBeTruthy();
    expect(actions.listServicesAction).toHaveBeenCalledTimes(2);
    expect(requestIds()[1]).toBe(requestIds()[0]);

    // Saving again is the same command: refused again, not recreated.
    actions.createServiceAction.mockResolvedValueOnce(fail("service_deleted"));
    save();
    await flush();
    expect(requestIds()[2]).toBe(requestIds()[0]);
    fireEvent.click(dialog().getByRole("button", { name: "Abandonner" }));
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Une création n’a pas été confirmée")).toBeNull();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("");
  });

  it("M. a refused save keeps the exact draft and unlocks it; closing keeps it for later", async () => {
    await renderManager([]);
    openCreate();
    await flush();
    type(/^Nom/, "Soin");
    type(/^Prix/, "40");
    actions.createServiceAction.mockResolvedValueOnce(fail("unauthenticated"));
    save();
    await flush();
    expect(dialog().getByText("Session expirée")).toBeTruthy();
    expect(field(/^Nom/).value).toBe("Soin");
    expect(field(/^Prix/).value).toBe("40");
    expect((field(/^Nom/) as HTMLInputElement).readOnly).toBe(false);
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );
    await flush();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("Soin");
    expect(field(/^Prix/).value).toBe("40");
  });
});

describe("editing and deactivating", () => {
  it("edits only the changed fields; the booked appointments keep theirs (said in the form)", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    expect(
      dialog().getByText(
        /Les rendez-vous déjà pris gardent le nom, la durée et le prix/,
      ),
    ).toBeTruthy();
    type(/^Prix/, "70");
    const updated = { ...existing, priceCents: 7000 };
    actions.updateServiceAction.mockResolvedValueOnce(ok(updated));
    actions.listServicesAction.mockResolvedValue(ok([updated]));
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      expectedVersion: existing.version,
      changes: { priceCents: 7000 },
    });
    expect(list().getByText(/^70\s€$/)).toBeTruthy();
  });

  describe("on its row (Higani 42)", () => {
    const open = () =>
      fireEvent.click(
        list().getByRole("button", { name: /changer la durée et le prix/ }),
      );
    const form = () =>
      within(
        list().getByRole("form", { name: "Durée et prix de Rehaussement" }),
      );
    const write = (name: RegExp, value: string) =>
      fireEvent.change(form().getByLabelText(name), { target: { value } });
    const submit = async () => {
      fireEvent.click(form().getByRole("button", { name: /^Enregistrer/ }));
      await flush();
    };

    it("sends only what changed, on the version she read; a wrong value is never sent", async () => {
      const existing = service({ name: "Rehaussement", priceCents: 6500 });
      await renderManager([existing]);
      open();
      write(/^Prix/, "abc");
      await submit();
      expect(actions.updateServiceAction).not.toHaveBeenCalled();
      expect(form().getByText(/Indique un prix/)).toBeTruthy();
      write(/^Prix/, "70");
      actions.updateServiceAction.mockResolvedValueOnce(
        ok({ ...existing, priceCents: 7000, version: 2 }),
      );
      await submit();
      expect(actions.updateServiceAction).toHaveBeenCalledWith({
        serviceId: existing.id,
        expectedVersion: existing.version,
        changes: { priceCents: 7000 },
      });
      expect(list().getByText(/^70\s€$/)).toBeTruthy();
      expect(list().queryByRole("form")).toBeNull();
    });

    it("changed elsewhere: said, then hers alone on the new version", async () => {
      const existing = service({ name: "Rehaussement", priceCents: 6500 });
      await renderManager([existing]);
      open();
      write(/^Prix/, "70");
      actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
      actions.listServicesAction.mockResolvedValue(
        ok([
          { ...existing, durationMinutes: 90, priceCents: 6800, version: 2 },
        ]),
      );
      await submit();
      expect(
        form().getByText(/a changé ailleurs : 1 h 30 · 68,00\s€/),
      ).toBeTruthy();
      actions.updateServiceAction.mockResolvedValueOnce(
        ok({ ...existing, durationMinutes: 90, priceCents: 7000, version: 3 }),
      );
      await submit();
      expect(actions.updateServiceAction).toHaveBeenLastCalledWith({
        serviceId: existing.id,
        expectedVersion: 2,
        changes: { priceCents: 7000 },
      });
    });

    it("refused: her values stay; gone: the list is read again", async () => {
      const existing = service({ name: "Rehaussement", priceCents: 6500 });
      await renderManager([existing]);
      open();
      write(/^Durée/, "80");
      actions.updateServiceAction.mockResolvedValueOnce(fail("internal"));
      await submit();
      expect(form().getByText(/Tes valeurs sont gardées/)).toBeTruthy();
      expect((form().getByLabelText(/^Durée/) as HTMLInputElement).value).toBe(
        "80",
      );
      actions.updateServiceAction.mockResolvedValueOnce(fail("not_found"));
      actions.listServicesAction.mockResolvedValue(ok([]));
      await submit();
      expect(screen.queryByText("Rehaussement")).toBeNull();
    });
  });

  it("seen on her page before it is saved; a wrong value is said first (Higani 43)", async () => {
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    actions.listServicesAction.mockResolvedValue(ok([existing]));
    actions.getBookingSettingsAction.mockResolvedValue(settings);
    render(
      <ServicesManager
        scope={A}
        slug="studio-test"
        site={{
          config: renderConfigOf(sampleSite("mila")),
          hours: null,
          started: false,
        }}
      />,
    );
    await flush();
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    const see = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Prévisualiser sans enregistrer" }),
      );
    type(/^Prix/, "abc");
    see();
    expect(screen.queryByTitle(/Ta page, sur/)).toBeNull();
    type(/^Prix/, "70");
    see();
    // Without a site of hers yet, said to be an example.
    expect(screen.getByText(/Exemple de page/)).toBeTruthy();
    const frame = screen.getByTitle(/Ta page, sur/) as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    fireEvent.load(frame);
    const sent = post.mock.calls.at(-1)![0] as {
      unsaved: boolean;
      catalog: { services: { name: string; priceCents: number }[] }[];
    };
    expect(sent.unsaved).toBe(true);
    expect(sent.catalog[0]!.services).toMatchObject([
      { name: "Rehaussement", priceCents: 7000 },
    ]);
    expect(actions.updateServiceAction).not.toHaveBeenCalled();
    // Closed, her form is as she left it.
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Prévisualisation" }),
      ).getByRole("button", { name: "Fermer" }),
    );
    // Closed once the Back it makes has landed (or after its wait).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(screen.queryByTitle(/Ta page, sur/)).toBeNull();
    expect((dialog().getByLabelText(/^Prix/) as HTMLInputElement).value).toBe(
      "70",
    );
  });

  it("F. changed elsewhere: nothing is saved, the current version is shown field by field, the draft is kept", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    type(/^Prix/, "70");
    actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
    actions.listServicesAction.mockResolvedValue(
      ok([{ ...existing, name: "Rehaussement XL", version: 2 }]),
    );
    save();
    await flush();
    expect(
      dialog().getByText("Version actuelle de la prestation"),
    ).toBeTruthy();
    expect(dialog().getByText("Maintenant : Rehaussement XL")).toBeTruthy();
    // Brought into view: below the fields, above the sticky bar.
    expect(scrolled).toHaveBeenCalled();
    expect(dialog().getByText(/Tu ne l’avais pas modifié/)).toBeTruthy();
    expect(field(/^Prix/).value).toBe("70");
    expect(field(/^Nom/).value).toBe("Rehaussement");
    expect(
      (
        dialog().getByRole("button", {
          name: /^Enregistrer/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(actions.updateServiceAction).toHaveBeenCalledTimes(1);
  });

  it("G. different fields: keeping mine takes the other change, and sends only mine on the new version", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    type(/^Prix/, "70");
    const latest = { ...existing, name: "Rehaussement XL", version: 2 };
    actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
    actions.listServicesAction.mockResolvedValue(ok([latest]));
    save();
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder mes modifications" }),
    );
    expect(field(/^Nom/).value).toBe("Rehaussement XL");
    expect(field(/^Prix/).value).toBe("70");

    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...latest, priceCents: 7000, version: 3 }),
    );
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenLastCalledWith({
      serviceId: existing.id,
      expectedVersion: 2,
      changes: { priceCents: 7000 },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("H. the same field: both values are shown; mine is sent only on purpose, or theirs is taken", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    type(/^Prix/, "70");
    const latest = { ...existing, priceCents: 8000, version: 2 };
    actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
    actions.listServicesAction.mockResolvedValue(ok([latest]));
    save();
    await flush();
    expect(dialog().getByText(/^Maintenant : 80/)).toBeTruthy();
    expect(dialog().getByText("Ta saisie : 70")).toBeTruthy();

    fireEvent.click(
      dialog().getByRole("button", { name: "Reprendre la version actuelle" }),
    );
    expect(field(/^Prix/).value).toMatch(/^80/);
    expect(actions.updateServiceAction).toHaveBeenCalledTimes(1);

    // Typed again, and refused again: this time, mine on purpose.
    type(/^Prix/, "70");
    actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
    const later = { ...latest, priceCents: 9000, version: 3 };
    actions.listServicesAction.mockResolvedValue(ok([later]));
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenLastCalledWith({
      serviceId: existing.id,
      expectedVersion: 2,
      changes: { priceCents: 7000 },
    });
    fireEvent.click(dialog().getByRole("button", { name: "Garder ma saisie" }));
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...later, priceCents: 7000, version: 4 }),
    );
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenLastCalledWith({
      serviceId: existing.id,
      expectedVersion: 3,
      changes: { priceCents: 7000 },
    });
  });

  it("H. a kept draft reopened after the service changed is compared before anything is sent", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    type(/^Prix/, "70");
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );
    await flush();
    // Deactivated elsewhere, then seen in a fresher list.
    actions.setServiceActiveAction.mockResolvedValueOnce(
      ok({ ...existing, name: "Rehaussement 2", version: 2 }),
    );
    fireEvent.click(
      list().getByRole("switch", { name: "Proposer Rehaussement" }),
    );
    await flush();
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement 2" }),
    );
    await flush();
    expect(
      dialog().getByText("Version actuelle de la prestation"),
    ).toBeTruthy();
    expect(field(/^Prix/).value).toBe("70");
    expect(actions.updateServiceAction).not.toHaveBeenCalled();
  });

  it("I. activation is by value, without a version; the answer replaces the row (and its version)", async () => {
    const existing = service({ name: "Retouche", version: 4 });
    await renderManager([existing]);
    actions.setServiceActiveAction.mockResolvedValueOnce(
      ok({ ...existing, active: false, version: 5 }),
    );
    fireEvent.click(list().getByRole("switch", { name: "Proposer Retouche" }));
    await flush();
    expect(actions.setServiceActiveAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      active: false,
    });
    fireEvent.click(list().getByRole("button", { name: "Modifier Retouche" }));
    await flush();
    type(/^Prix/, "70");
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...existing, active: false, priceCents: 7000, version: 6 }),
    );
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      expectedVersion: 5,
      changes: { priceCents: 7000 },
    });
  });

  it("M. a failed edit keeps the exact draft, unlocked, and the retry sends it again on the same version", async () => {
    const existing = service({ name: "Rehaussement" });
    await renderManager([existing]);
    fireEvent.click(
      list().getByRole("button", { name: "Modifier Rehaussement" }),
    );
    await flush();
    type(/^Nom/, "Rehaussement teinté");
    type(/^Prix/, "72,50");
    actions.updateServiceAction.mockResolvedValueOnce(fail("internal"));
    save();
    await flush();
    expect(dialog().getByText("Enregistrement impossible")).toBeTruthy();
    expect(field(/^Nom/).value).toBe("Rehaussement teinté");
    expect(field(/^Prix/).value).toBe("72,50");
    expect((field(/^Prix/) as HTMLInputElement).readOnly).toBe(false);
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({
        ...existing,
        name: "Rehaussement teinté",
        priceCents: 7250,
        version: 2,
      }),
    );
    fireEvent.click(dialog().getByRole("button", { name: "Réessayer" }));
    await flush();
    expect(actions.updateServiceAction.mock.calls[1]![0]).toEqual(
      actions.updateServiceAction.mock.calls[0]![0],
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deactivating waits for the backend; a refusal keeps the real state and says so", async () => {
    const existing = service({ name: "Retouche" });
    await renderManager([existing]);
    const toggle = list().getByRole("switch", { name: "Proposer Retouche" });
    const pending = deferred();
    actions.setServiceActiveAction.mockReturnValueOnce(pending.promise);
    fireEvent.click(toggle);
    await flush();
    expect(actions.setServiceActiveAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      active: false,
    });
    // Not confirmed: still shown as offered, and locked.
    expect((toggle as HTMLInputElement).checked).toBe(true);
    expect((toggle as HTMLInputElement).disabled).toBe(true);
    pending.resolve(ok({ ...existing, active: false }));
    await flush();
    expect(
      (list().getByRole("switch", { name: /^Proposer/ }) as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(list().getAllByText("Désactivée").length).toBeGreaterThan(0);

    actions.setServiceActiveAction.mockResolvedValueOnce(fail("internal"));
    fireEvent.click(list().getByRole("switch", { name: /^Proposer/ }));
    await flush();
    expect(
      (list().getByRole("switch", { name: /^Proposer/ }) as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(list().getByRole("alert").textContent).toMatch(
      /n’a pas pu être enregistré/,
    );
  });

  it("reorders with the complete list; a list changed elsewhere is read again", async () => {
    const first = service({ name: "Un" });
    const second = service({ name: "Deux" });
    await renderManager([first, second]);
    // The server answers the list with its new positions.
    actions.reorderServicesAction.mockResolvedValueOnce(
      ok([
        { ...second, displayOrder: 0 },
        { ...first, displayOrder: 1 },
      ]),
    );
    fireEvent.click(list().getByRole("button", { name: "Descendre Un" }));
    await flush();
    expect(actions.reorderServicesAction).toHaveBeenCalledWith({
      serviceIds: [second.id, first.id],
    });
    expect(
      list()
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Deux", "Un"]);

    actions.reorderServicesAction.mockResolvedValueOnce(
      fail("validation_error"),
    );
    fireEvent.click(list().getByRole("button", { name: "Monter Un" }));
    await flush();
    expect(screen.getByText(/Ta liste a changé entre-temps/)).toBeTruthy();
    expect(actions.listServicesAction).toHaveBeenCalledTimes(2);
  });

  it("a booked service cannot be deleted: its history is kept, deactivating is offered", async () => {
    const booked = service({ name: "Pose" });
    await renderManager([booked]);
    fireEvent.click(list().getByRole("button", { name: "Supprimer Pose" }));
    await flush();
    actions.deleteServiceAction.mockResolvedValueOnce(fail("in_use"));
    fireEvent.click(dialog().getByRole("button", { name: "Supprimer" }));
    await flush();
    expect(dialog().getByText("Elle a déjà des rendez-vous")).toBeTruthy();
    expect(list().getByRole("heading", { name: "Pose" })).toBeTruthy();
    actions.setServiceActiveAction.mockResolvedValueOnce(
      ok({ ...booked, active: false }),
    );
    fireEvent.click(
      dialog().getByRole("button", { name: "La désactiver plutôt" }),
    );
    await flush();
    expect(actions.setServiceActiveAction).toHaveBeenCalledWith({
      serviceId: booked.id,
      active: false,
    });
  });

  it("an unbooked service is deleted after confirmation", async () => {
    const unused = service({ name: "Essai" });
    await renderManager([unused, service({ name: "Autre" })]);
    fireEvent.click(list().getByRole("button", { name: "Supprimer Essai" }));
    await flush();
    actions.deleteServiceAction.mockResolvedValueOnce(ok(undefined));
    fireEvent.click(dialog().getByRole("button", { name: "Supprimer" }));
    await flush();
    expect(actions.deleteServiceAction).toHaveBeenCalledWith({
      serviceId: unused.id,
    });
    expect(list().queryByRole("heading", { name: "Essai" })).toBeNull();
  });
});

describe("deletion refused, then acknowledged", () => {
  it("H. in_use, then « Compris »: every action of every row works again", async () => {
    const booked = service({ name: "Pose" });
    const other = service({ name: "Autre" });
    await renderManager([booked, other]);
    fireEvent.click(list().getByRole("button", { name: "Supprimer Pose" }));
    await flush();
    actions.deleteServiceAction.mockResolvedValueOnce(fail("in_use"));
    fireEvent.click(dialog().getByRole("button", { name: "Supprimer" }));
    await flush();
    fireEvent.click(dialog().getByRole("button", { name: "Compris" }));
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(list().getByRole("heading", { name: "Pose" })).toBeTruthy();

    for (const name of ["Pose", "Autre"]) {
      for (const control of [
        list().getByRole("button", { name: `Modifier ${name}` }),
        list().getByRole("button", { name: `Supprimer ${name}` }),
        list().getByRole("switch", { name: `Proposer ${name}` }),
      ]) {
        expect((control as HTMLButtonElement).disabled).toBe(false);
      }
    }
    actions.setServiceActiveAction.mockResolvedValueOnce(
      ok({ ...booked, active: false, version: 2 }),
    );
    fireEvent.click(list().getByRole("switch", { name: "Proposer Pose" }));
    await flush();
    expect(actions.setServiceActiveAction).toHaveBeenCalledWith({
      serviceId: booked.id,
      active: false,
    });
    fireEvent.click(list().getByRole("button", { name: "Modifier Autre" }));
    await flush();
    expect(
      screen.getByRole("dialog", { name: "Modifier la prestation" }),
    ).toBeTruthy();
  });

  it("H. …dismissed with Escape instead: nothing stays locked either", async () => {
    const booked = service({ name: "Pose" });
    await renderManager([booked]);
    fireEvent.click(list().getByRole("button", { name: "Supprimer Pose" }));
    await flush();
    actions.deleteServiceAction.mockResolvedValueOnce(fail("in_use"));
    fireEvent.click(dialog().getByRole("button", { name: "Supprimer" }));
    await flush();
    fireEvent.keyDown(document, { key: "Escape" });
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      (
        list().getByRole("button", {
          name: "Modifier Pose",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("a refused activation is said on its row, and locks nothing (retry included)", async () => {
    const first = service({ name: "Un" });
    await renderManager([first, service({ name: "Deux" })]);
    actions.setServiceActiveAction.mockResolvedValueOnce(fail("internal"));
    fireEvent.click(list().getByRole("switch", { name: "Proposer Un" }));
    await flush();
    expect(list().getByRole("alert").textContent).toMatch(
      /n’a pas pu être enregistré/,
    );
    expect(
      (
        list().getByRole("button", {
          name: "Modifier Deux",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    actions.setServiceActiveAction.mockResolvedValueOnce(
      ok({ ...first, active: false, version: 2 }),
    );
    fireEvent.click(list().getByRole("switch", { name: "Proposer Un" }));
    await flush();
    expect(actions.setServiceActiveAction).toHaveBeenCalledTimes(2);
    expect(list().queryByRole("alert")).toBeNull();
  });
});

describe("an edit kept for later", () => {
  const openEdit = (name: string) =>
    fireEvent.click(list().getByRole("button", { name: `Modifier ${name}` }));
  const keepForLater = () =>
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );

  it("I. survives leaving the page: restored on return, and saved from there", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    const view = await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    type(/^Prix/, "70");
    keepForLater();
    await flush();
    view.unmount(); // another page of the app

    await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    expect(field(/^Prix/).value).toBe("70");
    expect(dialog().queryByText(/Version actuelle/)).toBeNull();
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...existing, priceCents: 7000, version: 2 }),
    );
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      expectedVersion: 1,
      changes: { priceCents: 7000 },
    });
  });

  it("J. restored on a service changed since: compared, nothing sent, the draft kept", async () => {
    const existing = service({ name: "Rehaussement", priceCents: 6500 });
    const view = await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    type(/^Prix/, "70");
    keepForLater();
    await flush();
    view.unmount();

    const changed = { ...existing, name: "Rehaussement XL", version: 2 };
    await renderManager([changed]);
    openEdit("Rehaussement XL");
    await flush();
    expect(
      dialog().getByText("Version actuelle de la prestation"),
    ).toBeTruthy();
    expect(dialog().getByText("Maintenant : Rehaussement XL")).toBeTruthy();
    expect(field(/^Prix/).value).toBe("70");
    expect(
      (
        dialog().getByRole("button", {
          name: /^Enregistrer/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder mes modifications" }),
    );
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...changed, priceCents: 7000, version: 3 }),
    );
    save();
    await flush();
    expect(actions.updateServiceAction).toHaveBeenCalledWith({
      serviceId: existing.id,
      expectedVersion: 2,
      changes: { priceCents: 7000 },
    });
  });

  it("K. a confirmed save clears only that service's draft", async () => {
    const one = service({ name: "Un", priceCents: 1000 });
    const two = service({ name: "Deux", priceCents: 2000 });
    const view = await renderManager([one, two]);
    openEdit("Un");
    await flush();
    type(/^Prix/, "11");
    keepForLater();
    await flush();
    openEdit("Deux");
    await flush();
    type(/^Prix/, "22");
    actions.updateServiceAction.mockResolvedValueOnce(
      ok({ ...two, priceCents: 2200, version: 2 }),
    );
    save();
    await flush();
    view.unmount();

    await renderManager([one, { ...two, priceCents: 2200, version: 2 }]);
    openEdit("Un");
    await flush();
    expect(field(/^Prix/).value).toBe("11");
    keepForLater();
    await flush();
    openEdit("Deux");
    await flush();
    expect(field(/^Prix/).value).toMatch(/^22/);
    expect(dialog().queryByRole("button", { name: /Abandonner/ })).toBeNull();
  });

  it("L. a failed save keeps the draft, even after leaving the page", async () => {
    const existing = service({ name: "Rehaussement" });
    const view = await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    type(/^Nom/, "Rehaussement teinté");
    actions.updateServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    expect(field(/^Nom/).value).toBe("Rehaussement teinté");
    view.unmount();

    await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    expect(field(/^Nom/).value).toBe("Rehaussement teinté");
  });

  it("discarding it on purpose removes it", async () => {
    const existing = service({ name: "Rehaussement" });
    const view = await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    type(/^Nom/, "Autre nom");
    fireEvent.click(
      dialog().getByRole("button", { name: "Abandonner mes modifications" }),
    );
    await flush();
    view.unmount();
    await renderManager([existing]);
    openEdit("Rehaussement");
    await flush();
    expect(field(/^Nom/).value).toBe("Rehaussement");
  });
});

// The page is rendered again for another identity (sign-in as someone else,
// another business) WITHOUT unmounting: same component instance, new props,
// as a Server Component refresh does. Nothing of A may reach B.
describe("another identity on the same mounted page", () => {
  it("A. F. an open creation of A is never shown or sent under B", async () => {
    const view = await renderManager([service({ name: "Chez A" })], A);
    openCreate();
    await flush();
    fillSoin();

    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Chez B" })]),
    );
    view.rerender(<ServicesManager scope={B} slug="studio-test" />);
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(list().getByRole("heading", { name: "Chez B" })).toBeTruthy();
    expect(list().queryByRole("heading", { name: "Chez A" })).toBeNull();

    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("");
    type(/^Nom/, "Soin B");
    type(/^Prix/, "30");
    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin B" })),
    );
    save();
    await flush();
    expect(actions.createServiceAction).toHaveBeenCalledTimes(1);
    expect(actions.createServiceAction.mock.calls[0]![0]).toMatchObject({
      name: "Soin B",
      priceCents: 3000,
    });
  });

  it("A. F. an open edit of A is never sent under B, even for a service id B also lists", async () => {
    const shared = service({ name: "Pose", priceCents: 5000 });
    const view = await renderManager([shared], A);
    fireEvent.click(list().getByRole("button", { name: "Modifier Pose" }));
    await flush();
    type(/^Prix/, "99");

    actions.listServicesAction.mockResolvedValue(ok([shared]));
    view.rerender(<ServicesManager scope={B} slug="studio-test" />);
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(list().getByRole("button", { name: "Modifier Pose" }));
    await flush();
    expect(field(/^Prix/).value).toBe("50");
    expect(actions.updateServiceAction).not.toHaveBeenCalled();
  });

  it("G. A's unconfirmed creation and kept edits never appear under B", async () => {
    const shared = service({ name: "Pose", priceCents: 5000 });
    const view = await renderManager([shared], A);
    fireEvent.click(list().getByRole("button", { name: "Modifier Pose" }));
    await flush();
    type(/^Prix/, "99");
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );
    await flush();
    openCreate();
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Garder pour plus tard" }),
    );
    await flush();
    expect(screen.getByText("Une création n’a pas été confirmée")).toBeTruthy();

    view.rerender(<ServicesManager scope={B} slug="studio-test" />);
    await flush();
    expect(screen.queryByText("Une création n’a pas été confirmée")).toBeNull();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("");
    fireEvent.keyDown(document, { key: "Escape" });
    await flush();
    fireEvent.click(list().getByRole("button", { name: "Modifier Pose" }));
    await flush();
    expect(field(/^Prix/).value).toBe("50");

    // Still A's, untouched: offered back to A.
    cleanup();
    await renderManager([shared], A);
    expect(screen.getByText("Une création n’a pas été confirmée")).toBeTruthy();
    fireEvent.click(list().getByRole("button", { name: "Modifier Pose" }));
    await flush();
    expect(field(/^Prix/).value).toBe("99");
  });

  it("D. A's list answering after the switch never replaces B's", async () => {
    const pendingA = deferred();
    actions.listServicesAction.mockReturnValueOnce(pendingA.promise);
    actions.getBookingSettingsAction.mockResolvedValue(settings);
    const view = render(<ServicesManager scope={A} slug="studio-test" />);
    await flush();

    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Chez B" })]),
    );
    view.rerender(<ServicesManager scope={B} slug="studio-test" />);
    await flush();
    pendingA.resolve(ok([service({ name: "Chez A" })]));
    await flush();
    expect(list().getByRole("heading", { name: "Chez B" })).toBeTruthy();
    expect(list().queryByRole("heading", { name: "Chez A" })).toBeNull();
  });

  it("E. A's creation answering after the switch: nothing under B, and A's resend keeps its request id", async () => {
    const view = await renderManager([], A);
    openCreate();
    await flush();
    fillSoin();
    const pendingCreate = deferred();
    actions.createServiceAction.mockReturnValueOnce(pendingCreate.promise);
    save();
    await flush();

    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Chez B" })]),
    );
    view.rerender(<ServicesManager scope={B} slug="studio-test" />);
    await flush();
    pendingCreate.resolve(ok(service({ name: "Soin" })));
    await flush();
    expect(screen.queryByText("Soin a été ajoutée.")).toBeNull();
    expect(list().queryByRole("heading", { name: "Soin" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      (
        list().getByRole("button", {
          name: "Modifier Chez B",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    // Back to A: its command was not reinterpreted. Resending the same
    // values carries the same request id (never a second service).
    cleanup();
    await renderManager([service({ name: "Soin" })], A);
    expect(screen.getByText("Une création n’a pas été confirmée")).toBeTruthy();
    openCreate();
    await flush();
    expect(field(/^Nom/).value).toBe("Soin");
    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin" })),
    );
    save();
    await flush();
    expect(requestIds()[1]).toBe(requestIds()[0]);
  });
});

describe("her categories", () => {
  const section = (name: string) =>
    within(screen.getByRole("region", { name }));

  it("her categories in her order, each with its services; those without one last", async () => {
    const regard = category({ name: "Regard" });
    const mains = category({ name: "Mains", visible: false });
    const vide = category({ name: "Vide" });
    catalogCategories = [regard, mains, vide];
    await renderManager([
      service({ name: "Libre" }),
      service({ name: "Cils", categoryId: regard.id }),
      service({ name: "Ongles", categoryId: mains.id }),
    ]);
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Regard", "Mains", "Vide", "Sans catégorie"]);
    expect(
      section("Regard").getByRole("heading", { name: "Cils" }),
    ).toBeTruthy();
    expect(
      section("Mains").getByText(/masquée : pas réservable en ligne/),
    ).toBeTruthy();
    expect(section("Vide").getByText("Aucune prestation")).toBeTruthy();
    expect(
      section("Sans catégorie").getByRole("heading", { name: "Libre" }),
    ).toBeTruthy();
  });

  it("copies the direct link of each service booked online (Higani 29)", async () => {
    const regard = category({ name: "Regard" });
    const mains = category({ name: "Mains", visible: false });
    catalogCategories = [regard, mains];
    const cils = service({
      name: "Rehaussement de cils",
      categoryId: regard.id,
    });
    await renderManager([
      cils,
      service({ name: "Teinture", categoryId: regard.id, active: false }),
      service({ name: "Ongles", categoryId: mains.id }),
    ]);
    // Deactivated, or in a hidden category: no link, nothing to book.
    expect(
      screen.getAllByRole("button", { name: /^Copier le lien de / }),
    ).toHaveLength(1);
    // Never a link to her real page from here (Higani 43).
    expect(screen.queryByRole("link", { name: /^Voir / })).toBeNull();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(
      screen.getByRole("button", {
        name: "Copier le lien de Rehaussement de cils",
      }),
    );
    await flush();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/b/studio-test?prestation=rehaussement-de-cils-${cils.id.slice(0, 8)}`,
    );
    expect(section("Regard").getByText("Lien copié")).toBeTruthy();
    // Refused: the address is shown, to copy by hand.
    writeText.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Copier le lien de Rehaussement de cils",
      }),
    );
    await flush();
    expect(
      section("Regard").getByText(/Copie refusée, copie-le : http/),
    ).toBeTruthy();
  });

  it("creates one; a lost answer is resent with the same request id", async () => {
    await renderManager([service({ name: "Cils" })]);
    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter une catégorie" }),
    );
    await flush();
    type(/^Nom/, " Regard ");
    actions.createCategoryAction.mockResolvedValueOnce(fail("network"));
    save();
    await flush();
    expect(dialog().getByText("Création non confirmée")).toBeTruthy();
    const created = category({ name: "Regard" });
    actions.createCategoryAction.mockResolvedValueOnce(ok(created));
    catalogCategories = [created];
    fireEvent.click(dialog().getByRole("button", { name: "Réessayer" }));
    await flush();
    const [first, second] = actions.createCategoryAction.mock.calls.map(
      ([command]) =>
        command as { name: string; visible: boolean; requestId: string },
    );
    expect(first).toEqual({
      name: "Regard",
      visible: true,
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(second!.requestId).toBe(first!.requestId);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("heading", { level: 2, name: "Regard" }),
    ).toBeTruthy();
  });

  it("hides it online: only that change, on the version she read", async () => {
    const regard = category({ name: "Regard", version: 3 });
    catalogCategories = [regard];
    await renderManager([service({ name: "Cils", categoryId: regard.id })]);
    fireEvent.click(
      screen.getByRole("button", { name: "Modifier la catégorie Regard" }),
    );
    await flush();
    fireEvent.click(dialog().getByRole("switch"));
    expect(
      dialog().getByText(/ne sont plus réservables en ligne/),
    ).toBeTruthy();
    actions.updateCategoryAction.mockResolvedValueOnce(
      ok({ ...regard, visible: false, version: 4 }),
    );
    save();
    await flush();
    expect(actions.updateCategoryAction).toHaveBeenCalledWith({
      categoryId: regard.id,
      expectedVersion: 3,
      visible: false,
    });
  });

  it("changed elsewhere: nothing saved, the current version shown, then hers sent on it", async () => {
    const regard = category({ name: "Regard", version: 1 });
    catalogCategories = [regard];
    await renderManager([]);
    fireEvent.click(
      screen.getByRole("button", { name: "Modifier la catégorie Regard" }),
    );
    await flush();
    type(/^Nom/, "Yeux");
    actions.updateCategoryAction.mockResolvedValueOnce(fail("stale_category"));
    // Hidden elsewhere meanwhile.
    catalogCategories = [{ ...regard, visible: false, version: 2 }];
    save();
    await flush();
    expect(dialog().getByText("Version actuelle de la catégorie")).toBeTruthy();
    expect(dialog().getByText("Maintenant : masquée en ligne")).toBeTruthy();
    expect(field(/^Nom/).value).toBe("Yeux");
    expect(
      (
        dialog().getByRole("button", {
          name: /^Enregistrer/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(dialog().getByRole("button", { name: "Garder ma saisie" }));
    actions.updateCategoryAction.mockResolvedValueOnce(
      ok({ ...regard, name: "Yeux", visible: false, version: 3 }),
    );
    save();
    await flush();
    // Her name, on the new version; the hiding done elsewhere is kept.
    expect(actions.updateCategoryAction).toHaveBeenLastCalledWith({
      categoryId: regard.id,
      expectedVersion: 2,
      name: "Yeux",
    });
  });

  it("deleting it is said first; its services stay, without a category", async () => {
    const regard = category({ name: "Regard" });
    catalogCategories = [regard];
    await renderManager([
      service({ name: "Cils", categoryId: regard.id }),
      service({ name: "Sourcils", categoryId: regard.id }),
    ]);
    fireEvent.click(
      screen.getByRole("button", { name: "Modifier la catégorie Regard" }),
    );
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Supprimer cette catégorie" }),
    );
    expect(
      dialog().getByText(
        /Ses 2 prestations restent dans ta liste, sans catégorie/,
      ),
    ).toBeTruthy();
    expect(actions.deleteCategoryAction).not.toHaveBeenCalled();
    actions.deleteCategoryAction.mockResolvedValueOnce(ok(undefined));
    catalogCategories = [];
    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Cils" }), service({ name: "Sourcils" })]),
    );
    fireEvent.click(
      dialog().getByRole("button", { name: "Supprimer la catégorie" }),
    );
    await flush();
    expect(actions.deleteCategoryAction).toHaveBeenCalledWith({
      categoryId: regard.id,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(list().getByRole("heading", { name: "Cils" })).toBeTruthy();
    expect(screen.getByText(/Ses prestations sont restées/)).toBeTruthy();
  });

  it("deleted elsewhere: what she asked for is done", async () => {
    const regard = category({ name: "Regard" });
    catalogCategories = [regard];
    await renderManager([]);
    fireEvent.click(
      screen.getByRole("button", { name: "Modifier la catégorie Regard" }),
    );
    await flush();
    fireEvent.click(
      dialog().getByRole("button", { name: "Supprimer cette catégorie" }),
    );
    actions.deleteCategoryAction.mockResolvedValueOnce(
      fail("category_not_found"),
    );
    fireEvent.click(
      dialog().getByRole("button", { name: "Supprimer la catégorie" }),
    );
    await flush();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves one a step from where it is now, and shows the order that results", async () => {
    const regard = category({ name: "Regard" });
    const mains = category({ name: "Mains" });
    const pieds = category({ name: "Pieds" });
    catalogCategories = [regard, mains, pieds];
    await renderManager([]);
    // Another tab moved Pieds first meanwhile: the server answers the
    // order with both moves, and that is what she sees.
    actions.moveCategoryAction.mockResolvedValueOnce(
      ok([
        { ...pieds, displayOrder: 0 },
        { ...mains, displayOrder: 1 },
        { ...regard, displayOrder: 2 },
      ]),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Descendre la catégorie Regard" }),
    );
    await flush();
    // Only her move is sent, never a whole order read earlier.
    expect(actions.moveCategoryAction).toHaveBeenCalledWith({
      categoryId: regard.id,
      offset: 1,
    });
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Pieds", "Mains", "Regard"]);
    expect(screen.getByText("Regard : position 3 sur 3.")).toBeTruthy();
  });

  it("a category deleted elsewhere: said, and the list read again", async () => {
    const regard = category({ name: "Regard" });
    const mains = category({ name: "Mains" });
    catalogCategories = [regard, mains];
    await renderManager([]);
    actions.moveCategoryAction.mockResolvedValueOnce(
      fail("category_not_found"),
    );
    const reads = actions.getCatalogAction.mock.calls.length;
    fireEvent.click(
      screen.getByRole("button", { name: "Descendre la catégorie Regard" }),
    );
    await flush();
    expect(
      screen.getByText(/Cette catégorie a été supprimée entre-temps/),
    ).toBeTruthy();
    expect(actions.getCatalogAction.mock.calls.length).toBeGreaterThan(reads);
  });

  it("a service moves within its section; the complete list is sent", async () => {
    const regard = category({ name: "Regard" });
    catalogCategories = [regard];
    const cils = service({ name: "Cils", categoryId: regard.id });
    const libre = service({ name: "Libre" });
    const sourcils = service({ name: "Sourcils", categoryId: regard.id });
    await renderManager([cils, libre, sourcils]);
    expect(
      (
        section("Regard").getByRole("button", {
          name: "Monter Cils",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    actions.reorderServicesAction.mockResolvedValueOnce(
      ok([
        { ...sourcils, displayOrder: 0 },
        { ...libre, displayOrder: 1 },
        { ...cils, displayOrder: 2 },
      ]),
    );
    fireEvent.click(
      section("Regard").getByRole("button", { name: "Descendre Cils" }),
    );
    await flush();
    expect(actions.reorderServicesAction).toHaveBeenCalledWith({
      serviceIds: [sourcils.id, libre.id, cils.id],
    });
  });

  it("added from a category, a service is preselected in it and sent with it", async () => {
    const regard = category({ name: "Regard" });
    catalogCategories = [regard];
    await renderManager([]);
    fireEvent.click(
      screen.getByRole("button", { name: /Ajouter une prestation ici/ }),
    );
    await flush();
    expect(
      (dialog().getByLabelText(/^Catégorie/) as HTMLSelectElement).value,
    ).toBe(regard.id);
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(
      ok(service({ name: "Soin", categoryId: regard.id })),
    );
    save();
    await flush();
    expect(actions.createServiceAction.mock.calls[0]![0]).toMatchObject({
      name: "Soin",
      categoryId: regard.id,
    });
  });

  it("moved out of its category by its form; changed elsewhere, the category is said by name", async () => {
    const regard = category({ name: "Regard" });
    const mains = category({ name: "Mains" });
    catalogCategories = [regard, mains];
    const cils = service({ name: "Cils", categoryId: regard.id, version: 1 });
    await renderManager([cils]);
    fireEvent.click(screen.getByRole("button", { name: "Modifier Cils" }));
    await flush();
    fireEvent.change(dialog().getByLabelText(/^Catégorie/), {
      target: { value: "" },
    });
    actions.updateServiceAction.mockResolvedValueOnce(fail("stale_service"));
    actions.listServicesAction.mockResolvedValue(
      ok([{ ...cils, categoryId: mains.id, version: 2 }]),
    );
    save();
    await flush();
    expect(actions.updateServiceAction.mock.calls[0]![0]).toEqual({
      serviceId: cils.id,
      expectedVersion: 1,
      changes: { categoryId: null },
    });
    expect(dialog().getByText("Maintenant : Mains")).toBeTruthy();
    expect(dialog().getByText("Ta saisie : sans catégorie")).toBeTruthy();
  });

  it("a category deleted meanwhile is refused on its field", async () => {
    const regard = category({ name: "Regard" });
    catalogCategories = [regard];
    await renderManager([]);
    fireEvent.click(
      screen.getByRole("button", { name: /Ajouter une prestation ici/ }),
    );
    await flush();
    fillSoin();
    actions.createServiceAction.mockResolvedValueOnce(
      fail("category_not_found", { categoryId: ["backend"] }),
    );
    save();
    await flush();
    expect(
      dialog().getByText(
        "Cette catégorie n’existe plus : choisis-en une autre.",
      ),
    ).toBeTruthy();
  });

  it("a service with options says how many; their editor is not offered yet", async () => {
    actions.getBookingSettingsAction.mockResolvedValue(settings);
    actions.listServicesAction.mockResolvedValue(
      ok([service({ name: "Henné" })]),
    );
    actions.getCatalogAction.mockImplementation(async () => {
      const listed = (await actions.listServicesAction()) as {
        ok: true;
        data: ServiceView[];
      };
      return ok({
        categories: [],
        services: listed.data.map((item) => ({
          ...item,
          options: [
            {
              id: "o1",
              question: "Motif",
              required: true,
              choices: [
                {
                  id: "c1",
                  label: "Simple",
                  priceDeltaCents: 0,
                  durationDeltaMinutes: 0,
                },
              ],
            },
          ],
        })),
      });
    });
    render(<ServicesManager scope={A} slug="studio-test" />);
    await flush();
    expect(list().getByText("1 option")).toBeTruthy();
    fireEvent.click(list().getByRole("button", { name: "Modifier Henné" }));
    await flush();
    // CATALOG_CONTRACT.md § 10: not before the public booking knows them.
    expect(dialog().queryByText(/Motif/)).toBeNull();
  });
});

describe("duplicating a service (point 41)", () => {
  it("a deactivated copy, opened for her changes; a lost answer is resent with the same request id", async () => {
    const original = service({ name: "Henné sourcils" });
    await renderManager([original]);
    const copy = service({
      name: "Henné sourcils (copie)",
      active: false,
      displayOrder: original.displayOrder,
    });
    actions.duplicateServiceAction
      .mockResolvedValueOnce(fail("network"))
      .mockResolvedValueOnce(ok(copy));

    const button = () =>
      list().getByRole("button", { name: "Dupliquer Henné sourcils" });
    fireEvent.click(button());
    await flush();
    expect(list().getByRole("alert").textContent).toBe(
      "La copie n’a pas pu être créée. Réessaie.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    actions.listServicesAction.mockResolvedValue(ok([original, copy]));
    fireEvent.click(button());
    await flush();
    const [first, second] = actions.duplicateServiceAction.mock.calls.map(
      ([command]) => command as { serviceId: string; requestId: string },
    );
    expect(first!.serviceId).toBe(original.id);
    expect(second).toEqual(first);

    // Opened at once on the copy, listed deactivated.
    expect(field(/^Nom/).value).toBe("Henné sourcils (copie)");
    expect(
      list()
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Henné sourcils", "Henné sourcils (copie)Désactivée"]);
  });

  it("each new click after an answer is a new copy", async () => {
    const original = service({ name: "Brow lift" });
    await renderManager([original]);
    actions.duplicateServiceAction.mockImplementation(async () =>
      ok(service({ name: "Brow lift (copie)", active: false })),
    );
    for (let click = 0; click < 2; click += 1) {
      fireEvent.click(
        list().getAllByRole("button", { name: "Dupliquer Brow lift" })[0]!,
      );
      await flush();
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });
      await flush();
    }
    const ids = actions.duplicateServiceAction.mock.calls.map(
      ([command]) => (command as { requestId: string }).requestId,
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("shows an 'À domicile' toggle on each service when travel mode is active", async () => {
    const item = service({ name: "Pose gel complète", isMobile: false });
    actions.listServicesAction.mockResolvedValue(ok([item]));
    actions.getBookingSettingsAction.mockResolvedValue(ok({ currency: "EUR" }));
    actions.setServiceMobileAction.mockResolvedValueOnce(
      ok({ ...item, isMobile: true }),
    );

    render(
      <ServicesManager
        scope={{ userId: "u-1", businessId: "b-1" }}
        slug="maison-alma"
        travelEnabled
      />,
    );
    await flush();

    const toggle = screen.getByRole("switch", {
      name: "À domicile pour Pose gel complète",
    });
    expect((toggle as HTMLInputElement).checked).toBe(false);

    fireEvent.click(toggle);
    await flush();

    expect(actions.setServiceMobileAction).toHaveBeenCalledWith({
      serviceId: item.id,
      isMobile: true,
    });
    expect(
      (
        screen.getByRole("switch", {
          name: "À domicile pour Pose gel complète",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
  });
});
