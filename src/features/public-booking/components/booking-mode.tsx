"use client";

import { useEffect, useSyncExternalStore } from "react";

// Higani point 43: she always knows whether she simulates or is on her real
// page. Same place, same words, at every step; never told by colour alone.
// Their colours are theirs, not her theme's: no theme can hide them.

/** Put on the links she opens her own published page with. */
export const OWN_VISIT_HASH = "#visite-pro";
const KEY = "higani:own-visit";
const CHANGED = "higani:own-visit";

const read = () => {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}

/** This tab was opened from her studio on her real page. */
export const useOwnVisit = () =>
  useSyncExternalStore(subscribe, read, () => false);

/** On her real page, opened from her studio: said at once, at its top. */
export function OwnVisitNotice() {
  const own = useOwnVisit();
  useEffect(() => {
    if (window.location.hash !== OWN_VISIT_HASH) return;
    try {
      window.sessionStorage.setItem(KEY, "1");
    } catch {
      // No storage: the notice cannot follow her, the page works.
    }
    // Out of the address: a link she copies from here is her clients'.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  if (!own) return null;
  // Below her fixed head, never under it: her name, drawn in difference
  // over what is behind, would turn cyan on this red.
  return (
    <div
      role="note"
      className="mt-20 flex flex-wrap items-center gap-x-4 gap-y-2 bg-[#B3261E] px-5 py-3 text-[15px] font-semibold text-white"
    >
      <p className="min-w-0 flex-1 basis-64">
        Ton site publié : une réservation faite ici est réelle. Pour essayer,
        passe par « Simuler le parcours cliente ».
      </p>
      <button
        type="button"
        onClick={backToStudio}
        className="h-11 shrink-0 cursor-pointer rounded-full bg-white px-4 text-[14px] font-semibold text-[#141414]"
      >
        Revenir au Studio
      </button>
    </div>
  );
}

/**
 * Her page opened from the Studio in a new tab (no way back there): this
 * tab closes when the browser lets it, and she is back in her Studio as
 * she left it; otherwise her Studio opens here.
 */
function backToStudio() {
  window.close();
  window.setTimeout(() => window.location.assign("/app/site"), 300);
}

/** At the top of the booking, whatever the step and the scroll. */
export function BookingMode({ simulated }: { simulated: boolean }) {
  const own = useOwnVisit();
  if (!simulated && !own) return null;
  return (
    <p
      role="note"
      className={`sticky top-0 z-20 -mb-3 rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white ${simulated ? "bg-[#141414]" : "bg-[#B3261E]"}`}
    >
      {simulated
        ? "Simulation · Rien n’est réservé"
        : "Site publié · Réservation réelle"}
    </p>
  );
}
