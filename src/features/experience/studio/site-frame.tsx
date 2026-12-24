"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { sectionTitle } from "@/features/sites/presentation";
import { ReviewsSection } from "@/features/reviews/reviews-section";
import { reviewsTitle } from "@/features/wording/model";

import { MiniSite } from "../mini-site";
import {
  FRAME_ESCAPE,
  FRAME_READY,
  FRAME_SHOW,
  fromOwnWindow,
  type FrameShow,
} from "./client-view-protocol";
import { studioPhoto } from "./photos";
import { useClientWords } from "./wording";

/**
 * The page inside « Comme mes clientes » (Higani points 122, 123): what
 * her studio sends, drawn as her clients see it (no edit marks), its
 * booking a preview that never books. Only her own studio, from this
 * same site, can send it: anything else is ignored.
 */
export function SiteFrame({
  slug,
  fontClasses,
}: {
  slug: string;
  fontClasses: string;
}) {
  const { client, clients } = useClientWords();
  const [shown, setShown] = useState<FrameShow | null>(null);
  const [alone, setAlone] = useState(false);

  useEffect(() => {
    if (window.parent === window) {
      // Opened by itself: nothing to show without her studio.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
      setAlone(true);
      return;
    }
    const onMessage = (event: MessageEvent) => {
      if (fromOwnWindow(event, window.parent, FRAME_SHOW))
        setShown(event.data as FrameShow);
    };
    // Escape with nothing of its own open (her booking, her menu close
    // themselves first): her studio closes this view.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"]'))
        return;
      window.parent.postMessage({ type: FRAME_ESCAPE }, window.location.origin);
    };
    window.addEventListener("message", onMessage);
    document.addEventListener("keydown", onKey);
    window.parent.postMessage({ type: FRAME_READY }, window.location.origin);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const unsaved = shown?.unsaved === true;
  useEffect(() => {
    if (unsaved) document.getElementById("prestations")?.scrollIntoView();
  }, [unsaved]);

  if (alone)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#141414] p-8 text-center text-white">
        <p className="max-w-sm text-[15px] leading-relaxed text-white/80">
          Cet aperçu s’ouvre depuis ton Studio, avec « Simuler le parcours{" "}
          {client} ».
        </p>
        <Link href="/app/site" className="font-semibold underline">
          Ouvrir mon Studio
        </Link>
      </main>
    );
  if (!shown)
    return (
      <p
        role="status"
        className="flex min-h-dvh items-center justify-center bg-[#141414] text-[14px] text-white/70"
      >
        Chargement de ta page…
      </p>
    );
  return (
    <MiniSite
      config={shown.config}
      catalog={shown.catalog}
      photoBase="/api/sites/photos"
      photoSource={studioPhoto}
      // A preview: her booking is tried, never taken.
      booking={null}
      openService={shown.openService}
      openBooking={shown.openBooking}
      // Opened on its booking: closing it closes the simulation.
      onBookingClose={
        shown.openBooking || shown.openService
          ? () =>
              window.parent.postMessage(
                { type: FRAME_ESCAPE },
                window.location.origin,
              )
          : undefined
      }
      previewSlug={unsaved ? undefined : slug}
      fontClasses={fontClasses}
      hours={shown.hours}
      reviews={
        // Not read for an unsaved service: left out, never said as a failure.
        unsaved || shown.reviews?.count === 0 ? undefined : (
          <ReviewsSection
            slug={slug}
            initial={shown.reviews}
            readOnly
            folded={Boolean(shown.config.foldReviews)}
            title={sectionTitle(
              shown.config.presentation,
              "reviews",
              reviewsTitle(clients),
            )}
          />
        )
      }
    />
  );
}
