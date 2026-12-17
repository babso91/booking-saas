import "server-only";

import { randomUUID } from "node:crypto";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  buildServicePhotoStoragePath,
  inspectServicePhotoBytes,
  SERVICE_PHOTO_BUCKET,
  type ServicePhotoMime,
} from "../lib/photo-bytes";

export type ServicePhotoDto = {
  id: string;
  serviceId: string;
  mimeType: ServicePhotoMime;
  sizeBytes: number;
  altText: string | null;
  position: number;
  signedUrl: string | null;
  createdAt: string;
};

export type PublicServicePhotoDto = {
  id: string;
  serviceId: string;
  altText: string | null;
  position: number;
};

const PRO_SIGNED_URL_TTL_SECONDS = 30 * 60;

export async function listBusinessServicePhotos(
  client: AppSupabaseClient,
  adminClient: AppSupabaseClient | null,
  businessId: string,
): Promise<ServicePhotoDto[]> {
  const { data, error } = await client
    .from("service_photos")
    .select(
      "id, service_id, storage_path, mime_type, size_bytes, alt_text, position, created_at",
    )
    .eq("business_id", businessId)
    .order("service_id", { ascending: true })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    throw databaseException(error);
  }

  const rows = data ?? [];
  const paths = rows.map((r) => r.storage_path);
  const signedMap = new Map<string, string>();

  if (paths.length > 0 && adminClient) {
    const signed = await adminClient.storage
      .from(SERVICE_PHOTO_BUCKET)
      .createSignedUrls(paths, PRO_SIGNED_URL_TTL_SECONDS);
    for (const item of signed.data ?? []) {
      if (item.path && item.signedUrl) {
        signedMap.set(item.path, item.signedUrl);
      }
    }
  }

  return rows.map((row) => ({
    id: row.id,
    serviceId: row.service_id,
    mimeType: row.mime_type as ServicePhotoMime,
    sizeBytes: row.size_bytes,
    altText: row.alt_text,
    position: row.position,
    signedUrl: signedMap.get(row.storage_path) ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function uploadServicePhoto(params: {
  client: AppSupabaseClient;
  adminClient: AppSupabaseClient;
  businessId: string;
  serviceId: string;
  bytes: Uint8Array;
  altText?: string | null;
}): Promise<ServicePhotoDto> {
  const inspected = inspectServicePhotoBytes(params.bytes);
  if (!inspected.ok) {
    throw new AppException("validation_error", {
      fieldErrors: { file: [inspected.message] },
    });
  }

  const storagePath = buildServicePhotoStoragePath({
    businessId: params.businessId,
    serviceId: params.serviceId,
    photoId: randomUUID(),
    extension: inspected.extension,
  });

  const bucket = params.adminClient.storage.from(SERVICE_PHOTO_BUCKET);
  const uploadRes = await bucket.upload(storagePath, params.bytes, {
    contentType: inspected.mimeType,
    upsert: false,
  });

  if (uploadRes.error) {
    throw new AppException("internal", {
      message: "Impossible d’enregistrer la photo pour cette prestation.",
    });
  }

  try {
    const { data, error } = await params.client.rpc("attach_service_photo", {
      p_business_id: params.businessId,
      p_service_id: params.serviceId,
      p_storage_path: storagePath,
      p_mime_type: inspected.mimeType,
      p_size_bytes: inspected.sizeBytes,
      p_alt_text: params.altText ?? undefined,
    });

    if (error) {
      throw databaseException(error);
    }

    const row = data as {
      id: string;
      service_id: string;
      storage_path: string;
      mime_type: ServicePhotoMime;
      size_bytes: number;
      alt_text: string | null;
      position: number;
      created_at: string;
    } | null;

    if (!row) {
      throw new AppException("internal", {
        message: "Enregistrement photo incomplet.",
      });
    }

    const signed = await bucket.createSignedUrl(
      row.storage_path,
      PRO_SIGNED_URL_TTL_SECONDS,
    );

    return {
      id: row.id,
      serviceId: row.service_id,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      altText: row.alt_text,
      position: row.position,
      signedUrl: signed.data?.signedUrl ?? null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  } catch (err) {
    await bucket.remove([storagePath]).catch(() => undefined);
    throw err;
  }
}

export async function deleteServicePhoto(params: {
  client: AppSupabaseClient;
  adminClient: AppSupabaseClient;
  businessId: string;
  photoId: string;
}): Promise<{ id: string; serviceId: string }> {
  const { data, error } = await params.client.rpc("delete_service_photo", {
    p_business_id: params.businessId,
    p_photo_id: params.photoId,
  });

  if (error) {
    throw databaseException(error);
  }

  const row = data as {
    id: string;
    service_id: string;
    storage_path: string;
  } | null;

  if (!row) {
    throw new AppException("not_found");
  }

  await params.adminClient.storage
    .from(SERVICE_PHOTO_BUCKET)
    .remove([row.storage_path])
    .catch(() => undefined);

  return { id: row.id, serviceId: row.service_id };
}

export async function reorderServicePhotos(params: {
  client: AppSupabaseClient;
  businessId: string;
  serviceId: string;
  photoIds: string[];
}): Promise<void> {
  const { error } = await params.client.rpc("reorder_service_photos", {
    p_business_id: params.businessId,
    p_service_id: params.serviceId,
    p_photo_ids: params.photoIds,
  });

  if (error) {
    throw databaseException(error);
  }
}

export async function getPublicServicePhotos(
  client: AppSupabaseClient,
  slug: string,
): Promise<PublicServicePhotoDto[]> {
  const { data, error } = await client.rpc("get_public_service_photos", {
    p_slug: slug,
  });

  if (error) {
    throw databaseException(error);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    serviceId: row.service_id,
    altText: row.alt_text,
    position: row.position,
  }));
}

export async function resolvePublicServicePhoto(
  adminClient: AppSupabaseClient,
  slug: string,
  photoId: string,
): Promise<{
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
} | null> {
  const { data, error } = await adminClient.rpc(
    "resolve_public_service_photo",
    {
      p_slug: slug,
      p_photo_id: photoId,
    },
  );

  if (error) {
    throw databaseException(error);
  }

  const first = Array.isArray(data) ? data[0] : null;
  if (!first) return null;

  return {
    storagePath: first.storage_path,
    mimeType: first.mime_type,
    sizeBytes: first.size_bytes,
  };
}
