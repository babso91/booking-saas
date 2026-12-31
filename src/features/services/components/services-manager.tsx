"use client";

import { Crystal } from "@/features/appearance/optics/crystal";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Reorder, useDragControls } from "motion/react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PinIcon, PlusIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { formatPrice } from "@/features/agenda/client/money";
import { callAction, type UiError } from "@/features/auth/client/call-action";
import { describeError } from "@/features/auth/client/error-copy";
import {
  scopeId,
  type DraftScope,
} from "@/features/businesses/client/draft-scope";
import {
  categoriesAfterMove,
  orderAfterMove,
  orderWithSection,
  sectionsOf,
  showcase,
  type CatalogCategory,
} from "@/features/catalog/client/catalog-view";
import type { ServiceOption } from "@/features/catalog/model";
import { serviceLinkPath } from "@/features/catalog/service-link";
import { showcaseOf } from "@/features/experience/catalog/model";
import type { SiteConfig } from "@/features/experience/engine/config";
import type { UsualHours } from "@/features/experience/practical";
import { ClientView } from "@/features/experience/studio/client-view";
import { cn } from "@/lib/cn";

import {
  useCatalogActions,
  type CatalogActions,
} from "../client/catalog-actions";
import { creationKey, pendingCreationSnapshot } from "../client/service-drafts";
import {
  durationLabel,
  type ServiceCommand,
  type ServiceView,
} from "../client/service-form";
import {
  CategorySheet,
  type CategorySheetTarget,
  type CurrentCategory,
} from "./category-sheet";
import { QuickEdit } from "./quick-edit";
import {
  EveryServiceApproval,
  ServiceApproval,
  type Approval,
} from "./service-approval";
import {
  ServiceSheet,
  type CurrentService,
  type ServiceSheetTarget,
} from "./service-sheet";

type Load =
  | { status: "loading" }
  | { status: "error"; error: UiError }
  | {
      status: "ready";
      categories: CatalogCategory[];
      services: ServiceView[];
      /** Read only here: their editor comes with options booked online. */
      options: Record<string, ServiceOption[]>;
      approvals: Record<string, Approval>;
      currency: string;
    };

const approvalsOf = (services: { id: string; approval: Approval }[]) =>
  Object.fromEntries(services.map((service) => [service.id, service.approval]));

/** One reading of her catalogue: categories, services and their options. */
async function readCatalog(catalog: CatalogActions) {
  const result = await callAction(() => catalog.getCatalogAction());
  if (!result.ok) return result;
  const { categories, services } = result.data;
  return {
    ok: true as const,
    data: {
      categories,
      services: services.map((service): ServiceView => ({
        id: service.id,
        name: service.name,
        description: service.description,
        durationMinutes: service.durationMinutes,
        priceCents: service.priceCents,
        active: service.active,
        isMobile: Boolean(service.isMobile),
        displayOrder: service.displayOrder,
        categoryId: service.categoryId,
        version: service.version,
      })),
      options: Object.fromEntries(
        services.map((service) => [service.id, service.options]),
      ),
      approvals: approvalsOf(services),
    },
  };
}

/** A row action in progress or refused. */
type RowState = {
  id: string;
  kind: "active" | "mobile" | "delete" | "duplicate";
  error?: UiError;
};

const linkAction =
  "cursor-pointer text-[14px] font-semibold text-ink underline decoration-line-strong underline-offset-4";

/**
 * Her catalogue (prestations), from one reading (getCatalogAction): her
 * categories in her order, each with its services, then the services
 * without one. Services: create, edit (category included), activate or
 * deactivate, reorder within their section, delete when never booked.
 * Categories: create, rename, show or hide online, reorder, delete (their
 * services stay, without one). Every change is applied at once and shown
 * once the backend confirmed it; reads apply only when they are the latest.
 *
 * Activating or deactivating is sent by value, without version: it sets the
 * one state the professional sees the opposite of, so a stale list can only
 * make it a no-op (the state is already the requested one), never undo a
 * change made elsewhere; the returned service replaces the row.
 */
export function ServicesManager({
  scope,
  slug,
  site = null,
  travelEnabled = false,
}: {
  scope: DraftScope;
  /** Her public page, for each service's direct link (point 29). */
  slug: string;
  /** Her page as her clients see it, to preview a service on it (point 43). */
  site?: SitePreview | null;
  /** True when the pro accepts at-home appointments (shows per-service toggle). */
  travelEnabled?: boolean;
}) {
  // One screen per identity (signed-in user and business). The page can be
  // rendered again for another identity without being unmounted (sign-in
  // as someone else, another business): the key replaces the whole screen
  // during that same render, so no state, draft or pending answer of the
  // previous identity is ever shown, kept or sent under the new one. Late
  // answers of the previous screen land on an unmounted tree and are
  // dropped.
  return (
    <ServicesScreen
      key={scopeId(scope)}
      scope={scope}
      slug={slug}
      site={site}
      travelEnabled={travelEnabled}
    />
  );
}

export type SitePreview = {
  config: SiteConfig;
  hours: UsualHours[] | null;
  /** Her site has a draft of hers; otherwise an example of one. */
  started: boolean;
};

