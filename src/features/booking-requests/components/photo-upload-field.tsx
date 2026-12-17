"use client";

import { useEffect, useId, useMemo, useState } from "react";

import { TextAreaField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

import {
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS_PER_REQUEST,
} from "../schemas/request";

export function PhotoUploadField({
  files,
  onFilesChange,
  brief,
  onBriefChange,
  promptText,
}: {
  files: File[];
  onFilesChange: (next: File[]) => void;
  brief: string;
  onBriefChange: (next: string) => void;
  promptText?: string | null;
}) {
  const inputId = useId();
  const [clientError, setClientError] = useState<string | null>(null);

  const previews = useMemo(
    () =>
      files.map((file) => ({
        key: `${file.name}-${file.size}-${file.lastModified}`,
        name: file.name,
        url:
          typeof URL !== "undefined" &&
          typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(file)
            : "",
      })),
    [files],
  );

  useEffect(() => {
    return () => {
      if (
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        for (const preview of previews) {
          if (preview.url) URL.revokeObjectURL(preview.url);
        }
      }
    };
  }, [previews]);

  function handleSelect(event: React.ChangeEvent<HTMLInputElement>) {
    setClientError(null);
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (chosen.length === 0) return;

    const accepted: File[] = [...files];
    for (const file of chosen) {
      if (accepted.length >= MAX_PHOTOS_PER_REQUEST) {
        setClientError(`Maximum ${MAX_PHOTOS_PER_REQUEST} photos par demande.`);
        break;
      }
      if (
        !ALLOWED_PHOTO_MIME_TYPES.includes(
          file.type as (typeof ALLOWED_PHOTO_MIME_TYPES)[number],
        )
      ) {
        setClientError(
          `${file.name} : format non pris en charge (JPEG, PNG ou WebP uniquement).`,
        );
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setClientError(
          `${file.name} dépasse 2 Mo. Compressez ou choisissez une autre photo.`,
        );
        continue;
      }
      accepted.push(file);
    }

    onFilesChange(accepted);
  }

  function removeAt(index: number) {
    setClientError(null);
    onFilesChange(files.filter((_, i) => i !== index));
  }

  return (
    <div className="flex flex-col gap-4">
      <TextAreaField
        label="Décrivez votre projet ou besoin"
        optional
        placeholder={
          promptText ||
          "Zone, dimensions, état actuel, référence, modèle d’équipement ou attentes…"
        }
        maxLength={2000}
        value={brief}
        onChange={(e) => onBriefChange(e.target.value)}
      />

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={inputId} className="text-[15px] font-medium text-ink">
            Photos d’inspiration ou de situation
            <span className="ml-1.5 text-[13px] font-normal text-ink-muted">
              facultatif
            </span>
          </label>
          <span className="text-[12.5px] tabular-nums text-ink-muted">
            {files.length} / {MAX_PHOTOS_PER_REQUEST}
          </span>
        </div>

        <p className="text-[13.5px] text-ink-muted">
          {promptText ||
            "JPEG, PNG ou WebP · 2 Mo max par photo · transmises uniquement au professionnel."}
        </p>

        <label
          htmlFor={inputId}
          className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-paper-raised px-4 py-5 text-center transition-colors hover:bg-sand/40"
        >
          <span className="text-[14.5px] font-medium text-ink">
            {files.length >= MAX_PHOTOS_PER_REQUEST
              ? "Limite de 4 photos atteinte"
              : "+ Ajouter des photos"}
          </span>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={files.length >= MAX_PHOTOS_PER_REQUEST}
            onChange={handleSelect}
            className="sr-only"
          />
        </label>

        {clientError ? <Notice tone="error">{clientError}</Notice> : null}

        {previews.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {previews.map((item, idx) => (
              <div
                key={item.key}
                className="relative overflow-hidden rounded-xl border border-line bg-paper"
              >
                {item.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local ObjectURL preview before upload
                  <img
                    src={item.url}
                    alt={item.name}
                    className="h-24 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-24 items-center justify-center p-2 text-center text-[12px] text-ink-muted">
                    {item.name}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => removeAt(idx)}
                  aria-label={`Retirer ${item.name}`}
                  className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-ink/80 text-[13px] text-paper-raised hover:bg-ink"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
