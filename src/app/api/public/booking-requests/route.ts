import {
  createBookingRequestWithPhotos,
  type UploadedPhotoFile,
} from "@/features/booking-requests/data/requests";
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
// Accepts either multipart/form-data (fields + up to 4 `photos` files) or JSON.
// Creates a pending booking request without locking the agenda until pro approval.
export async function POST(request: Request) {
  try {
    // Enforce trusted ingress identity like /api/bookings and forward IP to SQL rate limiter.
    const clientIp = trustedClientIp(request);

    const contentType = request.headers.get("content-type") ?? "";
    let rawPayload: Record<string, unknown>;
    const photos: UploadedPhotoFile[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      rawPayload = {
        slug: formData.get("slug"),
        serviceId: formData.get("serviceId"),
        requestedStartsAt: formData.get("requestedStartsAt"),
        requestId: formData.get("requestId"),
        firstName: formData.get("firstName"),
        lastName: formData.get("lastName") ?? undefined,
        email: formData.get("email"),
        phone: formData.get("phone") ?? undefined,
        projectBrief: formData.get("projectBrief") ?? undefined,
      };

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

    return jsonOk(
      { bookingRequest: created },
      { status: created.replayed ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
