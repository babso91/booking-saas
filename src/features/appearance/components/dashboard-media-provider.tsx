"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  dashboardImageAccept,
  dashboardImageMaxBytes,
  dashboardMediaUrl,
  emptyDashboardMedia,
  type DashboardMedia,
  type DashboardMediaKind,
} from "../dashboard-media";

type MediaContext = {
  images: DashboardMedia;
  canEditLogo: boolean;
  preview: boolean;
  replace: (
    kind: DashboardMediaKind,
    file: File | null,
    present?: (apply: () => void) => void,
  ) => Promise<void>;
};
const Context = createContext<MediaContext | null>(null);
export const useDashboardMedia = () => useContext(Context);

export function DashboardMediaProvider({
  membershipId,
  canEditLogo = true,
  initial = emptyDashboardMedia,
  children,
}: {
  membershipId?: string;
  canEditLogo?: boolean;
  initial?: DashboardMedia;
  children: ReactNode;
}) {
  const [images, setImages] = useState(initial);
  const previewUrls = useRef(new Map<DashboardMediaKind, string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  async function replace(
    kind: DashboardMediaKind,
    file: File | null,
    present?: (apply: () => void) => void,
  ) {
    if (file && file.size > dashboardImageMaxBytes) {
      throw new Error("Choisis un fichier de 4 Mo maximum.");
    }
    let src: string | null;
    if (!membershipId) {
      src = file ? URL.createObjectURL(file) : null;
      if (file && src) {
        const image = new Image();
        image.src = src;
        try {
          if (!dashboardImageAccept.split(",").includes(file.type))
            throw new Error();
          await image.decode();
        } catch {
          URL.revokeObjectURL(src);
          throw new Error("Choisis une image JPEG, PNG, WebP ou AVIF lisible.");
        }
      }
    } else {
      const response = await fetch(dashboardMediaUrl(kind, membershipId), {
        method: file ? "POST" : "DELETE",
        headers: { "X-Higani-Membership": membershipId },
        body: file,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        throw new Error(
          result?.error ?? "L’image n’a pas pu être enregistrée. Réessaie.",
        );
      }
      src = result.src;
      if (src && present) {
        const image = new Image();
        image.src = src;
        // Have the real photo ready before the new scene is captured.
        await image.decode().catch(() => undefined);
      }
    }
    const apply = () => {
      if (!membershipId) {
        const previous = previewUrls.current.get(kind);
        if (previous) URL.revokeObjectURL(previous);
        if (src) previewUrls.current.set(kind, src);
        else previewUrls.current.delete(kind);
      }
      setImages((current) => ({ ...current, [kind]: src }));
    };
    if (present) present(apply);
    else apply();
  }

  return (
    <Context.Provider
      value={{ images, canEditLogo, preview: !membershipId, replace }}
    >
      {children}
    </Context.Provider>
  );
}

export function DashboardLogo({
  fallback = null,
  className = "h-9 w-auto max-w-16 shrink-0 object-contain",
}: {
  fallback?: ReactNode;
  className?: string;
}) {
  const src = useDashboardMedia()?.images.logo;
  // Signed-in file responses need the browser's own session cookies.
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" data-dashboard-logo="" className={className} />
  ) : (
    fallback
  );
}
