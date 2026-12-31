import {
  createBookingRequestWithPhotos,
  type UploadedPhotoFile,
} from "@/features/booking-requests/data/requests";
import { kickRequestEmails } from "@/features/booking-requests/data/emails";
import {
  createBookingRequestSchema,
  MAX_PHOTOS_PER_REQUEST,
} from "@/features/booking-requests/schemas/request";
import { trustedClientIp } from "@/lib/client-identity";
import { AppException, validationException } from "@/lib/errors";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/types";

// POST /api/public/booking-requests
// The body of POST /api/bookings plus `projectBrief`, as JSON; with photos,
// multipart/form-data: that JSON in `request`, up to 4 files in `photos`.
// The slot is held for 24 h at most (docs/MANUAL_APPROVAL_PHOTOS_CONTRACT.md).
export async function POST(request: Request) {
  try {
    // Enforce trusted ingress identity like /api/bookings and forward IP to SQL rate limiter.
    const clientIp = trustedClientIp(request);

    const contentType = request.headers.get("content-type") ?? "";
    let rawPayload: Record<string, unknown>;
    const photos: UploadedPhotoFile[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      try {
        rawPayload = JSON.parse(String(formData.get("request")));
      } catch {
        throw new AppException("validation_error");
      }

      const fileEntries = formData.getAll("photos");
      if (fileEntries.length > MAX_PHOTOS_PER_REQUEST) {
        throw new AppException("validation_error", {
          fieldErrors: {
            photos: [`Maximum ${MAX_PHOTOS_PER_REQUEST} photos par demande.`],
          },
        });
      }

      for (const entry of fileEntries) {
        if (entry instanceof File && entry.size > 0) {
          const buffer = await entry.arrayBuffer();
          photos.push({ bytes: new Uint8Array(buffer) });
        }
      }
    } else {
      const jsonBody = await readJsonBody(request);
      if (!jsonBody || typeof jsonBody !== "object") {
        throw new AppException("validation_error", {
          message: "Corps de requête invalide.",
        });
      }
      rawPayload = jsonBody as Record<string, unknown>;
    }

    const parsed = createBookingRequestSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw validationException(parsed.error);
    }

    const adminClient = createAdminSupabaseClient() as AppSupabaseClient;
    const created = await createBookingRequestWithPhotos(
      adminClient,
      parsed.data,
      photos,
      clientIp,
    );

    if (!created.replayed) kickRequestEmails(adminClient, created.id);

    return jsonOk(
      { bookingRequest: created },
      { status: created.replayed ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
