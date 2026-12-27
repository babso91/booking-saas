import type { ReactNode } from "react";

import { DoorStage } from "@/features/auth/door/door";

/**
 * Frame of /login, /signup and /invitation: the form, before the
 * landing page's sky. Route guards live in the route layouts, not here.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return <DoorStage>{children}</DoorStage>;
}
