"use client";

import { createContext, useContext } from "react";

import type { UiResult } from "@/features/auth/client/call-action";
import type { AppErrorCode } from "@/lib/errors";

import { getEmailLookAction, setEmailLookAction } from "../actions";
import type { EmailImageKind } from "../schemas";

const live = {
  getEmailLookAction,
  setEmailLookAction,
  /** One picture of her emails; it counts once a look names it. */
  sendEmailImage: async (
    kind: EmailImageKind,
    file: Blob,
  ): Promise<UiResult<{ id: string }>> => {
    try {
      const response = await fetch(`/api/email-look/images/${kind}`, {
        method: "POST",
        body: file,
      });
      const { data, error } = (await response.json()) as {
        data?: { id: string };
        error?: { code: AppErrorCode };
      };
      return data
        ? { ok: true, data }
        : { ok: false, error: { code: error?.code ?? "internal" } };
    } catch {
      return { ok: false, error: { code: "network" } };
    }
  },
  emailImageUrl: (id: string) => `/api/email-images/${id}`,
};
export type EmailLookActions = typeof live;

/** The emails' look, read and written: the server's, or a preview's own. */
export const EmailLookActionsContext = createContext<EmailLookActions>(live);
export const useEmailLookActions = () => useContext(EmailLookActionsContext);
