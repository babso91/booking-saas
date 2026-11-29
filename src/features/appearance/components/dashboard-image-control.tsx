"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  dashboardImageAccept,
  type DashboardMediaKind,
} from "../dashboard-media";
import { useDashboardMedia } from "./dashboard-media-provider";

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
  onChange?: (hasImage: boolean) => void;
}) {
  const media = useDashboardMedia();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  if (!media || (kind === "logo" && !media.canEditLogo)) return null;
  const { replace, preview } = media;
  const image = media.images[kind];

  async function update(file: File | null) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await replace(kind, file);
      onChange?.(!!file);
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
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          type="file"
          accept={dashboardImageAccept}
          className="peer sr-only"
          disabled={pending}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void update(file);
          }}
        />
        <label
          htmlFor={id}
          className="flex min-h-11 cursor-pointer items-center rounded-xl border border-line bg-paper-raised px-4 text-sm font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:cursor-wait peer-disabled:opacity-60"
        >
          {image ? labels[kind].change : labels[kind].add}
        </label>
        {image && (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => void update(null)}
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
