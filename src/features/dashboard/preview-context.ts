"use client";

import { createContext, useContext } from "react";

// The connected, self-contained preview can describe an account action while
// keeping the fictional appointment and the visitor's session intact.
const Context = createContext<((message: string) => void) | null>(null);
export const DashboardPreviewActions = Context.Provider;
export const useDashboardPreviewAction = () => useContext(Context);
