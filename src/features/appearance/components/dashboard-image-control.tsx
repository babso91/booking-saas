"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  dashboardImageAccept,
  type DashboardMediaKind,
} from "../dashboard-media";
import { useDashboardMedia } from "./dashboard-media-provider";
import { inkOriginOf, type InkOrigin } from "../optics/ink-mask";

const labels = {
  wallpaper: {
    add: "Choisir une photo",
    change: "Remplacer la photo",
    remove: "Retirer la photo",
  },
  logo: {
    add: "Choisir un logo",
    change: "Remplacer le logo",
    remove: "Retirer le logo",
  },
};

export function DashboardImageControl({
  kind,
  onChange,
}: {
  kind: DashboardMediaKind;
  onChange?: (hasImage: boolean, origin: InkOrigin, apply: () => void) => void;
}) {
  const media = useDashboardMedia();
  const id = useId();
  const pointer = useRef<InkOrigin | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  if (!media || (kind === "logo" && !media.canEditLogo)) return null;
  const { replace, preview } = media;
  const image = media.images[kind];

  async function update(file: File | null, origin: InkOrigin) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await replace(
        kind,
        file,
        onChange ? (apply) => onChange(!!file, origin, apply) : undefined,
      );
      setMessage(preview ? "Aperçu mis à jour." : "Enregistré.");
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error && error.message !== "Failed to fetch"
          ? error.message
          : "L’image n’a pas pu être enregistrée. Réessaie.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={
            kind === "logo" ? "Aperçu du logo" : "Aperçu de ta photo de fond"
          }
          className={
            kind === "logo"
              ? "h-16 max-w-40 rounded-xl border border-line bg-paper-raised p-2 object-contain"
              : "h-24 w-40 rounded-xl border border-line object-cover"
          }
        />
      )}
      <div className="relative flex flex-wrap items-center gap-2">
        {/* Anchor the hidden input in this pane so opening the picker can't
            scroll the viewport to a focus target outside the pane. */}
        <input
          id={id}
          type="file"
          accept={dashboardImageAccept}
          className="peer sr-only"
          disabled={pending}
          onKeyDown={() => {
            pointer.current = null;
          }}
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            const origin =
              pointer.current ?? inkOriginOf(input.labels?.[0] ?? input);
            pointer.current = null;
            input.value = "";
            if (file) void update(file, origin);
          }}
        />
        <label
          htmlFor={id}
          onPointerDown={(event) => {
            pointer.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerCancel={() => {
            pointer.current = null;
          }}
          className="flex min-h-11 cursor-pointer items-center rounded-xl border border-line bg-paper-raised px-4 text-sm font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-wait peer-disabled:opacity-60"
        >
          {image ? labels[kind].change : labels[kind].add}
        </label>
        {image && (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={(event) =>
              void update(
                null,
                event.detail
                  ? { x: event.clientX, y: event.clientY }
                  : inkOriginOf(event.currentTarget),
              )
            }
          >
            {labels[kind].remove}
          </Button>
        )}
      </div>
      <p className="text-[13px] text-ink-soft">
        JPEG, PNG, WebP ou AVIF · 4 Mo max.
        {preview &&
          " Dans la démo, l’image est gardée jusqu’au rechargement de la page."}
      </p>
      <p role={failed ? "alert" : "status"} className="text-sm empty:hidden">
        {pending ? "Enregistrement…" : message}
      </p>
    </div>
  );
}
