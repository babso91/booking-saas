"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import type { SiteConfig } from "@/features/experience/engine/config";
import {
  FULL_INSET,
  insetOf,
  markReturn,
  triggerOf,
} from "@/features/experience/engine/origin";
import { typePairs } from "@/features/experience/engine/tokens";
import { permanentAddress } from "@/features/public-address/address";

import { qrModules } from "./qr";

import { QrTree } from "./qr-tree";
import {
  defaultMessage,
  profileNetworks,
  readableAddress,
  shareChannels,
  siteAddress,
} from "./share";
import { useClientWords } from "@/features/experience/studio/wording";

const row =
  "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 border-b border-black/10 text-left text-[16px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

/**
 * « Partager » (Higani point 179): her site in her own colours on one side,
 * the ways to send it on the other, ready at once. Full screen, it grows
 * out of the button that opened it and closes back onto it. A native modal
 * dialog: focus kept inside, Escape, what is behind inert.
 */
export function ShareSite({
  slug,
  config,
  published,
  born = false,
  publicCode = null,
  fontClasses,
  onClose,
}: {
  slug: string;
  config: SiteConfig;
  /** Not yet: her address shows her booking page. */
  published: boolean;
  /** Just published for the first time: her tree is born here. */
  born?: boolean;
  /** Her permanent code (owner, admin): her QR leads there for life. */
  publicCode?: string | null;
  fontClasses: string;
  onClose: () => void;
}) {
  const { clients } = useClientWords();
  const name = config.brand.name.trim() || "mon établissement";
  const url = siteAddress(slug, window.location.origin);
  // Printed, her code must outlive a new address: only /Q/<code> does.
  const qrAddress = publicCode ? permanentAddress(publicCode) : url;
  const [message, setMessage] = useState(() => defaultMessage(name));
  const [said, setSaid] = useState("");
  const [profile, setProfile] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = triggerOf(null);
    const box = opener?.getBoundingClientRect();
    element.showModal();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (box && !calm)
      element.animate([{ clipPath: insetOf(box) }, { clipPath: FULL_INSET }], {
        duration: 420,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
    return () => {
      element.close();
      markReturn(opener);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Lien copié");
    } catch {
      // Refused: her address is selected, ready to copy by hand.
      if (address.current)
        window.getSelection()?.selectAllChildren(address.current);
      setSaid("Adresse sélectionnée : copie-la");
    }
  }

  async function shareNatively() {
    try {
      await navigator.share({ title: name, text: message.trim(), url });
    } catch (error) {
      // She changed her mind: nothing to say.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setSaid("Le partage n’a pas pu s’ouvrir : copie le lien.");
    }
  }

  function download() {
    const blob = publicCode ? qrPng(qrAddress) : null;
    if (!blob) {
      setSaid("Le QR code n’a pas pu être préparé.");
      return;
    }
    void blob.then((png) => {
      if (!png) return setSaid("Le QR code n’a pas pu être préparé.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(png);
      link.download = `qr-code-${slug}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setSaid("QR code téléchargé");
    });
  }

  const { palette, type } = config.tokens;
  const face = typePairs[type];

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        onCloseRef.current();
      }}
      className={`${fontClasses} m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-[#FAFAF8] text-[#141414] backdrop:bg-transparent`}
      style={{ fontFamily: "var(--font-lab-sans)" }}
    >
      <div className="grid min-h-full md:grid-cols-2">
        {/* Her site as an object to show: her tree, which is her QR code
            (point 30), beside the ways to share it. */}
        <section
          aria-label="Ton site"
          className="flex min-h-[34dvh] flex-col justify-end gap-3 px-6 pt-20 pb-8 md:min-h-dvh md:justify-center md:px-12"
          style={{ background: palette.bg, color: palette.ink }}
        >
          <div className="mx-auto w-full max-w-[min(100%,44dvh)] md:max-w-[min(100%,58dvh)]">
            <QrTree
              address={qrAddress}
              born={born}
              colors={{
                paper: palette.paper,
                ink: palette.inkOnPaper,
                accent: palette.accent,
              }}
            />
          </div>
          <p
            className="text-[clamp(40px,11vw,84px)] leading-[0.98] break-words hyphens-auto md:text-[clamp(48px,6vw,96px)]"
            style={{
              fontFamily: face.display,
              fontWeight: face.displayWeight,
              textTransform: face.displayCase,
              letterSpacing: face.displayTracking,
            }}
          >
            {name}
          </p>
          <p
            ref={address}
            className="text-[15px] break-all select-all"
            style={{ fontFamily: face.body }}
          >
            {readableAddress(url)}
          </p>
        </section>

        <div className="flex flex-col gap-7 px-6 pt-7 pb-[max(env(safe-area-inset-bottom),2rem)] md:justify-center md:px-12">
          <div className="flex flex-col gap-1.5 md:pr-16">
            <h2
              id={`${id}-title`}
              className="text-[28px] leading-tight font-semibold tracking-[-0.02em]"
            >
              Partager mon site
            </h2>
            <p className="text-[15px] text-black/65">
              {published
                ? `Tes ${clients} arrivent sur ton site et réservent sans compte.`
                : "Ton site n’est pas encore publié : ce lien montre ta page de réservation en attendant."}
            </p>
          </div>

          <div className="-mb-4 flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                autoFocus
                onClick={copy}
                className="h-12 flex-1 cursor-pointer rounded-full bg-[#141414] px-5 text-[16px] font-semibold whitespace-nowrap text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
              >
                Copier le lien
              </button>
              {typeof navigator.share === "function" ? (
                <button
                  type="button"
                  onClick={shareNatively}
                  className="h-12 flex-1 cursor-pointer rounded-full px-5 text-[16px] font-semibold whitespace-nowrap ring-1 ring-black/25 ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                >
                  Autres applications
                </button>
              ) : null}
            </div>
            <p role="status" className="min-h-5 text-[14px] text-black/65">
              {said}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor={`${id}-message`}
              className="text-[14px] text-black/65"
            >
              Ton message, avant le lien
            </label>
            <textarea
              id={`${id}-message`}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={300}
              rows={2}
              className="w-full resize-none rounded-xl border border-black/25 bg-white px-3.5 py-3 text-[16px] leading-snug"
            />
          </div>

          {publicCode ? (
            <button type="button" onClick={download} className={row}>
              Télécharger le QR code
              <span className="text-[14px] font-normal text-black/65">
                pour imprimer
              </span>
            </button>
          ) : null}

          <ul aria-label="Envoyer par" className="flex flex-col">
            {shareChannels({ url, message, subject: name }).map((channel) => (
              <li key={channel.id}>
                <a
                  href={channel.href}
                  className={row}
                  {...(channel.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  {channel.label}
                  {channel.external ? (
                    <span aria-hidden="true" className="text-black/45">
                      ↗
                    </span>
                  ) : null}
                  {channel.external ? (
                    <span className="sr-only"> (nouvel onglet)</span>
                  ) : null}
                </a>
              </li>
            ))}
            {profileNetworks.map((network) => (
              <li key={network.id}>
                <button
                  type="button"
                  aria-expanded={profile === network.id}
                  aria-controls={`${id}-${network.id}`}
                  onClick={() =>
                    setProfile(profile === network.id ? null : network.id)
                  }
                  className={row}
                >
                  {network.label}
                  <span className="text-[14px] font-normal text-black/65">
                    dans ton profil
                  </span>
                </button>
                <p
                  id={`${id}-${network.id}`}
                  hidden={profile !== network.id}
                  className="py-3 text-[15px] leading-relaxed text-black/75"
                >
                  Copie le lien, puis dans {network.label} : {network.where}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onCloseRef.current()}
        className="fixed top-[max(env(safe-area-inset-top),14px)] right-4 h-11 cursor-pointer rounded-full bg-white px-4 text-[14px] font-semibold text-[#141414] shadow-[0_2px_12px_rgba(0,0,0,.2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
      >
        Fermer
      </button>
    </dialog>
  );
}

/** Her code, flat, black on white, big enough for any print (PNG). */
function qrPng(address: string): Promise<Blob | null> | null {
  const modules = qrModules(address, "H");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!modules || !context) return null;
  const scale = 24;
  canvas.width = canvas.height = (modules.length + 8) * scale;
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000000";
  modules.forEach((line, y) =>
    line.forEach((on, x) => {
      if (on) context.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    }),
  );
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}
