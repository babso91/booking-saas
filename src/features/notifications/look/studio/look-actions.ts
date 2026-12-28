"use client";

import { createContext, useContext } from "react";

import type { UiResult } from "@/features/auth/client/call-action";
import type { AppErrorCode } from "@/lib/errors";

import { getEmailLookAction, setEmailLookAction } from "../actions";
import type { EmailImageKind } from "../schemas";

/** The pictures just sent, shown from here: online, they take a moment. */
const sent = new Map<string, string>();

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
      if (!data)
        return { ok: false, error: { code: error?.code ?? "internal" } };
      sent.set(data.id, URL.createObjectURL(file));
      return { ok: true, data };
    } catch {
      return { ok: false, error: { code: "network" } };
    }
  },
  emailImageUrl: (id: string) => sent.get(id) ?? `/api/email-images/${id}`,
};
export type EmailLookActions = typeof live;

/** The emails' look, read and written: the server's, or a preview's own. */
export const EmailLookActionsContext = createContext<EmailLookActions>(live);
export const useEmailLookActions = () => useContext(EmailLookActionsContext);
