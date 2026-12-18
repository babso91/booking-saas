import "server-only";

import type {
  CreateServiceInput,
  DuplicateServiceInput,
  UpdateServiceInput,
} from "@/features/services/schemas/service";
import { AppException, appErrorMessages } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";
import type { Tables, TablesUpdate } from "@/types/database.generated";

// Professional data access for services. Every query is issued with the
// user's client (RLS enforced) and additionally scoped to the business
// resolved from the session. Creation is one SQL function call
// (public.create_service, idempotent by request); edits are a compare and
// swap on the version the professional read (services.version, owned by the
// database).

const SERVICE_COLUMNS =
  "id, name, description, duration_minutes, price_cents, active, is_mobile, display_order, version, category_id";

type ServiceRow = Pick<
  Tables<"services">,
  | "id"
  | "name"
  | "description"
  | "duration_minutes"
  | "price_cents"
  | "active"
  | "is_mobile"
  | "display_order"
  | "version"
  | "category_id"
>;

export type ServiceDto = {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceCents: number;
  active: boolean;
  isMobile?: boolean;
  displayOrder: number;
  /** null: not in a category (shown last, without a heading). */
  categoryId: string | null;
  /**
   * Pass it back as `expectedVersion` to edit this service. It changes with
   * its fields, its category and its options.
   */
  version: number;
};

function toServiceDto(row: ServiceRow): ServiceDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
    active: row.active,
    isMobile: row.is_mobile,
    displayOrder: row.display_order,
    categoryId: row.category_id,
    version: row.version,
  };
}

export async function listServices(
  client: AppSupabaseClient,
  businessId: string,
): Promise<ServiceDto[]> {
  const { data, error } = await client
    .from("services")
    .select(SERVICE_COLUMNS)
    .eq("business_id", businessId)
    .order("display_order")
    .order("name")
    .order("id");

  if (error) {
    throw databaseException(error);
  }

  return data.map(toServiceDto);
}

