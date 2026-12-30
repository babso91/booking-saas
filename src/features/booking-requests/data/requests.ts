import "server-only";

import { randomUUID } from "node:crypto";

import type { OptionSnapshot } from "@/features/catalog/model";
import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  buildBookingPhotoStoragePath,
  inspectPhotoBytes,
  validatePhotoBatchCount,
} from "../lib/photo-validation";
import type {
  AllowedPhotoMimeType,
  ApproveBookingRequestInput,
  BookingRequestDto,
  BookingRequestPhotoDto,
  BookingRequestStatus,
  CreateBookingRequestInput,
  DeclineBookingRequestInput,
} from "../schemas/request";

export const BOOKING_PHOTO_BUCKET = "booking-request-photos";
const SIGNED_URL_TTL_SECONDS = 15 * 60; // 15 min short-lived private URLs

type RawRequestRow = {
  id: string;
  status: BookingRequestStatus;
  service_id: string;
  service_name_snapshot: string;
  requested_starts_at: string;
  requested_duration_minutes: number;
  requested_price_cents: number;
  currency: string;
  client_first_name: string;
  client_last_name: string | null;
  client_email: string;
  client_phone: string | null;
  project_brief: string | null;
  expires_at: string | null;
  options_snapshot: OptionSnapshot[];
  travel: {
    address: string;
    postalCode: string;
    city?: string;
    feeCents: number;
  } | null;
  approved_starts_at: string | null;
  approved_duration_minutes: number | null;
  approved_price_cents: number | null;
  pro_response_note: string | null;
  decline_reason: string | null;
  appointment_id: string | null;
  created_at: string;
  booking_request_photos?: Array<{
    id: string;
    storage_path: string;
    mime_type: AllowedPhotoMimeType;
    size_bytes: number;
    position: number;
    expires_at: string;
  }>;
};

type UntypedStorageBucket = {
  upload: (
    path: string,
    body: Uint8Array,
    options: { contentType: string; upsert: boolean },
  ) => Promise<{ error: unknown }>;
  remove: (paths: string[]) => Promise<{ error: unknown }>;
  createSignedUrls: (
    paths: string[],
    expiresIn: number,
  ) => Promise<{
    data: Array<{ path: string | null; signedUrl: string }> | null;
    error: unknown;
  }>;
};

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
          limit: (n: number) => Promise<{ data: unknown; error: unknown }>;
        };
      };
    };
  };
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
  storage: {
    from: (bucket: string) => UntypedStorageBucket;
  };
};

export type PublicBookingRequestCreatedDto = {
  id: string;
  status: BookingRequestStatus;
  businessName: string;
  serviceName: string;
  requestedStartsAt: string;
  requestedDurationMinutes: number;
  requestedPriceCents: number;
  currency: string;
  /** The slot is held until then. */
  expiresAt: string;
  photoCount: number;
  replayed: boolean;
};

export type UploadedPhotoFile = {
  bytes: Uint8Array;
};

/**
 * Validates photo magic bytes, uploads to private Supabase Storage, and invokes
 * `public.create_booking_request`. Rolls back uploaded storage objects on error.
 * Service-role client only.
 */