function ServicesScreen({
  scope,
  slug,
  site,
  travelEnabled,
}: {
  scope: DraftScope;
  slug: string;
  site: SitePreview | null;
  travelEnabled: boolean;
}) {
  const catalog = useCatalogActions();
  /** The row whose tools are out: one at a time. */
  const [opened, setOpened] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState<
    | { service: string }
    | { command: ServiceCommand; serviceId: string | null }
    | null
  >(null);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [run, setRun] = useState(0);
  const [sheet, setSheet] = useState<ServiceSheetTarget | null>(null);
  const [categorySheet, setCategorySheet] =
    useState<CategorySheetTarget | null>(null);
  const [row, setRow] = useState<RowState | null>(null);
  const [ordering, setOrdering] = useState<"idle" | "saving" | UiError>("idle");
  const [deleting, setDeleting] = useState<ServiceView | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const reads = useRef(0);
  // One copy per click on « Dupliquer »: kept until answered, so that a
  // retry after a lost answer is the same request (point 41).
  const copies = useRef(new Map<string, string>());
  // An unconfirmed creation kept from earlier (closed form, other page).
  const pendingRaw = useSyncExternalStore(
    noSubscription,
    () => pendingCreationSnapshot(creationKey(scope)),
    () => null,
  );
  const unconfirmedCreation = isUnconfirmed(pendingRaw) && sheet === null;

  useEffect(() => {
    const read = (reads.current += 1);
    void Promise.all([
      readCatalog(catalog),
      callAction(() => catalog.getBookingSettingsAction()),
    ]).then(([list, settings]) => {
      if (read !== reads.current) return;
      if (!list.ok) return setLoad({ status: "error", error: list.error });
      if (!settings.ok)
        return setLoad({ status: "error", error: settings.error });
      setLoad({
        status: "ready",
        ...list.data,
        currency: settings.data.currency,
      });
    });
    return () => {
      reads.current += 1;
    };
  }, [catalog, run]);

  const reload = () => setRun((value) => value + 1);

  function replace(service: ServiceView) {
    setLoad((value) =>
      value.status === "ready"
        ? {
            ...value,
            services: value.services.map((item) =>
              item.id === service.id ? service : item,
            ),
          }
        : value,
    );
  }

  /** Her catalogue read again, kept in step with the list. */
  async function readAgain() {
    const result = await readCatalog(catalog);
    if (result.ok)
      setLoad((value) =>
        value.status === "ready" ? { ...value, ...result.data } : value,
      );
    return result;
  }

  /** The service as it is now (after a refused edit). */
  async function readCurrent(serviceId: string): Promise<CurrentService> {
    const result = await readAgain();
    if (!result.ok) return { status: "error", error: result.error };
    const service = result.data.services.find((item) => item.id === serviceId);
    return service ? { status: "found", service } : { status: "gone" };
  }

  /** The category as it is now (after a refused edit). */
  async function readCategory(categoryId: string): Promise<CurrentCategory> {
    const result = await readAgain();
    if (!result.ok) return { status: "error", error: result.error };
    const category = result.data.categories.find(
      (item) => item.id === categoryId,
    );
    return category ? { status: "found", category } : { status: "gone" };
  }

  /** `afterDelete`: offered by a refused deletion, whose row state it replaces. */
  async function toggleActive(service: ServiceView, afterDelete = false) {
    if ((row && !row.error && !afterDelete) || ordering === "saving") return;
    setRow({ id: service.id, kind: "active" });
    const result = await callAction(() =>
      catalog.setServiceActiveAction({
        serviceId: service.id,
        active: !service.active,
      }),
    );
    if (result.ok) {
      replace(result.data);
      setRow(null);
      setAnnouncement(
        result.data.active
          ? `${result.data.name} est de nouveau proposée.`
          : `${result.data.name} n’est plus proposée.`,
      );
      return;
    }
    setRow({ id: service.id, kind: "active", error: result.error });
    if (result.error.code === "not_found") reload();
  }

  async function toggleMobile(service: ServiceView) {
    if ((row && !row.error) || ordering === "saving") return;
    setRow({ id: service.id, kind: "mobile" });
    const next = !service.isMobile;
    const result = await callAction(() =>
      catalog.setServiceMobileAction({
        serviceId: service.id,
        isMobile: next,
      }),
    );
    if (result.ok) {
      replace(result.data);
      setRow(null);
      setAnnouncement(
        result.data.isMobile
          ? `${result.data.name} est proposée à domicile.`
          : `${result.data.name} se déroule à ton local.`,
      );
      return;
    }
    setRow({ id: service.id, kind: "mobile", error: result.error });
    if (result.error.code === "not_found") reload();
  }

  /** One place up or down within its section. */
  async function move(service: ServiceView, delta: -1 | 1) {
    if (load.status !== "ready" || (row && !row.error) || ordering === "saving")
      return;
    const ids = orderAfterMove(
      load.categories,
      load.services,
      service.id,
      delta,
    );
    if (ids) await saveOrder(service, ids);
  }

  /** The complete list, in its new order; `service` is the one she moved. */
  async function saveOrder(service: ServiceView, ids: string[]) {
    if (load.status !== "ready") return;
    setOrdering("saving");
    const result = await callAction(() =>
      catalog.reorderServicesAction({ serviceIds: ids }),
    );
    if (result.ok) {
      setLoad((value) =>
        value.status === "ready" ? { ...value, services: result.data } : value,
      );
      setOrdering("idle");
      const section = sectionsOf(load.categories, result.data).find((item) =>
        item.services.some((moved) => moved.id === service.id),
      );
      const position =
        section?.services.findIndex((moved) => moved.id === service.id) ?? -1;
      setAnnouncement(
        section && position >= 0
          ? `${service.name} : position ${position + 1} sur ${section.services.length}.`
          : "",
      );
      return;
    }
    setOrdering(result.error);
    // The list changed elsewhere (added or deleted): read it again.
    if (result.error.code === "validation_error") reload();
  }

  async function confirmDelete() {
    if (!deleting) return;
    const service = deleting;
    setRow({ id: service.id, kind: "delete" });
    const result = await callAction(() =>
      catalog.deleteServiceAction({ serviceId: service.id }),
    );
    if (result.ok || result.error.code === "not_found") {
      setLoad((value) =>
        value.status === "ready"
          ? {
              ...value,
              services: value.services.filter((item) => item.id !== service.id),
            }
          : value,
      );
      setRow(null);
      setDeleting(null);
      setAnnouncement(`${service.name} a été supprimée.`);
      return;
    }
    setRow({ id: service.id, kind: "delete", error: result.error });
  }

  /** A copy of the service, deactivated, opened for her changes (point 41). */
  async function duplicate(service: ServiceView) {
    if ((row && !row.error) || ordering === "saving") return;
    const requestId = copies.current.get(service.id) ?? crypto.randomUUID();
    copies.current.set(service.id, requestId);
    setRow({ id: service.id, kind: "duplicate" });
    const result = await callAction(() =>
      catalog.duplicateServiceAction({ serviceId: service.id, requestId }),
    );
    if (result.ok) {
      copies.current.delete(service.id);
      const copy = result.data;
      setLoad((value) =>
        value.status === "ready"
          ? {
              ...value,
              services: value.services.some((item) => item.id === copy.id)
                ? value.services
                : [...value.services, copy],
            }
          : value,
      );
      setRow(null);
      setAnnouncement(
        `${copy.name} a été créée, désactivée. Modifie ce qui change puis active-la.`,
      );
      setSheet({ mode: "edit", service: copy });
      // Its options and its place come from the server.
      reload();
      return;
    }
    // Answered (a refusal): the next click is a new request.
    if (result.error.code !== "network") copies.current.delete(service.id);
    setRow({ id: service.id, kind: "duplicate", error: result.error });
    if (
      result.error.code === "not_found" ||
      result.error.code === "service_not_found"
    )
      reload();
  }

  async function moveCategory(category: CatalogCategory, delta: -1 | 1) {
    if (load.status !== "ready" || (row && !row.error) || ordering === "saving")
      return;
    // Nothing to move from here (already first or last, as she sees it).
    if (!categoriesAfterMove(load.categories, category.id, delta)) return;
    setOrdering("saving");
    // A step from where it is NOW on the server: a move made in another tab
    // meanwhile is kept, and her list shows the order that results.
    const result = await callAction(() =>
      catalog.moveCategoryAction({ categoryId: category.id, offset: delta }),
    );
    if (result.ok) {
      setLoad((value) =>
        value.status === "ready"
          ? { ...value, categories: result.data }
          : value,
      );
      setOrdering("idle");
      const ids = result.data.map((item) => item.id);
      setAnnouncement(
        `${category.name} : position ${ids.indexOf(category.id) + 1} sur ${ids.length}.`,
      );
      return;
    }
    setOrdering(result.error);
    // Deleted elsewhere meanwhile: read them again.
    if (result.error.code === "category_not_found") reload();
  }

  function openCreate(categoryId?: string) {
    setSheet(categoryId ? { mode: "create", categoryId } : { mode: "create" });
  }

  /** A row operation is in flight (an error shown on a row locks nothing). */
  const pending = row !== null && row.error === undefined;

  /** Closes the deletion dialog, whatever its state: nothing stays locked. */
  function closeDelete() {
    setDeleting(null);
    setRow(null);
  }

  /** The scale of the duration strokes: her longest service. */
  const longest =
    load.status === "ready"
      ? Math.max(1, ...load.services.map((item) => item.durationMinutes))
      : 1;

  const deleteError =
    row?.kind === "delete" && row.id === deleting?.id ? row.error : undefined;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-10">
        <header className="flex items-start justify-between gap-4">
          <h1 className="font-display min-w-0 text-[40px] leading-none text-ink sm:text-[52px]">
            Prestations
            {load.status === "ready" && load.services.length > 0 ? (
              <span aria-hidden="true" className="ml-2.5 text-accent">
                {load.services.length}
              </span>
            ) : null}
          </h1>
          <Button
            size="md"
            onClick={() => openCreate()}
            disabled={load.status !== "ready"}
            icon={<PlusIcon size={20} />}
            aria-label="Ajouter une prestation"
            className="max-sm:size-12 max-sm:gap-0 max-sm:rounded-full max-sm:px-0"
          >
            <span className="max-sm:sr-only">Ajouter une prestation</span>
          </Button>
        </header>

        {unconfirmedCreation && load.status === "ready" ? (
          <Notice
            tone="warning"
            title="Une création n’a pas été confirmée"
            action={
              <button
                type="button"
                onClick={() => openCreate()}
                className={linkAction}
              >
                Reprendre la création
              </button>
            }
          >
            La connexion s’était interrompue pendant l’ajout d’une prestation.
            Reprends-la pour la renvoyer : si elle avait déjà été créée, elle ne
            le sera pas une seconde fois.
          </Notice>
        ) : null}

        {load.status === "loading" ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <span className="sr-only" role="status">
              Chargement des prestations…
            </span>
            {[0, 1, 2].map((index) => (
              <span
                key={index}
                className="h-20 animate-pulse rounded-3xl bg-sand/60"
              />
            ))}
          </div>
        ) : load.status === "error" ? (
          <Notice
            tone={load.error.code === "network" ? "offline" : "error"}
            title={describeError(load.error).title}
            action={
              load.error.code === "unauthenticated" ? (
                <Link href="/login" className={linkAction}>
                  Me reconnecter
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLoad({ status: "loading" });
                    reload();
                  }}
                  className={linkAction}
                >
                  Réessayer
                </button>
              )
            }
          >
            Tes prestations n’ont pas pu être chargées.
          </Notice>
        ) : load.services.length === 0 && load.categories.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-paper-raised px-5 py-7">
            <p className="font-display text-[26px] leading-tight text-ink">
              Ajoute ta première prestation
            </p>
            <p className="max-w-prose text-[14.5px] text-ink-soft">
              Une prestation a un nom, une durée et un prix. Elle est ensuite
              proposée quand tu ajoutes un rendez-vous dans l’agenda.
            </p>
            <Button
              size="md"
              onClick={() => openCreate()}
              icon={<PlusIcon size={17} />}
            >
              Ajouter une prestation
            </Button>
          </div>
        ) : (
          <>
            {travelEnabled ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-paper-raised px-4 py-3 text-[13.5px]">
                <span className="flex items-center gap-2 text-ink-soft">
                  <PinIcon size={16} className="shrink-0 text-accent" />
                  Indique sur chaque prestation si tu te déplaces à domicile.
                </span>
                <Link
                  href="/app/settings/travel"
                  className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:text-ink-soft"
                >
                  Régler mes déplacements
                </Link>
              </div>
            ) : null}
            {load.services.length > 1 ? (
              <EveryServiceApproval
                approvals={Object.values(load.approvals)}
                locked={pending || ordering === "saving"}
                onSaved={(services) => {
                  // A reading begun before is late: this answer decides.
                  reads.current += 1;
                  setLoad((value) =>
                    value.status === "ready"
                      ? { ...value, approvals: approvalsOf(services) }
                      : value,
                  );
                  setAnnouncement(
                    services.every((item) => item.approval.required)
                      ? "Tu valides tous tes rendez-vous."
                      : "Tes rendez-vous sont confirmés tout de suite.",
                  );
                }}
              />
            ) : null}
            {typeof ordering === "object" ? (
              <Notice tone="error" title="Ordre non enregistré">
                {ordering.code === "validation_error"
                  ? "Ta liste a changé entre-temps : elle a été rechargée. Recommence le déplacement."
                  : ordering.code === "category_not_found"
                    ? "Cette catégorie a été supprimée entre-temps : ta liste a été rechargée."
                    : "Le nouvel ordre n’a pas pu être enregistré. L’ordre affiché est celui enregistré."}
              </Notice>
            ) : null}
            {sectionsOf(load.categories, load.services).map(
              (section, sectionIndex, sections) => {
                const list = (
                  <ServiceList
                    label={
                      load.categories.length === 0
                        ? "Tes prestations, dans l’ordre"
                        : `Prestations : ${section.category?.name ?? "Sans catégorie"}`
                    }
                    services={section.services}
                    busy={ordering === "saving"}
                    locked={pending || ordering === "saving"}
                    onOrder={(moved, ids) =>
                      saveOrder(moved, orderWithSection(load.services, ids))
                    }
                  >
                    {(service, index, grip) => (
                      <ServiceRow
                        service={service}
                        grip={grip}
                        longest={longest}
                        open={opened === service.id}
                        onOpen={(open) => setOpened(open ? service.id : null)}
                        options={load.options[service.id] ?? []}
                        approval={load.approvals[service.id] ?? null}
                        onApproval={(approval) => {
                          setLoad((value) =>
                            value.status === "ready"
                              ? {
                                  ...value,
                                  approvals: {
                                    ...value.approvals,
                                    [service.id]: approval,
                                  },
                                }
                              : value,
                          );
                          setAnnouncement(
                            approval.required
                              ? `${service.name} : tu valides chaque demande.`
                              : `${service.name} : confirmée tout de suite.`,
                          );
                        }}
                        currency={load.currency}
                        index={index}
                        count={section.services.length}
                        headingLevel={load.categories.length > 0 ? 3 : 2}
                        // Booked online: active, in a category shown online.
                        link={
                          service.active && section.category?.visible !== false
                            ? serviceLinkPath(slug, service)
                            : null
                        }
                        row={row?.id === service.id ? row : null}
                        locked={pending || ordering === "saving"}
                        travelEnabled={travelEnabled}
                        onEdit={() => setSheet({ mode: "edit", service })}
                        onSimulate={
                          site
                            ? () => setPreviewed({ service: service.id })
                            : undefined
                        }
                        readCurrent={() => readCurrent(service.id)}
                        onQuickSaved={(saved) => {
                          replace(saved);
                          setAnnouncement(`${saved.name} est enregistrée.`);
                        }}
                        onGone={() => {
                          setAnnouncement(
                            "Cette prestation n’existe plus : la liste a été rechargée.",
                          );
                          reload();
                        }}
                        onToggle={() => void toggleActive(service)}
                        onToggleMobile={() => void toggleMobile(service)}
                        onDuplicate={() => void duplicate(service)}
                        onMove={(delta) => void move(service, delta)}
                        onDelete={() => {
                          setRow(null);
                          setDeleting(service);
                        }}
                      />
                    )}
                  </ServiceList>
                );
                // Without any category: her list as it always was.
                if (load.categories.length === 0)
                  return (
                    <div key="all" className={card}>
                      <Crystal />
                      {list}
                    </div>
                  );
                return (
                  <CategorySection
                    key={section.category?.id ?? "none"}
                    category={section.category}
                    services={section.services.length}
                    index={sectionIndex}
                    count={
                      sections.filter((item) => item.category !== null).length
                    }
                    locked={pending || ordering === "saving"}
                    onEdit={(category) =>
                      setCategorySheet({
                        mode: "edit",
                        category,
                        serviceCount: section.services.length,
                      })
                    }
                    onMove={(category, delta) =>
                      void moveCategory(category, delta)
                    }
                    onAdd={(category) => openCreate(category.id)}
                  >
                    {list}
                  </CategorySection>
                );
              },
            )}
            <p className="text-[13.5px] text-ink-muted">
              Une prestation désactivée n’est plus proposée pour un nouveau
              rendez-vous. Les rendez-vous déjà pris la gardent.
            </p>
          </>
        )}
        {load.status === "ready" ? (
          <Button
            variant="secondary"
            size="md"
            onClick={() => setCategorySheet({ mode: "create" })}
            className="self-start"
            icon={<PlusIcon size={17} />}
          >
            Ajouter une catégorie
          </Button>
        ) : null}

        <p className="sr-only" role="status">
          {announcement}
        </p>
      </div>

      {load.status === "ready" ? (
        <ServiceSheet
          target={sheet}
          categories={load.categories}
          currency={load.currency}
          scope={scope}
          onClose={() => setSheet(null)}
          onSaved={(service, created) => {
            if (created) {
              // A resend may answer a service already listed: once only.
              setLoad((value) =>
                value.status === "ready"
                  ? {
                      ...value,
                      services: value.services.some(
                        (item) => item.id === service.id,
                      )
                        ? value.services.map((item) =>
                            item.id === service.id ? service : item,
                          )
                        : [...value.services, service],
                    }
                  : value,
              );
              setAnnouncement(`${service.name} a été ajoutée.`);
            } else {
              replace(service);
              setAnnouncement(`${service.name} a été enregistrée.`);
            }
            // The server's order and values decide.
            reload();
          }}
          onGone={reload}
          onReload={reload}
          readCurrent={readCurrent}
          onPreview={
            site
              ? (command, serviceId) => setPreviewed({ command, serviceId })
              : undefined
          }
        />
      ) : null}
      {/* Over the form, which stays as she left it. */}
      {site && previewed && load.status === "ready"
        ? createPortal(
            <ClientView
              config={site.config}
              hours={site.hours}
              catalog={showcaseOf(
                previewCatalog(load, "command" in previewed ? previewed : null),
              )}
              reviews={null}
              {...("command" in previewed
                ? {
                    what: site.started
                      ? "Ta prestation, pas encore enregistrée"
                      : `${EXAMPLE}, avec ta prestation`,
                    unsaved: true,
                  }
                : {
                    what: site.started ? "Ta page" : EXAMPLE,
                    openService: previewed.service,
                  })}
              onClose={() => setPreviewed(null)}
            />,
            document.body,
          )
        : null}

      <CategorySheet
        target={categorySheet}
        onClose={() => setCategorySheet(null)}
        onSaved={(category, created) => {
          setLoad((value) =>
            value.status === "ready"
              ? {
                  ...value,
                  categories: value.categories.some(
                    (item) => item.id === category.id,
                  )
                    ? value.categories.map((item) =>
                        item.id === category.id ? category : item,
                      )
                    : [...value.categories, category],
                }
              : value,
          );
          setAnnouncement(
            created
              ? `Catégorie ${category.name} ajoutée.`
              : `Catégorie ${category.name} enregistrée.`,
          );
          reload();
        }}
        onDeleted={(category) => {
          setAnnouncement(
            `Catégorie ${category.name} supprimée. Ses prestations sont restées, sans catégorie.`,
          );
          reload();
        }}
        onReload={reload}
        readCurrent={readCategory}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Supprimer cette prestation ?"
        description={
          deleting ? `${deleting.name} disparaîtra de ta liste.` : undefined
        }
        confirmLabel={deleteError?.code === "in_use" ? "Compris" : "Supprimer"}
        tone={deleteError?.code === "in_use" ? "default" : "danger"}
        state={row?.kind === "delete" && !row.error ? "loading" : "idle"}
        onConfirm={() =>
          deleteError?.code === "in_use" ? closeDelete() : void confirmDelete()
        }
        onCancel={closeDelete}
      >
        {deleteError ? (
          deleteError.code === "in_use" ? (
            <Notice
              tone="warning"
              title="Elle a déjà des rendez-vous"
              action={
                deleting?.active ? (
                  <button
                    type="button"
                    className={linkAction}
                    onClick={() => {
                      const service = deleting;
                      closeDelete();
                      if (service) void toggleActive(service, true);
                    }}
                  >
                    La désactiver plutôt
                  </button>
                ) : undefined
              }
            >
              Elle ne peut pas être supprimée : son historique est conservé.
              {deleting?.active
                ? " Désactive-la pour ne plus la proposer."
                : " Elle est déjà désactivée."}
            </Notice>
          ) : (
            <Notice tone="error" title="Suppression impossible">
              La prestation n’a pas pu être supprimée. Réessaie.
            </Notice>
          )
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

const EXAMPLE = "Exemple de page (ton site n’est pas encore commencé)";

/**
 * Her catalogue as her clients see it; with a draft, as they would see it
 * with these values: proposed, its category shown. Nothing is saved.
 */
function previewCatalog(
  load: Extract<Load, { status: "ready" }>,
  draft: { command: ServiceCommand; serviceId: string | null } | null,
) {
  const entries = load.services.map((service) => ({
    ...service,
    options: load.options[service.id] ?? [],
    approval: load.approvals[service.id],
  }));
  if (!draft) return showcase(load.categories, entries, load.currency);
  const { command, serviceId } = draft;
  const before = entries.find((service) => service.id === serviceId);
  const shown = {
    id: "preview",
    displayOrder: Number.MAX_SAFE_INTEGER,
    options: [],
    ...before,
    ...command,
    active: true,
  };
  return showcase(
    load.categories.map((category) =>
      category.id === command.categoryId
        ? { ...category, visible: true }
        : category,
    ),
    [...entries.filter((service) => service !== before), shown],
    load.currency,
  );
}

const card = "glass-surface rounded-[24px] border border-line bg-paper-raised";

/** A row's grip, in her hand: dragging starts there and nowhere else. */
type Grip = (event: PointerEvent) => void;

/**
 * A section's services, moved by their grip. The order she leaves is shown
 * until the server answers; refused, the one it keeps comes back.
 */
function ServiceList({
  label,
  services,
  busy,
  locked,
  onOrder,
  children,
}: {
  label: string;
  services: ServiceView[];
  busy: boolean;
  locked: boolean;
  onOrder: (moved: ServiceView, ids: string[]) => Promise<void>;
  children: (service: ServiceView, index: number, grip?: Grip) => ReactNode;
}) {
  const [order, setOrder] = useState<string[] | null>(null);
  const byId = new Map(services.map((service) => [service.id, service]));
  const ids = services.map((service) => service.id);
  // A service added or removed meanwhile: her unfinished order is void.
  const shown =
    order?.length === ids.length && order.every((id) => byId.has(id))
      ? order
      : ids;
  if (services.length === 0) return null;
  return (
    <Reorder.Group
      as="ol"
      axis="y"
      values={shown}
      onReorder={setOrder}
      aria-label={label}
      aria-busy={busy}
    >
      {shown.map((id, index) => (
        <ServiceItem
          key={id}
          id={id}
          onDrop={() => {
            if (shown.some((item, at) => item !== ids[at]))
              void onOrder(byId.get(id)!, shown).then(() => setOrder(null));
          }}
        >
          {(grip) =>
            children(
              byId.get(id)!,
              index,
              shown.length > 1 && !locked ? grip : undefined,
            )
          }
        </ServiceItem>
      ))}
    </Reorder.Group>
  );
}

function ServiceItem({
  id,
  onDrop,
  children,
}: {
  id: string;
  onDrop: () => void;
  children: (grip: Grip) => ReactNode;
}) {
  const controls = useDragControls();
  const [held, setHeld] = useState(false);
  return (
    <Reorder.Item
      as="li"
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragStart={() => setHeld(true)}
      onDragEnd={() => {
        setHeld(false);
        onDrop();
      }}
      whileDrag={{ scale: 1.02 }}
      transition={{ type: "spring", bounce: 0, duration: 0.32 }}
      className={cn(
        "relative min-w-0",
        held
          ? "rounded-[20px] bg-paper-raised shadow-[0_22px_40px_-18px_rgb(var(--shadow-rgb)/0.55)]"
          : "not-first:before:absolute not-first:before:inset-x-4 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line",
      )}
    >
      {children((event) => controls.start(event))}
    </Reorder.Item>
  );
}

function ServiceRow({
  service,
  grip,
  longest,
  open,
  onOpen,
  options,
  approval,
  onApproval,
  currency,
  index,
  count,
  headingLevel,
  link,
  row,
  locked,
  travelEnabled,
  onEdit,
  onSimulate,
  readCurrent,
  onQuickSaved,
  onGone,
  onToggle,
  onToggleMobile,
  onDuplicate,
  onMove,
  onDelete,
}: {
  service: ServiceView;
  /** Unset: alone in its section, or the list is busy. */
  grip?: Grip;
  longest: number;
  /** Its tools are out, under it. */
  open: boolean;
  onOpen: (open: boolean) => void;
  options: ServiceOption[];
  /** Null: a service just made, not read again yet. */
  approval: Approval | null;
  onApproval: (approval: Approval) => void;
  currency: string;
  /** Its place within its section. */
  index: number;
  count: number;
  /** Under a category heading (3), or directly under the page's (2). */
  headingLevel: 2 | 3;
  /** Its direct link, while clients can book it online. */
  link: string | null;
  row: RowState | null;
  locked: boolean;
  travelEnabled: boolean;
  onEdit: () => void;
  /** Its booking walked as a client, nothing booked (point 43). */
  onSimulate?: () => void;
  /** Her duration and price, changed on the row (point 42). */
  readCurrent: () => Promise<CurrentService>;
  onQuickSaved: (service: ServiceView) => void;
  onGone: () => void;
  onToggle: () => void;
  onToggleMobile: () => void;
  onDuplicate: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const switchId = `active-${service.id}`;
  const mobileSwitchId = `mobile-${service.id}`;
  const [quick, setQuick] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closeQuick = () => {
    setQuick(false);
    opener.current?.focus();
  };
  const tool =
    "flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-4 text-[14px] font-medium transition-[background-color,scale] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40";
  const small = cn(tool, "bg-sand/70 text-ink hover:bg-sand");
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const toolsId = `tools-${service.id}`;
  const quiet = !service.active && "opacity-60";
  const price = formatPrice(service.priceCents, currency).replace(
    /[,.]00(?=\D*$)/,
    "",
  );
  return (
    <div className="flex min-w-0 flex-col px-3 py-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        {count > 1 ? (
          // Pointer only: the arrows among the tools do the same by keyboard.
          <span
            aria-hidden="true"
            data-grip=""
            onPointerDown={grip}
            className={cn(
              "-my-2 -ml-1.5 grid h-12 w-7 shrink-0 touch-none place-items-center text-ink-muted select-none",
              grip ? "cursor-grab active:cursor-grabbing" : "opacity-40",
            )}
          >
            <svg width="10" height="18" viewBox="0 0 10 18" fill="currentColor">
              {[2, 9, 16].map((y) => (
                <g key={y}>
                  <circle cx="2" cy={y} r="1.5" />
                  <circle cx="8" cy={y} r="1.5" />
                </g>
              ))}
            </svg>
          </span>
        ) : null}
        <div className={cn("relative min-w-0 flex-1", quiet)}>
          <Heading className="text-[17px] leading-snug font-semibold wrap-anywhere text-ink">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={toolsId}
              onClick={() => onOpen(!open)}
              // The whole left of the row opens its tools.
              className="cursor-pointer rounded text-left after:absolute after:-inset-y-3 after:inset-x-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              {service.name}
            </button>
            {!service.active ? (
              <span className="ml-2 rounded-full bg-sand px-2 py-0.5 align-middle text-[11.5px] font-medium text-ink-soft">
                Désactivée
              </span>
            ) : null}
            {travelEnabled && service.isMobile ? (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 align-middle text-[11.5px] font-medium text-accent-strong">
                <PinIcon size={11} />À domicile
              </span>
            ) : null}
            {approval?.required ? (
              <span className="ml-2 inline-block rounded-full bg-accent-soft px-2 py-0.5 align-middle text-[11.5px] font-medium text-accent-strong">
                À valider
              </span>
            ) : null}
          </Heading>
          {service.description ? (
            <p className="mt-0.5 line-clamp-2 text-[14px] wrap-anywhere text-ink-muted">
              {service.description}
            </p>
          ) : null}
          {/* How long it holds her, against her longest service. */}
          <span aria-hidden="true" className="mt-2.5 block h-[3px] max-w-56">
            <span
              className="block h-full min-w-2 rounded-full bg-accent"
              style={{
                width: `${(service.durationMinutes / longest) * 100}%`,
              }}
            />
          </span>
        </div>
        <div className={cn("flex shrink-0 flex-col items-end", quiet)}>
          <button
            ref={opener}
            type="button"
            onClick={() => setQuick(!quick)}
            disabled={locked}
            aria-expanded={quick}
            // What is written first (voice control), then what it does.
            aria-label={`${durationLabel(service.durationMinutes)}, ${price}, changer la durée et le prix de ${service.name}`}
            className="flex min-h-11 cursor-pointer flex-col items-end justify-center gap-1 rounded-lg px-1.5 tabular-nums transition-colors hover:bg-sand/70 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
          >
            <span className="text-[13.5px] leading-none text-ink-muted">
              {durationLabel(service.durationMinutes)}
            </span>{" "}
            <span className="font-display text-[23px] leading-none whitespace-nowrap text-ink">
              {price}
            </span>
          </button>
          {options.length > 0 ? (
            <span className="px-1.5 text-[12.5px] text-ink-muted">
              {options.length} {options.length > 1 ? "options" : "option"}
            </span>
          ) : null}
        </div>
        <Switch
          id={switchId}
          checked={service.active}
          onChange={onToggle}
          disabled={locked}
          aria-label={`Proposer ${service.name}`}
        />
      </div>

      {quick ? (
        <div className="pt-4">
          <QuickEdit
            service={service}
            currency={currency}
            readCurrent={readCurrent}
            onSaved={(saved) => {
              closeQuick();
              onQuickSaved(saved);
            }}
            onGone={onGone}
            onClose={closeQuick}
          />
        </div>
      ) : null}

      {row?.kind === "active" && row.error ? (
        <p role="alert" className="text-[13.5px] text-danger">
          {row.error.code === "not_found"
            ? "Cette prestation n’existe plus : la liste a été rechargée."
            : "Le changement n’a pas pu être enregistré. Réessaie."}
        </p>
      ) : null}

      {row?.kind === "mobile" && row.error ? (
        <p role="alert" className="text-[13.5px] text-danger">
          {row.error.code === "not_found"
            ? "Cette prestation n’existe plus : la liste a été rechargée."
            : "Le réglage à domicile n’a pas pu être enregistré. Réessaie."}
        </p>
      ) : null}

      {row?.kind === "duplicate" && row.error ? (
        <p role="alert" className="text-[13.5px] text-danger">
          {row.error.code === "not_found" ||
          row.error.code === "service_not_found"
            ? "Cette prestation n’existe plus : la liste a été rechargée."
            : "La copie n’a pas pu être créée. Réessaie."}
        </p>
      ) : null}

      {/* Kept mounted, so it opens from the row and folds back into it. */}
      <div
        id={toolsId}
        inert={!open}
        data-open={open}
        className="grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-250 ease-soft data-[open=true]:grid-rows-[1fr] data-[open=true]:opacity-100 motion-reduce:transition-none"
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 px-0.5 pt-4 pb-1">
            {travelEnabled ? (
              <div className="flex items-center justify-between gap-3 w-full rounded-2xl bg-sand/50 px-4 py-1.5">
                <label
                  htmlFor={mobileSwitchId}
                  className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 text-[13.5px] font-medium text-ink-soft"
                >
                  <PinIcon size={15} className="shrink-0 text-ink-muted" />
                  <span>À domicile</span>
                </label>
                <Switch
                  id={mobileSwitchId}
                  checked={Boolean(service.isMobile)}
                  onChange={onToggleMobile}
                  disabled={locked}
                  aria-label={`À domicile pour ${service.name}`}
                />
              </div>
            ) : null}
            {approval ? (
              <ServiceApproval
                service={service}
                approval={approval}
                onSaved={onApproval}
                onGone={onGone}
              />
            ) : null}

            <button
              type="button"
              onClick={onEdit}
              disabled={locked}
              aria-label={`Modifier ${service.name}`}
              className={cn(tool, "bg-ink text-paper-raised hover:bg-ink-soft")}
            >
              Modifier
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              disabled={locked}
              aria-label={`Dupliquer ${service.name}`}
              className={small}
            >
              {row?.kind === "duplicate" && !row.error ? "Copie…" : "Dupliquer"}
            </button>
            {link ? (
              <>
                {onSimulate ? (
                  <button
                    type="button"
                    onClick={onSimulate}
                    aria-label={`Simuler la réservation de ${service.name}`}
                    className={small}
                  >
                    Simuler
                  </button>
                ) : null}
                <CopyLink path={link} name={service.name} className={small} />
              </>
            ) : null}
            {/* Alone in its section: nowhere to go, no arrows to read. */}
            {count > 1 ? (
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onMove(-1)}
                  disabled={locked || index === 0}
                  aria-label={`Monter ${service.name}`}
                  className={small}
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => onMove(1)}
                  disabled={locked || index === count - 1}
                  aria-label={`Descendre ${service.name}`}
                  className={small}
                >
                  ↓
                </button>
              </span>
            ) : null}
            <button
              type="button"
              onClick={onDelete}
              disabled={locked}
              aria-label={`Supprimer ${service.name}`}
              className={cn(
                tool,
                "bg-transparent text-danger hover:bg-danger-soft/60 sm:ml-auto",
              )}
            >
              Supprimer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Copies the direct link of a service (point 29), to post or send: it opens
 * her page on that service's booking. Refused, the link is shown to copy.
 */
function CopyLink({
  path,
  name,
  className,
}: {
  path: string;
  name: string;
  className: string;
}) {
  // "yes", or the address to copy by hand when the copy is refused.
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  async function copy() {
    // The origin she is on is the one her clients reach.
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      setCopied(url);
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(null), 4000);
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copier le lien de ${name}`}
        className={className}
      >
        Copier le lien
      </button>
      <span
        role="status"
        className="min-w-0 text-[12.5px] wrap-anywhere text-ink-muted"
      >
        {copied === "yes"
          ? "Lien copié"
          : copied
            ? `Copie refusée, copie-le : ${copied}`
            : ""}
      </span>
    </>
  );
}

/**
 * One of her categories: its heading (its name, how many services, whether
 * it is shown online), its moves and its services; or, last, those without
 * a category.
 */
function CategorySection({
  category,
  services,
  index,
  count,
  locked,
  onEdit,
  onMove,
  onAdd,
  children,
}: {
  category: CatalogCategory | null;
  /** How many it holds. */
  services: number;
  index: number;
  /** How many categories she has. */
  count: number;
  locked: boolean;
  onEdit: (category: CatalogCategory) => void;
  onMove: (category: CatalogCategory, delta: -1 | 1) => void;
  onAdd: (category: CatalogCategory) => void;
  children: ReactNode;
}) {
  const headingId = `category-${category?.id ?? "none"}`;
  const name = category?.name ?? "Sans catégorie";
  const small =
    "flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl px-2.5 text-[13.5px] font-medium text-ink-soft hover:bg-sand hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pt-2 pl-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2
            id={headingId}
            className="font-display text-[27px] leading-tight wrap-anywhere text-ink"
          >
            {name}
          </h2>
          <p className="text-[13px] text-ink-muted">
            {services === 0
              ? "Aucune prestation"
              : `${services} ${services > 1 ? "prestations" : "prestation"}`}
            {category && !category.visible
              ? " · masquée : pas réservable en ligne"
              : ""}
          </p>
        </div>
        {category ? (
          <div className="-mx-1 flex items-center gap-1">
            {/* A single category has nowhere to go: no arrows to read. */}
            {count > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => onMove(category, -1)}
                  disabled={locked || index === 0}
                  aria-label={`Monter la catégorie ${name}`}
                  className={small}
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => onMove(category, 1)}
                  disabled={locked || index === count - 1}
                  aria-label={`Descendre la catégorie ${name}`}
                  className={small}
                >
                  ↓
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => onEdit(category)}
              disabled={locked}
              aria-label={`Modifier la catégorie ${name}`}
              className={small}
            >
              Modifier
            </button>
          </div>
        ) : null}
      </div>
      <div className={card}>
        <Crystal />
        {children}
        {category ? (
          <button
            type="button"
            onClick={() => onAdd(category)}
            disabled={locked}
            className={cn(
              "flex min-h-13 w-full cursor-pointer items-center gap-2.5 px-4 text-left text-[14.5px] font-medium text-ink-soft hover:text-ink focus-visible:rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent disabled:opacity-40 sm:px-6",
              services > 0 &&
                "relative before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-line",
            )}
          >
            <PlusIcon size={16} />
            Ajouter une prestation ici
            <span className="sr-only"> ({name})</span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

const noSubscription = () => () => {};

function isUnconfirmed(raw: string | null) {
  if (!raw) return false;
  try {
    return (JSON.parse(raw) as { unconfirmed?: boolean }).unconfirmed === true;
  } catch {
    return false;
  }
}
