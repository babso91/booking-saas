import { useEffect, useRef, useState } from "react";

import type { ClientHubAppointmentDetailDto } from "../types";
import type { HubError, HubResult } from "./api";
import { useClientHub } from "./session";

/**
 * One change of an appointment (cancelled or moved) at a time, sent for the
 * customer the page confirmed. A lost answer is asked again with the same
 * request id: the server replays it, nothing happens twice.
 */
export function useAppointmentChange() {
  const hub = useClientHub();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<HubError | null>(null);
  const busy = useRef(false);
  const request = useRef<{ what: string; id: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  /** "done", why it was refused, or null: nothing to say here. */
  async function send(
    /** Names the change: another one gets another request id. */
    what: string,
    post: (
      requestId: string,
      signal: AbortSignal,
    ) => Promise<HubResult<ClientHubAppointmentDetailDto>>,
  ): Promise<"done" | HubError | null> {
    if (busy.current || hub.session.status !== "signed-in") return null;
    busy.current = true;
    setPending(true);
    setError(null);
    const owner = hub.session.generation;
    const attempt = new AbortController();
    controller.current = attempt;
    if (request.current?.what !== what)
      request.current = { what, id: crypto.randomUUID() };
    try {
      const answer = await post(request.current.id, attempt.signal);
      if (attempt.signal.aborted || !hub.isCurrent(owner)) return null;
      if (
        (answer.ok && !hub.accepts(owner, answer.account)) ||
        (answer.account && !hub.accepts(owner, answer.account)) ||
        (!answer.ok && answer.error.code === "client_hub_unauthenticated")
      ) {
        hub.distrust(owner);
        return null;
      }
      if (answer.ok) return "done";
      if (answer.error.code === "client_hub_not_found") hub.recheck();
      setError(answer.error);
      return answer.error;
    } finally {
      if (!attempt.signal.aborted && hub.isCurrent(owner)) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  return { pending, error, clearError: () => setError(null), send };
}