export async function createBookingRequestWithPhotos(
  adminClient: AppSupabaseClient,
  input: CreateBookingRequestInput,
  photos: UploadedPhotoFile[],
  clientIp: string | null = null,
): Promise<PublicBookingRequestCreatedDto> {
  const countErr = validatePhotoBatchCount(photos.length);
  if (countErr && !countErr.ok) {
    throw new AppException("validation_error", {
      fieldErrors: { photos: [countErr.message] },
    });
  }

  const inspected = photos.map((file, idx) => {
    const result = inspectPhotoBytes(file.bytes);
    if (!result.ok) {
      throw new AppException("validation_error", {
        fieldErrors: { photos: [`Photo ${idx + 1} : ${result.message}`] },
      });
    }
    return { bytes: file.bytes, ...result };
  });

  const { projectBrief, ...booking } = input;
  const db = adminClient as unknown as UntypedSupabase;

  // Resolve business id first so Storage objects live under `<businessId>/<requestId>/`.
  const bizRes = await db
    .from("businesses")
    .select("id")
    .eq("slug", input.slug)
    .maybeSingle();

  if (bizRes.error) {
    throw databaseException(bizRes.error as never);
  }
  const businessRow = bizRes.data as { id: string } | null;
  if (!businessRow) {
    throw new AppException("business_not_found");
  }

  const uploadedPaths: string[] = [];
  const photosMetadata: Array<{
    storage_path: string;
    mime_type: AllowedPhotoMimeType;
    size_bytes: number;
  }> = [];

  try {
    const bucket = db.storage.from(BOOKING_PHOTO_BUCKET);

    for (const item of inspected) {
      const storagePath = buildBookingPhotoStoragePath({
        businessId: businessRow.id,
        requestId: input.requestId,
        photoId: randomUUID(),
        extension: item.extension,
      });

      const uploadRes = await bucket.upload(storagePath, item.bytes, {
        contentType: item.mimeType,
        upsert: false,
      });

      if (uploadRes.error) {
        throw new AppException("internal", {
          message: "Impossible d’enregistrer une photo du projet.",
        });
      }

      uploadedPaths.push(storagePath);
      photosMetadata.push({
        storage_path: storagePath,
        mime_type: item.mimeType,
        size_bytes: item.sizeBytes,
      });
    }

    const { data, error } = await db.rpc("create_booking_request", {
      p_booking: booking,
      p_brief: projectBrief ?? null,
      p_photos: photosMetadata,
      p_client_ip: clientIp,
    });

    if (error) {
      throw databaseException(error as never);
    }

    const row = data as {
      id: string;
      status: BookingRequestStatus;
      business_name: string;
      service_name: string;
      requested_starts_at: string;
      requested_duration_minutes: number;
      requested_price_cents: number;
      currency: string;
      expires_at: string;
      replayed: boolean;
    } | null;

    if (!row) {
      throw new AppException("internal", {
        message: "Booking request creation returned no data.",
      });
    }

    // If the request was already replayed, clean up newly uploaded duplicate files.
    if (row.replayed && uploadedPaths.length > 0) {
      await bucket.remove(uploadedPaths).catch(() => undefined);
    }

    return {
      id: row.id,
      status: row.status,
      businessName: row.business_name,
      serviceName: row.service_name,
      requestedStartsAt: new Date(row.requested_starts_at).toISOString(),
      requestedDurationMinutes: row.requested_duration_minutes,
      requestedPriceCents: row.requested_price_cents,
      currency: row.currency,
      expiresAt: new Date(row.expires_at).toISOString(),
      photoCount: row.replayed ? 0 : photosMetadata.length,
      replayed: Boolean(row.replayed),
    };
  } catch (err) {
    if (uploadedPaths.length > 0) {
      await db.storage
        .from(BOOKING_PHOTO_BUCKET)
        .remove(uploadedPaths)
        .catch(() => undefined);
    }
    throw err;
  }
}

/**
 * Deletes the files, then the rows, of photos past `expires_at`: 90 days, or
 * at once when their customer is erased (20261228100000). A failure leaves the
 * rows, so the next run tries again.
 */
export async function purgeExpiredBookingPhotos(
  adminClient: AppSupabaseClient,
  limit = 200,
): Promise<number> {
  const { data, error } = await adminClient
    .from("booking_request_photos")
    .select("id, storage_path")
    .lte("expires_at", new Date().toISOString())
    .order("expires_at")
    .limit(limit);
  if (error) throw databaseException(error);
  if (data.length === 0) return 0;
  const removed = await adminClient.storage
    .from(BOOKING_PHOTO_BUCKET)
    .remove(data.map((photo) => photo.storage_path));
  if (removed.error) throw removed.error;
  const deleted = await adminClient
    .from("booking_request_photos")
    .delete()
    .in(
      "id",
      data.map((photo) => photo.id),
    );
  if (deleted.error) throw databaseException(deleted.error);
  return data.length;
}

/** How many wait for an answer right now. */
export async function countWaitingRequests(
  client: AppSupabaseClient,
  businessId: string,
): Promise<number> {
  const { count, error } = await client
    .from("booking_requests")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString());
  if (error) throw databaseException(error);
  return count ?? 0;
}

