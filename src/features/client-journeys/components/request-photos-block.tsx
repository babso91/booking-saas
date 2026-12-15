"use client";

import { useState, type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { MAX_CLIENT_PHOTO_COUNT, validateClientPhotoFile } from "../model";

export type SelectedClientPhoto = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  file?: File;
};

export type RequestPhotosBlockProps = {
  brief: string;
  onBriefChange: (value: string) => void;
  photos: SelectedClientPhoto[];
  onPhotosChange: (next: SelectedClientPhoto[]) => void;
  photoPrompt?: string | null;
  allowPhotos?: boolean;
};

/**
 * Public booking block for manual-approval services + 0–4 private photos (#187).
 * Adapts to all Higani mini-site & dashboard universes via semantic tokens.
 */
export function RequestPhotosBlock({
  brief,
  onBriefChange,
  photos,
  onPhotosChange,
  photoPrompt,
  allowPhotos = true,
}: RequestPhotosBlockProps) {
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (picked.length === 0) return;

    if (photos.length + picked.length > MAX_CLIENT_PHOTO_COUNT) {
      setError(`Maximum ${MAX_CLIENT_PHOTO_COUNT} photos par demande.`);
      return;
    }

    const accepted: SelectedClientPhoto[] = [];
    for (const file of picked) {
      const err = validateClientPhotoFile({
        type: file.type,
        size: file.size,
        name: file.name,
      });
      if (err) {
        setError(`${file.name} : ${err}`);
        return;
      }
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}`,
        name: file.name,
        sizeBytes: file.size,
        mimeType: file.type,
        file,
      });
    }

    setError(null);
    onPhotosChange([...photos, ...accepted]);
  }

  function removePhoto(id: string) {
    onPhotosChange(photos.filter((p) => p.id !== id));
    setError(null);
  }

  return (
    <section
      aria-label="Demande sur validation et photos"
      className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-raised p-4 [--line-strong:var(--ink-soft)] [--line:var(--ink-muted)]"
    >
      <div className="flex flex-col gap-1">
        <p className="text-[12px] font-semibold tracking-[0.12em] text-accent uppercase">
          Validation par l’établissement
        </p>
        <p className="text-[14px] text-ink-soft">
          Votre créneau est transmis pour validation. Aucun débit avant
          confirmation.
        </p>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-[13.5px] font-medium text-ink">
          Décrivez votre besoin
        </span>
        <textarea
          rows={3}
          maxLength={1000}
          value={brief}
          onChange={(e) => onBriefChange(e.target.value)}
          placeholder="Précisez la zone, l’historique, la taille ou toute info utile…"
          className="w-full rounded-xl border border-line bg-paper px-3.5 py-2.5 text-[14.5px] text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
        />
      </label>

      {allowPhotos ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13.5px] font-medium text-ink">
                Photos privées ({photos.length}/{MAX_CLIENT_PHOTO_COUNT})
              </p>
              <p className="text-[12.5px] text-ink-muted">
                {photoPrompt?.trim() ||
                  "JPEG, PNG ou WebP · 2 Mo max par photo · visibles uniquement par le pro."}
              </p>
            </div>
            {photos.length < MAX_CLIENT_PHOTO_COUNT ? (
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-line-strong bg-paper px-3 py-2 text-[13px] font-semibold text-ink transition-colors hover:bg-sand">
                Ajouter des photos
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : null}
          </div>

          {error ? (
            <Notice tone="error" title="Photo non ajoutée">
              {error}
            </Notice>
          ) : null}

          {photos.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {photos.map((photo) => (
                <li
                  key={photo.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium text-ink">
                      {photo.name}
                    </p>
                    <p className="text-[12px] text-ink-muted">
                      {Math.max(1, Math.round(photo.sizeBytes / 1024))} Ko
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={() => removePhoto(photo.id)}
                  >
                    Retirer
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
