"use client";

import { useState, type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import type { ServicePhotoDto } from "../data/service-photos";
import {
  MAX_PHOTOS_PER_SERVICE,
  MAX_SERVICE_PHOTO_BYTES,
} from "../lib/photo-bytes";

export type ServicePhotoTarget = {
  id: string;
  name: string;
  active: boolean;
};

export type ServicePhotoManagerProps = {
  services: ServicePhotoTarget[];
  initialPhotos: ServicePhotoDto[];
};

/**
 * Multi-universe pro gallery manager for service photos (Point 38).
 * Strictly uses Higani semantic theme tokens (Classique / Studio / Écrin / Carnet).
 */
export function ServicePhotoManager({
  services,
  initialPhotos,
}: ServicePhotoManagerProps) {
  const [photos, setPhotos] = useState<ServicePhotoDto[]>(initialPhotos);
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(
    serviceId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > MAX_SERVICE_PHOTO_BYTES) {
      setError("La photo doit faire moins de 3 Mo.");
      return;
    }

    setBusyServiceId(serviceId);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("serviceId", serviceId);
      formData.append("file", file);

      const res = await fetch("/api/pro/service-photos", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        photo?: ServicePhotoDto;
        message?: string;
      };
      if (!res.ok || !json.photo) {
        setError(json.message ?? "Impossible d’ajouter cette photo.");
        return;
      }
      setPhotos((prev) => [...prev, json.photo!]);
    } catch {
      setError("Erreur réseau lors de l’envoi de la photo.");
    } finally {
      setBusyServiceId(null);
    }
  }

  async function handleDelete(photo: ServicePhotoDto) {
    setBusyServiceId(photo.serviceId);
    setError(null);
    try {
      const res = await fetch(`/api/pro/service-photos/${photo.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("Impossible de supprimer cette photo.");
        return;
      }
      setPhotos((prev) =>
        prev
          .filter((p) => p.id !== photo.id)
          .map((p) => (p.serviceId === photo.serviceId ? p : p)),
      );
    } catch {
      setError("Erreur réseau lors de la suppression.");
    } finally {
      setBusyServiceId(null);
    }
  }

  async function handleMakePrimary(serviceId: string, photoId: string) {
    const group = photos
      .filter((p) => p.serviceId === serviceId)
      .sort((a, b) => a.position - b.position);
    const orderedIds = [
      photoId,
      ...group.filter((p) => p.id !== photoId).map((p) => p.id),
    ];

    setBusyServiceId(serviceId);
    setError(null);
    try {
      const res = await fetch("/api/pro/service-photos/reorder", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId, photoIds: orderedIds }),
      });
      if (!res.ok) {
        setError("Impossible de changer la photo principale.");
        return;
      }
      setPhotos((prev) =>
        prev.map((p) => {
          if (p.serviceId !== serviceId) return p;
          const idx = orderedIds.indexOf(p.id);
          return idx >= 0 ? { ...p, position: idx } : p;
        }),
      );
    } catch {
      setError("Erreur réseau lors du réordonnancement.");
    } finally {
      setBusyServiceId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-12">
      <header className="flex flex-col gap-1.5">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-accent uppercase">
          Catalogue visuel
        </p>
        <h1 className="font-display text-[32px] leading-tight text-ink">
          Photos par prestation
        </h1>
        <p className="text-[14.5px] text-ink-soft">
          Ajoutez jusqu’à {MAX_PHOTOS_PER_SERVICE} photos par prestation (JPEG,
          PNG ou WebP · 3 Mo max). La première photo sert de couverture sur
          votre mini-site.
        </p>
      </header>

      {error ? (
        <Notice tone="error" title="Action impossible">
          {error}
        </Notice>
      ) : null}

      {services.length === 0 ? (
        <Notice tone="info" title="Aucune prestation active">
          Créez d’abord une prestation dans votre catalogue pour y associer des
          photos.
        </Notice>
      ) : (
        <ul className="flex flex-col gap-4">
          {services.map((service) => {
            const servicePhotos = photos
              .filter((p) => p.serviceId === service.id)
              .sort((a, b) => a.position - b.position);
            const isBusy = busyServiceId === service.id;

            return (
              <li
                key={service.id}
                className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-semibold text-ink">
                      {service.name}
                    </h2>
                    <p className="text-[12.5px] text-ink-muted">
                      {servicePhotos.length}/{MAX_PHOTOS_PER_SERVICE} photos
                    </p>
                  </div>

                  {servicePhotos.length < MAX_PHOTOS_PER_SERVICE ? (
                    <label className="inline-flex cursor-pointer items-center rounded-xl border border-line-strong bg-paper px-3.5 py-2 text-[13px] font-semibold text-ink transition-colors hover:bg-sand">
                      {isBusy ? "Envoi…" : "Ajouter une photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={isBusy}
                        onChange={(e) => void handleUpload(service.id, e)}
                        className="sr-only"
                      />
                    </label>
                  ) : null}
                </div>

                {servicePhotos.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {servicePhotos.map((photo, index) => (
                      <div
                        key={photo.id}
                        className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-2.5"
                      >
                        {photo.signedUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo.signedUrl}
                            alt={photo.altText ?? service.name}
                            className="aspect-[4/3] w-full rounded-lg object-cover"
                          />
                        ) : (
                          <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-sand text-[12px] text-ink-muted">
                            Aperçu prêt
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          {index === 0 ? (
                            <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2 text-[11.5px] font-semibold text-accent-strong">
                              Principale
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleMakePrimary(service.id, photo.id)
                              }
                              className="text-[12px] font-semibold text-ink underline underline-offset-4 hover:text-accent"
                            >
                              Mettre en 1re
                            </button>
                          )}

                          <Button
                            type="button"
                            variant="ghost"
                            size="md"
                            disabled={isBusy}
                            onClick={() => void handleDelete(photo)}
                          >
                            Supprimer
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13.5px] text-ink-muted">
                    Aucune photo associée pour le moment.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
