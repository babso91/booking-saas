import "server-only";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import type {
  ArrivalWindowMinutes,
  BusinessTravelSettingsDto,
  PublicTravelConfigDto,
  ReplaceTravelSettingsInput,
  ServiceAddressInput,
  TravelZoneDto,
} from "../schemas/travel";

export const DEFAULT_TRAVEL_SETTINGS: BusinessTravelSettingsDto = {
  enabled: false,
  travelBufferMinutes: 0,
  arrivalWindowMinutes: 0,
  travelFeeCents: 0,
  requireAccessNotes: false,
  enRouteEtaMinutes: 15,
  zones: [],
};

type RawZone = {
  id?: string;
  weekday: number;
  label: string;
  postal_codes: string[];
};

type RawTravelConfig = {
  enabled: boolean;
  travel_buffer_minutes: number;
  arrival_window_minutes: number;
  travel_fee_cents: number;
  require_access_notes: boolean;
  en_route_eta_minutes?: number;
  zones?: RawZone[];
  mobile_service_ids?: string[];
};

// The generated Database types are regenerated when migrations are applied
// locally; keep the narrow untyped bridge strictly scoped to our new tables/RPCs.
type UntypedSupabase = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{ data: unknown; error: unknown }>;
        order: (
          column: string,
          opts: { ascending: boolean },
        ) => {
          order: (
            column: string,
            opts: { ascending: boolean },
          ) => Promise<{ data: unknown; error: unknown }>;
        };
      };
    };
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
};

function toArrivalWindow(value: number | undefined): ArrivalWindowMinutes {
  if (value === 15 || value === 30 || value === 45 || value === 60)
    return value;
  return 0;
}

function mapZones(raw: RawZone[] | undefined): TravelZoneDto[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((zone) => ({
    id: zone.id ?? `${zone.weekday}-${zone.label}`,
    weekday: zone.weekday,
    label: zone.label,
    postalCodes: Array.isArray(zone.postal_codes) ? zone.postal_codes : [],
  }));
}

export async function getBusinessTravelSettings(
  client: AppSupabaseClient,
  businessId: string,
): Promise<BusinessTravelSettingsDto> {
  const db = client as unknown as UntypedSupabase;

  const [settingsRes, zonesRes] = await Promise.all([
    db
      .from("business_travel_settings")
      .select(
        "enabled, travel_buffer_minutes, arrival_window_minutes, travel_fee_cents, require_access_notes, en_route_eta_minutes",
      )
      .eq("business_id", businessId)
      .maybeSingle(),
    db
      .from("business_travel_zones")
      .select("id, weekday, label, postal_codes")
      .eq("business_id", businessId)
      .order("weekday", { ascending: true })
      .order("label", { ascending: true }),
  ]);

  if (settingsRes.error) {
    throw databaseException(settingsRes.error as never);
  }
  if (zonesRes.error) {
    throw databaseException(zonesRes.error as never);
  }

  const row = settingsRes.data as RawTravelConfig | null;
  const zones = mapZones(zonesRes.data as RawZone[] | undefined);

  if (!row) {
    return { ...DEFAULT_TRAVEL_SETTINGS, zones };
  }

  return {
    enabled: Boolean(row.enabled),
    travelBufferMinutes: row.travel_buffer_minutes ?? 0,
    arrivalWindowMinutes: toArrivalWindow(row.arrival_window_minutes),
    travelFeeCents: row.travel_fee_cents ?? 0,
    requireAccessNotes: Boolean(row.require_access_notes),
    enRouteEtaMinutes: row.en_route_eta_minutes ?? 15,
    zones,
  };
}

