import type { ReactNode } from "react";

import { DoorStage } from "@/features/auth/door/door";

/**
 * Frame of /login, /signup and /invitation: the form, and Higani's sign on
 * the door. Route guards live in the route layouts, not here.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return <DoorStage>{children}</DoorStage>;
}
