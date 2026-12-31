import type { CatalogActions } from "@/features/services/client/catalog-actions";
import type { ServiceCommand } from "@/features/services/client/service-form";

// An invented catalogue kept in memory: the preview edits, moves and switches
// for real, and forgets everything on reload.

type Data<Name extends keyof CatalogActions> = Extract<
  Awaited<ReturnType<CatalogActions[Name]>>,
  { ok: true }
>["data"];
type Catalog = Data<"getCatalogAction">;
type Service = Catalog["services"][number];

const service = (
  id: string,
  categoryId: string | null,
  name: string,
  durationMinutes: number,
  priceCents: number,
  extra: Partial<Service> = {},
): Omit<Service, "displayOrder"> => ({
  id,
  categoryId,
  name,
  durationMinutes,
  priceCents,
  description: null,
  active: true,
  version: 1,
  options: [],
  approval: { required: false, photos: false, photoPrompt: null },
  ...extra,
});

const start: Catalog = {
  categories: [
    { id: "poses", name: "Poses", visible: true, displayOrder: 0, version: 1 },
    {
      id: "entretien",
      name: "Entretien",
      visible: true,
      displayOrder: 1,
      version: 1,
    },
  ],
  services: [
    service("s1", "poses", "Pose cil à cil", 75, 8000, {
      description: "Un cil posé sur chaque cil naturel, effet discret.",
    }),
    service("s2", "poses", "Pose mixte", 90, 8500, {
      description: "Le naturel du cil à cil, un peu plus de matière.",
    }),
    service("s3", "poses", "Volume russe", 105, 9500, {
      description: "Des éventails très fins pour un regard intense.",
      options: [
        {
          id: "o1",
          question: "Quelle courbure ?",
          required: true,
          choices: [
            {
              id: "c1",
              label: "Naturelle",
              priceDeltaCents: 0,
              durationDeltaMinutes: 0,
            },
          ],
        },
      ],
    }),
    service("s4", "entretien", "Remplissage", 60, 5000, {
      description: "Entre deux et trois semaines après la pose.",
    }),
    service("s5", "entretien", "Remplissage volume mixte", 75, 5500),
    service("s6", "entretien", "Dépose", 30, 2000, { active: false }),
    service("s7", null, "Rehaussement de cils", 45, 6000, {
      description: "Tes cils, recourbés et teintés.",
    }),
  ].map((item, displayOrder) => ({ ...item, displayOrder })),
};

const ok = <T>(data: T) => ({ ok: true as const, data });
const gone = {
  ok: false as const,
  error: { code: "not_found" as const, message: "" },
};

export function sampleCatalogActions(): CatalogActions {
  let { categories, services } = start;
  let made = 0;
  /** Changes one service and answers it, as the server does. */
  const change = (input: unknown, patch: Partial<Service>) => {
    const { serviceId } = input as { serviceId: string };
    services = services.map((item) =>
      item.id === serviceId
        ? { ...item, ...patch, version: item.version + 1 }
        : item,
    );
    const found = services.find((item) => item.id === serviceId);
    return found ? ok(found) : gone;
  };
  const add = (item: Omit<Service, "id" | "displayOrder" | "version">) => {
    const created = {
      ...item,
      id: `new-${(made += 1)}`,
      displayOrder: services.length,
      version: 1,
    };
    services = [...services, created];
    return ok(created);
  };
  return {
    getCatalogAction: async () => ok({ categories, services }),
    getBookingSettingsAction: async () =>
      ok({ currency: "EUR" } as Data<"getBookingSettingsAction">),
    createServiceAction: async (input) => {
      const { name, description, durationMinutes, priceCents, categoryId } =
        input as ServiceCommand;
      return add({
        name,
        description,
        durationMinutes,
        priceCents,
        categoryId,
        active: true,
        options: [],
        approval: { required: false, photos: false, photoPrompt: null },
      });
    },
    updateServiceAction: async (input) =>
      change(input, (input as { changes: Partial<Service> }).changes),
    setServiceActiveAction: async (input) =>
      change(input, { active: (input as { active: boolean }).active }),
    setServiceMobileAction: async (input) =>
      change(input, { isMobile: (input as { isMobile: boolean }).isMobile }),
    setServiceApprovalAction: async (input) => {
      const { requiresApproval, photos, photoPrompt } = input as {
        requiresApproval: boolean;
        photos: boolean;
        photoPrompt: string | null;
      };
      return change(input, {
        approval: {
          required: requiresApproval,
          photos,
          photoPrompt: photoPrompt || null,
        },
      });
    },
    setAllServicesApprovalAction: async (input) => {
      const required = (input as { requiresApproval: boolean })
        .requiresApproval;
      services = services.map((item) => ({
        ...item,
        approval: { ...item.approval, required },
      }));
      return ok({ categories, services });
    },
    duplicateServiceAction: async (input) => {
      const { serviceId } = input as { serviceId: string };
      const source = services.find((item) => item.id === serviceId);
      return source
        ? add({ ...source, name: `${source.name} (copie)`, active: false })
        : gone;
    },
    reorderServicesAction: async (input) => {
      const { serviceIds } = input as { serviceIds: string[] };
      services = serviceIds.flatMap((id, displayOrder) => {
        const found = services.find((item) => item.id === id);
        return found ? [{ ...found, displayOrder }] : [];
      });
      return ok(services);
    },
    deleteServiceAction: async (input) => {
      const { serviceId } = input as { serviceId: string };
      services = services.filter((item) => item.id !== serviceId);
      return ok(undefined);
    },
    createCategoryAction: async (input) => {
      const { name, visible } = input as { name: string; visible: boolean };
      const created = {
        id: `new-category-${(made += 1)}`,
        name,
        visible,
        displayOrder: categories.length,
        version: 1,
      };
      categories = [...categories, created];
      return ok(created);
    },
    updateCategoryAction: async (input) => {
      const { categoryId, changes } = input as {
        categoryId: string;
        changes: Partial<Catalog["categories"][number]>;
      };
      categories = categories.map((item) =>
        item.id === categoryId
          ? { ...item, ...changes, version: item.version + 1 }
          : item,
      );
      const found = categories.find((item) => item.id === categoryId);
      return found ? ok(found) : gone;
    },
    moveCategoryAction: async (input) => {
      const { categoryId, offset } = input as {
        categoryId: string;
        offset: -1 | 1;
      };
      const ids = categories.map((item) => item.id);
      const from = ids.indexOf(categoryId);
      const next = [...categories];
      const [moved] = next.splice(from, 1);
      if (moved) next.splice(from + offset, 0, moved);
      categories = next.map((item, displayOrder) => ({
        ...item,
        displayOrder,
      }));
      return ok(categories);
    },
    deleteCategoryAction: async (input) => {
      const { categoryId } = input as { categoryId: string };
      categories = categories.filter((item) => item.id !== categoryId);
      services = services.map((item) =>
        item.categoryId === categoryId ? { ...item, categoryId: null } : item,
      );
      return ok(undefined);
    },
  };
}
