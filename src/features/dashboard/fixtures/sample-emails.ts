import type { EmailLookDto } from "@/features/notifications/look/data";
import { setEmailLookSchema } from "@/features/notifications/look/schemas";
import type { EmailLookActions } from "@/features/notifications/look/studio/look-actions";

const ok = <T>(data: T) => ({ ok: true as const, data });

/** Emails kept in memory: changed for real, then forgotten. */
export function sampleEmails(): EmailLookActions {
  let saved: EmailLookDto = { look: null, version: 0 };
  const images = new Map<string, string>();
  return {
    getEmailLookAction: async () => ok(saved),
    setEmailLookAction: async (input) => {
      const { look } = setEmailLookSchema.parse(input);
      saved = { look, version: saved.version + 1 };
      return ok(saved);
    },
    sendEmailImage: async (_, file) => {
      const id = crypto.randomUUID();
      images.set(id, URL.createObjectURL(file));
      return ok({ id });
    },
    emailImageUrl: (id) => images.get(id)!,
  };
}