export async function replaceBusinessTravelSettings(
  client: AppSupabaseClient,
  businessId: string,
  input: ReplaceTravelSettingsInput,
): Promise<BusinessTravelSettingsDto> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("replace_business_travel_settings", {
    p_business_id: businessId,
    p_enabled: input.enabled,
    p_travel_buffer_minutes: input.travelBufferMinutes,
    p_arrival_window_minutes: input.arrivalWindowMinutes,
    p_travel_fee_cents: input.travelFeeCents,
    p_require_access_notes: input.requireAccessNotes,
    p_en_route_eta_minutes: input.enRouteEtaMinutes,
    p_zones: input.zones.map((zone) => ({
      weekday: zone.weekday,
      label: zone.label,
      postal_codes: zone.postalCodes,
    })),
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as RawTravelConfig | null;
  if (!row) {
    throw new AppException("internal", {
      message: "Travel settings update returned no data.",
    });
  }

  return {
    enabled: Boolean(row.enabled),
    travelBufferMinutes: row.travel_buffer_minutes ?? 0,
    arrivalWindowMinutes: toArrivalWindow(row.arrival_window_minutes),
    travelFeeCents: row.travel_fee_cents ?? 0,
    requireAccessNotes: Boolean(row.require_access_notes),
    enRouteEtaMinutes: row.en_route_eta_minutes ?? 15,
    zones: mapZones(row.zones),
  };
}

export async function getPublicTravelConfig(
  client: AppSupabaseClient,
  slug: string,
): Promise<PublicTravelConfigDto | null> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("get_public_travel_config", {
    p_slug: slug,
  });

  if (error) {
    throw databaseException(error as never);
  }

  if (data === null || data === undefined) {
    return null;
  }

  const row = data as RawTravelConfig;
  return {
    enabled: Boolean(row.enabled),
    travelBufferMinutes: row.travel_buffer_minutes ?? 0,
    arrivalWindowMinutes: toArrivalWindow(row.arrival_window_minutes),
    travelFeeCents: row.travel_fee_cents ?? 0,
    requireAccessNotes: Boolean(row.require_access_notes),
    zones: mapZones(row.zones),
    mobileServiceIds: Array.isArray(row.mobile_service_ids)
      ? row.mobile_service_ids
      : [],
  };
}

/**
 * Service-role only: attaches & validates the client's field address against
 * the business's weekday tour zones after `create_public_booking`.
 */
export async function attachAppointmentTravelDetails(
  adminClient: AppSupabaseClient,
  appointmentId: string,
  travel: ServiceAddressInput,
): Promise<void> {
  const db = adminClient as unknown as UntypedSupabase;
  const { error } = await db.rpc("attach_appointment_travel_details", {
    p_appointment_id: appointmentId,
    p_service_address: travel.address,
    p_service_postal_code: travel.postalCode,
    p_service_city: travel.city,
    p_service_lat: travel.lat ?? null,
    p_service_lng: travel.lng ?? null,
    p_access_notes: travel.accessNotes ?? null,
  });

  if (error) {
    throw databaseException(error as never);
  }
}

export type AppointmentTravelDetailsDto = {
  clientPhone: string | null;
  serviceAddress: string | null;
  accessNotes: string | null;
  arrivalWindowMinutes: number;
  travelFeeCents: number;
  enRouteNotifiedAt: string | null;
};

export async function getAppointmentTravelDetails(
  client: AppSupabaseClient,
  businessId: string,
  appointmentId: string,
): Promise<AppointmentTravelDetailsDto | null> {
  const { data, error } = await client
    .from("appointments")
    .select(
      "service_address, access_notes, arrival_window_minutes_snapshot, travel_fee_cents_snapshot, en_route_notified_at, clients!inner(phone)",
    )
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    throw databaseException(error);
  }
  if (!data) return null;

  const clientRow = data.clients as { phone?: string | null } | null;
  return {
    clientPhone: clientRow?.phone ?? null,
    serviceAddress: data.service_address ?? null,
    accessNotes: data.access_notes ?? null,
    arrivalWindowMinutes: data.arrival_window_minutes_snapshot ?? 0,
    travelFeeCents: data.travel_fee_cents_snapshot ?? 0,
    enRouteNotifiedAt: data.en_route_notified_at
      ? new Date(data.en_route_notified_at).toISOString()
      : null,
  };
}

export async function markAppointmentEnRoute(
  client: AppSupabaseClient,
  businessId: string,
  appointmentId: string,
): Promise<{ enRouteNotifiedAt: string }> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("mark_appointment_en_route", {
    p_business_id: businessId,
    p_appointment_id: appointmentId,
  });

  if (error) {
    throw databaseException(error as never);
  }

  return {
    enRouteNotifiedAt: new Date(String(data)).toISOString(),
  };
}
