import { useEffect, useState } from "react";
import type { StudioView } from "../agenda/studio-agenda";
import { useAgendaPosition } from "../room-navigation";

/** The connected demo keeps the same calendar bookmark as the real shell.
 * Standalone fixture URLs start from the date and view in their query. */
export function useSamplePosition(
  date: string,
  initialView: StudioView,
  rememberPosition = true,
) {
  const session = useAgendaPosition();
  const previous = session?.position;
  const [view, setView] = useState<StudioView>(
    previous?.view === "week" || previous?.view === "day"
      ? previous.view
      : initialView,
  );
  const [anchor, setAnchor] = useState(previous?.anchor ?? date);
  const [includeCancelled, setIncludeCancelled] = useState(
    previous?.cancelled ?? false,
  );
  const remember = rememberPosition ? session?.remember : undefined;
  useEffect(() => {
    remember?.({ anchor, view, cancelled: includeCancelled });
  }, [remember, anchor, view, includeCancelled]);
  return {
    view,
    setView,
    anchor,
    setAnchor,
    includeCancelled,
    setIncludeCancelled,
  };
}