export async function listBusinessBookingRequests(
  client: AppSupabaseClient,
  adminClient: AppSupabaseClient | null,
  businessId: string,
): Promise<BookingRequestDto[]> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db
    .from("booking_requests")
    .select(
      `
      id, status, service_id, service_name_snapshot,
      requested_starts_at, requested_duration_minutes, requested_price_cents, currency,
      client_first_name, client_last_name, client_email, client_phone, project_brief,
      expires_at, options_snapshot, travel,
      approved_starts_at, approved_duration_minutes, approved_price_cents,
      pro_response_note, decline_reason, appointment_id, created_at,
      booking_request_photos ( id, storage_path, mime_type, size_bytes, position, expires_at )
    `,
    )
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw databaseException(error as never);
  }

  // An expired photo is only waiting for its file to be deleted.
  const now = Date.now();
  const rows = ((Array.isArray(data) ? data : []) as RawRequestRow[]).map(
    (row) => ({
      ...row,
      booking_request_photos: (row.booking_request_photos ?? []).filter(
        (photo) => new Date(photo.expires_at).getTime() > now,
      ),
    }),
  );

  const allPaths = rows.flatMap((row) =>
    (row.booking_request_photos ?? []).map((p) => p.storage_path),
  );

  const signedMap = new Map<string, string>();
  if (allPaths.length > 0 && adminClient) {
    const adminDb = adminClient as unknown as UntypedSupabase;
    const signedRes = await adminDb.storage
      .from(BOOKING_PHOTO_BUCKET)
      .createSignedUrls(allPaths, SIGNED_URL_TTL_SECONDS);
    if (signedRes.data) {
      for (const item of signedRes.data) {
        if (item.path && item.signedUrl) {
          signedMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  return rows.map((row) => {
    const photos: BookingRequestPhotoDto[] = (row.booking_request_photos ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((p) => ({
        id: p.id,
        storagePath: p.storage_path,
        mimeType: p.mime_type,
        sizeBytes: p.size_bytes,
        position: p.position,
        signedUrl: signedMap.get(p.storage_path) ?? null,
      }));

    return {
      id: row.id,
      // Lapsed a moment ago: the clock writes it down within 5 minutes.
      status:
        row.status === "pending" &&
        row.expires_at &&
        new Date(row.expires_at).getTime() <= now
          ? "expired"
          : row.status,
      serviceId: row.service_id,
      serviceName: row.service_name_snapshot,
      requestedStartsAt: new Date(row.requested_starts_at).toISOString(),
      requestedDurationMinutes: row.requested_duration_minutes,
      requestedPriceCents: row.requested_price_cents,
      currency: row.currency,
      client: {
        firstName: row.client_first_name,
        lastName: row.client_last_name,
        displayName: [row.client_first_name, row.client_last_name]
          .filter(Boolean)
          .join(" "),
        email: row.client_email,
        phone: row.client_phone,
      },
      projectBrief: row.project_brief,
      expiresAt: row.expires_at && new Date(row.expires_at).toISOString(),
      options: row.options_snapshot,
      travel: row.travel && {
        address: row.travel.address,
        postalCode: row.travel.postalCode,
        city: row.travel.city ?? null,
        feeCents: row.travel.feeCents,
      },
      approvedStartsAt: row.approved_starts_at
        ? new Date(row.approved_starts_at).toISOString()
        : null,
      approvedDurationMinutes: row.approved_duration_minutes,
      approvedPriceCents: row.approved_price_cents,
      proResponseNote: row.pro_response_note,
      declineReason: row.decline_reason,
      appointmentId: row.appointment_id,
      photos,
      createdAt: new Date(row.created_at).toISOString(),
    };
  });
}

export async function approveBookingRequest(
  client: AppSupabaseClient,
  businessId: string,
  input: ApproveBookingRequestInput,
): Promise<{
  bookingRequestId: string;
  appointmentId: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  priceCents: number;
}> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("approve_booking_request", {
    p_business_id: businessId,
    p_booking_request_id: input.bookingRequestId,
    p_duration_minutes: input.durationMinutes ?? null,
    p_price_cents: input.priceCents ?? null,
    p_pro_response_note: input.proResponseNote ?? null,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as {
    booking_request_id: string;
    appointment_id: string;
    starts_at: string;
    ends_at: string;
    duration_minutes: number;
    price_cents: number;
  } | null;

  if (!row) {
    throw new AppException("internal", {
      message: "Approval returned no data.",
    });
  }

  return {
    bookingRequestId: row.booking_request_id,
    appointmentId: row.appointment_id,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
  };
}

export async function declineBookingRequest(
  client: AppSupabaseClient,
  businessId: string,
  input: DeclineBookingRequestInput,
): Promise<{ bookingRequestId: string; status: "declined" }> {
  const db = client as unknown as UntypedSupabase;
  const { data, error } = await db.rpc("decline_booking_request", {
    p_business_id: businessId,
    p_booking_request_id: input.bookingRequestId,
    p_reason: input.reason ?? null,
  });

  if (error) {
    throw databaseException(error as never);
  }

  const row = data as { booking_request_id: string } | null;
  if (!row) {
    throw new AppException("internal", {
      message: "Decline returned no data.",
    });
  }

  return {
    bookingRequestId: row.booking_request_id,
    status: "declined",
  };
}
