"use client";

import { motion } from "motion/react";
import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import type { Focal, PhotoSlot } from "../engine/config";
import {
  MAX_PHOTO_BYTES,
  PHOTO_ACCEPT,
  photoErrorText,
  useStudioPhoto,
} from "./photos";

// The photo editor of the studio. The whole photo is shown, and she
// drags a target onto what must stay visible (the eye, the nail, the
// gaze). Three live crops show the photo the way her compositions will:
// a portrait, an arch, a band. Arrows move the target from the keyboard.
// "Depuis mon téléphone" sends a photo of hers (verified and resized by
// the server, docs/SITE_PUBLISHING_CONTRACT.md § 8); "Mes photos" reuses
// one already sent.

/** How sending a photo ended: its asset id, or why not (an error code). */
export type UploadOutcome =
  { ok: true; id: string } | { ok: false; code: string };

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

export function PhotoEditor({
  slot,
  id,
  focal,
  library,
  onFocal,
  onReplace,
  onRemove,
  onUpload,
  onDelete,
  onBack,
  title,
  children,
}: {
  slot: PhotoSlot;
  /** What this place is called, when its slot does not say (a service). */
  title?: string;
  /** Her photo in this place; null: none yet. */
  id: string | null;
  focal: Focal;
  /** Her photos already sent and ready (asset ids, latest first). */
  library: string[];
  onFocal: (focal: Focal) => void;
  onReplace: (id: string) => void;
  /** Takes the photo out of this place (a work: the work itself). */
  onRemove?: () => void;
  onUpload: (file: File) => Promise<UploadOutcome>;
  /** Out of her library: deleted, or `forGood` revoked everywhere. */
  onDelete?: (
    id: string,
    forGood: boolean,
  ) => Promise<{ ok: true } | { ok: false; code: string }>;
  onBack: () => void;
  children?: ReactNode;
}) {
  const photo = useStudioPhoto();
  const pad = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** The photo she asked to delete, and where that stands. */
  const [deleting, setDeleting] = useState<{
    id: string;
    inUse: boolean;
    busy: boolean;
    error: string | null;
  } | null>(null);

  async function remove(target: string, forGood: boolean) {
    if (!onDelete) return;
    setDeleting({ id: target, inUse: forGood, busy: true, error: null });
    const result = await onDelete(target, forGood);
    if (result.ok) {
      setDeleting(null);
      return;
    }
    // Still used by her draft or a published version: she may revoke it.
    const inUse = result.code === "site_asset_in_use";
    setDeleting({
      id: target,
      inUse: inUse || forGood,
      busy: false,
      error: inUse ? null : photoErrorText(result.code),
    });
  }

  async function send(picked: File) {
    setFailure(null);
    // Said at once, without sending: the server would refuse it anyway.
    if (picked.size > MAX_PHOTO_BYTES)
      return setFailure(photoErrorText("site_photo_too_large"));
    if (!PHOTO_ACCEPT.split(",").includes(picked.type))
      return setFailure(photoErrorText("site_photo_unsupported"));
    setSending(true);
    const outcome = await onUpload(picked);
    setSending(false);
    if (outcome.ok) onReplace(outcome.id);
    else setFailure(photoErrorText(outcome.code));
  }

  function place(event: PointerEvent<HTMLDivElement>) {
    const box = pad.current?.getBoundingClientRect();
    if (!box) return;
    onFocal({
      x: clamp(((event.clientX - box.left) / box.width) * 100),
      y: clamp(((event.clientY - box.top) / box.height) * 100),
    });
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 2;
    const moves: Record<string, Focal> = {
      ArrowLeft: { x: focal.x - step, y: focal.y },
      ArrowRight: { x: focal.x + step, y: focal.y },
      ArrowUp: { x: focal.x, y: focal.y - step },
      ArrowDown: { x: focal.x, y: focal.y + step },
    };
    const next = moves[event.key];
    if (!next) return;
    event.preventDefault();
    onFocal({ x: clamp(next.x), y: clamp(next.y) });
  }

  const position = `${focal.x}% ${focal.y}%`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="-ml-2 flex h-11 cursor-pointer items-center gap-1 rounded-full px-2 text-[14px] font-medium"
        >
          ← Réglages
        </button>
        <span className="text-[14px] font-semibold">
          {title ??
            (slot === "logo"
              ? "Logo"
              : slot === "cover"
                ? "Photo de couverture"
                : slot === "portrait"
                  ? "Ton portrait"
                  : `Réalisation ${Number(slot) + 1}`)}
        </span>
      </div>

      {children}

      {slot === "logo" ? (
        id ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            crossOrigin="anonymous"
            src={photo(id, 480)}
            alt="Aperçu du logo"
            className="mx-auto h-24 max-w-full object-contain"
          />
        ) : (
          <p className="text-sm text-black/60">
            Ton nom apparaît en haut du site quand tu n’ajoutes aucun logo.
          </p>
        )
      ) : id ? (
        <p className="text-[13.5px] leading-snug text-black/60">
          Glisse la cible sur ce qui doit toujours rester visible : un visage,
          une main, un détail.
        </p>
      ) : (
        <p className="rounded-xl bg-black/5 p-3 text-[13.5px] leading-snug">
          Pas encore de photo ici : ajoute la tienne. Sur ton site, cet
          emplacement reste dessiné aux couleurs de ton univers en attendant.
        </p>
      )}

      {id && slot !== "logo" ? (
        <div className="flex justify-center rounded-2xl bg-[#ECECE8] p-2">
          <div
            ref={pad}
            role="slider"
            tabIndex={0}
            aria-label="Point focal de la photo"
            aria-valuetext={`${focal.x} % depuis la gauche, ${focal.y} % depuis le haut`}
            aria-valuenow={focal.x}
            aria-valuemin={0}
            aria-valuemax={100}
            onKeyDown={nudge}
            onPointerDown={(event) => {
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // An already released pointer: the drag still follows moves.
              }
              setDragging(true);
              place(event);
            }}
            onPointerMove={(event) => {
              if (dragging) place(event);
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            className="relative inline-block cursor-crosshair touch-none overflow-hidden rounded-xl outline-none select-none focus-visible:ring-3 focus-visible:ring-[#2B3BFF]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              crossOrigin="anonymous"
              src={photo(id, 828)}
              alt=""
              draggable={false}
              className="block max-h-[30dvh] w-auto max-w-full"
            />
            {/* Thirds: where the eye naturally lands. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,transparent_33.2%,rgba(255,255,255,.35)_33.3%,transparent_33.5%,transparent_66.5%,rgba(255,255,255,.35)_66.6%,transparent_66.8%),linear-gradient(0deg,transparent_33.2%,rgba(255,255,255,.35)_33.3%,transparent_33.5%,transparent_66.5%,rgba(255,255,255,.35)_66.6%,transparent_66.8%)]"
            />
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-white shadow-[0_0_0_2px_rgba(0,0,0,.35),0_8px_20px_rgba(0,0,0,.35)]"
              animate={{
                left: `${focal.x}%`,
                top: `${focal.y}%`,
                scale: dragging ? 1.18 : 1,
              }}
              transition={{
                type: "spring",
                stiffness: 600,
                damping: 38,
                mass: 0.6,
              }}
            >
              <span className="size-2.5 rounded-full bg-white shadow-[0_0_0_2px_rgba(0,0,0,.35)]" />
            </motion.span>
          </div>
        </div>
      ) : null}

      {id && slot !== "logo" ? (
        <div>
          <p className="text-[13px] text-black/55">Dans tes compositions</p>
          <div className="mt-2 grid grid-cols-[1fr_1fr_1.6fr] items-end gap-2">
            {[
              { label: "Portrait", className: "aspect-[4/5] rounded-lg" },
              {
                label: "Arche",
                className: "aspect-[3/4] rounded-t-full rounded-b-lg",
              },
              { label: "Bandeau", className: "aspect-[16/10] rounded-lg" },
            ].map((crop) => (
              <figure key={crop.label} className="flex flex-col gap-1">
                <span
                  className={`relative block overflow-hidden bg-black/10 ${crop.className}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    crossOrigin="anonymous"
                    src={photo(id, 480)}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover transition-[object-position] duration-150"
                    style={{ objectPosition: position }}
                  />
                </span>
                <figcaption className="text-center text-[12px] text-black/55">
                  {crop.label}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => file.current?.click()}
          disabled={sending}
          className="h-11 cursor-pointer rounded-full bg-[#141414] px-4 text-[14px] font-semibold text-white disabled:cursor-wait disabled:opacity-60"
        >
          {sending ? "Envoi et vérification…" : "Depuis mon téléphone"}
        </button>
        {library.length ? (
          <button
            type="button"
            onClick={() => setPicking((value) => !value)}
            aria-expanded={picking}
            className="h-11 cursor-pointer rounded-full bg-black/5 px-4 text-[14px] font-medium"
          >
            Mes photos
          </button>
        ) : null}
        {id && slot !== "logo" ? (
          <button
            type="button"
            onClick={() => onFocal({ x: 50, y: 50 })}
            className="h-11 cursor-pointer rounded-full bg-black/5 px-4 text-[14px] font-medium"
          >
            Recentrer
          </button>
        ) : null}
        {id && onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="h-11 cursor-pointer rounded-full bg-black/5 px-4 text-[14px] font-medium text-[#7A1F17]"
          >
            {slot === "logo"
              ? "Retirer le logo"
              : typeof slot === "number"
                ? "Retirer cette réalisation"
                : "Retirer la photo"}
          </button>
        ) : null}
        <input
          ref={file}
          type="file"
          // Not HEIC: iOS then gives a JPEG (the server cannot decode HEIC).
          accept={PHOTO_ACCEPT}
          className="hidden"
          aria-label={slot === "logo" ? "Choisir un logo" : "Choisir une photo"}
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) void send(picked);
            event.target.value = "";
          }}
        />
      </div>
      {sending ? (
        <p role="status" className="-mt-2 text-[12.5px] text-black/60">
          Ta photo est envoyée, puis vérifiée et redimensionnée : quelques
          secondes.
        </p>
      ) : null}
      {failure ? (
        <p
          role="alert"
          className="-mt-2 rounded-xl bg-[#FDECEA] p-3 text-[13px] text-[#7A1F17]"
        >
          {failure}
        </p>
      ) : null}

      {picking ? (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {library.map((item, index) => (
            <div key={item} className="relative">
              <button
                type="button"
                onClick={() => onReplace(item)}
                aria-label={`Utiliser la photo ${index + 1}`}
                aria-pressed={item === id}
                className={`relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg ${item === id ? "ring-3 ring-[#2B3BFF] ring-offset-2" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  crossOrigin="anonymous"
                  src={photo(item, 480)}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </button>
              {onDelete ? (
                <button
                  type="button"
                  onClick={() =>
                    setDeleting({
                      id: item,
                      inUse: false,
                      busy: false,
                      error: null,
                    })
                  }
                  aria-label={`Supprimer la photo ${index + 1}`}
                  className="absolute top-1 right-1 flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/65 text-[15px] text-white hover:bg-black/80"
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {picking && deleting ? (
        <div
          role="alertdialog"
          aria-label="Supprimer une photo"
          className="flex flex-col gap-2 rounded-xl bg-[#FDECEA] p-3 text-[13px] text-[#7A1F17]"
        >
          <p>
            {deleting.inUse
              ? "Cette photo est utilisée par ton brouillon ou par ton site en ligne. La retirer partout l’enlève aussi de tes versions publiées, définitivement."
              : "Supprimer cette photo de tes photos ? Elle ne pourra plus être utilisée."}
          </p>
          {deleting.error ? <p role="alert">{deleting.error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={deleting.busy}
              onClick={() => void remove(deleting.id, deleting.inUse)}
              className="h-10 cursor-pointer rounded-full bg-[#7A1F17] px-4 font-semibold text-white disabled:cursor-wait disabled:opacity-60"
            >
              {deleting.busy
                ? "Suppression…"
                : deleting.inUse
                  ? "Retirer partout, définitivement"
                  : "Supprimer"}
            </button>
            <button
              type="button"
              disabled={deleting.busy}
              onClick={() => setDeleting(null)}
              className="h-10 cursor-pointer rounded-full bg-white/70 px-4 font-medium"
            >
              Annuler
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