export async function getService(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
): Promise<ServiceDto> {
  const { data, error } = await client
    .from("services")
    .select(SERVICE_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", serviceId)
    .maybeSingle();

  if (error) {
    throw databaseException(error);
  }
  if (!data) {
    throw new AppException("not_found");
  }

  return toServiceDto(data);
}

/**
 * Whether the business is currently in "À domicile" mode (travel enabled and
 * no other service performed at a local studio). When true, newly created
 * services default to `is_mobile = true` unless explicitly set otherwise.
 */
async function isAllServicesMobileMode(
  client: AppSupabaseClient,
  businessId: string,
  excludeServiceId: string,
): Promise<boolean> {
  const { data: settings, error: settingsError } = await client
    .from("business_travel_settings")
    .select("enabled")
    .eq("business_id", businessId)
    .maybeSingle();

  if (settingsError) {
    throw databaseException(settingsError);
  }
  if (!settings?.enabled) {
    return false;
  }

  const { data: localService, error: servicesError } = await client
    .from("services")
    .select("id")
    .eq("business_id", businessId)
    .neq("id", excludeServiceId)
    .eq("is_mobile", false)
    .limit(1)
    .maybeSingle();

  if (servicesError) {
    throw databaseException(servicesError);
  }

  return localService === null;
}

/**
 * Creates a service, once per `requestId`: a retry of the same command (a
 * lost answer, a double submission) answers the service it created, as it
 * is now. Two requests create two services, even with the same name.
 */
export async function createService(
  client: AppSupabaseClient,
  businessId: string,
  input: CreateServiceInput,
): Promise<ServiceDto> {
  const { data, error } = await client
    .rpc("create_service", {
      p_business_id: businessId,
      p_request_id: input.requestId,
      p_name: input.name,
      p_description: input.description ?? undefined,
      p_duration_minutes: input.durationMinutes,
      p_price_cents: input.priceCents,
      p_active: input.active,
      p_display_order: input.displayOrder,
      p_category_id: input.categoryId ?? undefined,
    })
    .single();

  if (error) {
    // The category deleted between its check and the insert.
    throw databaseException(
      error,
      error.code === "23503" ? { conflict: "category_not_found" } : {},
    );
  }
  // This request created a service, deleted since: never created again.
  if (data.status === "deleted") {
    throw serviceDeleted();
  }

  try {
    const shouldMarkMobile =
      data.status === "created" &&
      (input.isMobile === true ||
        (input.isMobile === undefined &&
          (await isAllServicesMobileMode(
            client,
            businessId,
            data.service_id,
          ))));

    if (shouldMarkMobile) {
      return await writeService(
        client,
        businessId,
        data.service_id,
        { isMobile: true },
        undefined,
      );
    }
    return await getService(client, businessId, data.service_id);
  } catch (error) {
    // A replay answered just before a concurrent deletion committed.
    if (error instanceof AppException && error.code === "not_found") {
      throw serviceDeleted();
    }
    throw error;
  }
}

/**
 * Copies a service (point 41): description, price, length, category,
 * questions and answers, the people who perform it and its loyalty points.
 * The copy starts deactivated, right after the original. Once per
 * `requestId`, like a creation.
 */
export async function duplicateService(
  client: AppSupabaseClient,
  businessId: string,
  input: DuplicateServiceInput,
): Promise<ServiceDto> {
  const { data, error } = await client
    .rpc("duplicate_service", {
      p_business_id: businessId,
      p_request_id: input.requestId,
      p_service_id: input.serviceId,
    })
    .single();

  if (error) throw databaseException(error);
  if (data.status === "deleted") throw serviceDeleted();

  try {
    if (data.status === "created") {
      const { data: sourceRow, error: sourceError } = await client
        .from("services")
        .select("is_mobile")
        .eq("business_id", businessId)
        .eq("id", input.serviceId)
        .maybeSingle();

      if (sourceError) {
        throw databaseException(sourceError);
      }
      if (sourceRow?.is_mobile) {
        return await writeService(
          client,
          businessId,
          data.service_id,
          { isMobile: true },
          undefined,
        );
      }
    }
    return await getService(client, businessId, data.service_id);
  } catch (error) {
    if (error instanceof AppException && error.code === "not_found") {
      throw serviceDeleted();
    }
    throw error;
  }
}

function serviceDeleted() {
  return new AppException("service_deleted", {
    fieldErrors: { requestId: [appErrorMessages.service_deleted] },
  });
}

type ServiceChanges = UpdateServiceInput["changes"];

function servicePatch(changes: ServiceChanges): TablesUpdate<"services"> {
  const patch: TablesUpdate<"services"> = {};

  if (changes.name !== undefined) patch.name = changes.name;
  if (changes.description !== undefined)
    patch.description = changes.description;
  if (changes.durationMinutes !== undefined)
    patch.duration_minutes = changes.durationMinutes;
  if (changes.priceCents !== undefined) patch.price_cents = changes.priceCents;
  if (changes.active !== undefined) patch.active = changes.active;
  if (changes.isMobile !== undefined) patch.is_mobile = changes.isMobile;
  if (changes.displayOrder !== undefined)
    patch.display_order = changes.displayOrder;
  if (changes.categoryId !== undefined) patch.category_id = changes.categoryId;

  return patch;
}

/** Whether the service already has every value of `patch`. */
function hasValues(row: ServiceRow, patch: TablesUpdate<"services">) {
  return (Object.keys(patch) as (keyof typeof patch)[]).every(
    (column) => row[column as keyof ServiceRow] === patch[column],
  );
}

/**
 * Writes only the changed fields, if the service is still at
 * `expectedVersion` (one UPDATE: the compare and swap is its WHERE, so two
 * concurrent edits of one version never both apply). Otherwise:
 *   - `not_found` when there is no such service of this business;
 *   - the service as it is, when it already has exactly these values (a
 *     retried edit, whatever the version);
 *   - `stale_service`: it changed since it was read; nothing is written.
 * Without `expectedVersion` (activation only) the write is by value.
 */
async function writeService(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
  changes: ServiceChanges,
  expectedVersion: number | undefined,
): Promise<ServiceDto> {
  const patch = servicePatch(changes);

  let query = client
    .from("services")
    .update(patch)
    .eq("business_id", businessId)
    .eq("id", serviceId);
  if (expectedVersion !== undefined)
    query = query.eq("version", expectedVersion);

  const { data, error } = await query.select(SERVICE_COLUMNS).maybeSingle();

  if (error) {
    // A category of another business, or one deleted meanwhile, does not
    // exist for this service (composite foreign key).
    throw error.code === "23503"
      ? new AppException("category_not_found", {
          cause: error,
          fieldErrors: { categoryId: [appErrorMessages.category_not_found] },
        })
      : databaseException(error);
  }
  if (data) {
    return toServiceDto(data);
  }

  // Nothing written: a row of another tenant is invisible under RLS, same
  // answer as a missing id.
  const { data: current, error: readError } = await client
    .from("services")
    .select(SERVICE_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", serviceId)
    .maybeSingle();

  if (readError) {
    throw databaseException(readError);
  }
  if (!current) {
    throw new AppException("not_found");
  }
  if (hasValues(current, patch)) {
    return toServiceDto(current);
  }
  throw new AppException("stale_service", {
    fieldErrors: { expectedVersion: [appErrorMessages.stale_service] },
  });
}

export function updateService(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
  changes: ServiceChanges,
  expectedVersion: number,
): Promise<ServiceDto> {
  return writeService(client, businessId, serviceId, changes, expectedVersion);
}

/** By value; with `expectedVersion`, refused if the service changed since. */
export function setServiceActive(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
  active: boolean,
  expectedVersion?: number,
): Promise<ServiceDto> {
  return writeService(
    client,
    businessId,
    serviceId,
    { active },
    expectedVersion,
  );
}

/** Toggles whether a service is performed at the client's address. */
export function setServiceMobile(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
  isMobile: boolean,
): Promise<ServiceDto> {
  return writeService(client, businessId, serviceId, { isMobile }, undefined);
}

/** Marks all services of a business as mobile or in-studio. */
export async function setAllServicesMobile(
  client: AppSupabaseClient,
  businessId: string,
  isMobile: boolean,
): Promise<ServiceDto[]> {
  const { error } = await client
    .from("services")
    .update({ is_mobile: isMobile })
    .eq("business_id", businessId);

  if (error) {
    throw databaseException(error);
  }

  return listServices(client, businessId);
}

export async function reorderServices(
  client: AppSupabaseClient,
  businessId: string,
  serviceIds: string[],
): Promise<ServiceDto[]> {
  const { error } = await client.rpc("reorder_services", {
    p_business_id: businessId,
    p_service_ids: serviceIds,
  });

  if (error) {
    throw databaseException(error);
  }

  return listServices(client, businessId);
}

/**
 * Deletes a service that was never booked. Booked services are referenced by
 * appointments (history) and must be deactivated instead.
 */
export async function deleteService(
  client: AppSupabaseClient,
  businessId: string,
  serviceId: string,
): Promise<void> {
  const { data, error } = await client
    .from("services")
    .delete()
    .eq("business_id", businessId)
    .eq("id", serviceId)
    .select("id");

  if (error) {
    throw databaseException(
      error,
      error.code === "23503" ? { conflict: "in_use" } : {},
    );
  }
  if (data.length === 0) {
    throw new AppException("not_found");
  }
}
