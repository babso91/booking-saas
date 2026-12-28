import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Adresse email invalide."));

// Mirrors auth.minimum_password_length in supabase/config.toml. bcrypt only
// uses the first 72 bytes, hence the upper bound.
export const passwordSchema = z
  .string()
  .min(10, "Le mot de passe doit contenir au moins 10 caractères.")
  .max(72, "Le mot de passe doit contenir au plus 72 caractères.");

const optionalName = z
  .string()
  .trim()
  .max(80)
  .optional()
  .transform((value) => (value ? value : undefined));

/** The browser's Turnstile token, checked by Supabase Auth once turned on. */
const captchaToken = z.string().max(2048).optional();

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: optionalName,
  lastName: optionalName,
  /**
   * The token of her invitation link (private beta, docs/BETA_ACCESS.md).
   * Absent: refused with `beta_invitation_required`; checked by the server.
   */
  invitationToken: z.string().trim().max(200).optional(),
  captchaToken,
});

export const signInSchema = z.object({
  email: emailSchema,
  // No length rule on sign-in: never reveal the password policy of an account.
  password: z.string().min(1, "Le mot de passe est obligatoire.").max(72),
  /** Her invitation, when her account existed before it (private beta). */
  invitationToken: z.string().trim().max(200).optional(),
  captchaToken,
});

/** /invitation: her own password, after her recovery link. */
export const completeInvitationSchema = z.object({
  password: passwordSchema,
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
  captchaToken,
});

/** /nouveau-mot-de-passe: her new password, after her recovery link. */
export const passwordResetSchema = z.object({
  password: passwordSchema,
  /** From the link (after its #); absent when /auth/callback opened it. */
  tokenHash: z.string().min(1).max(200).optional(),
});

export type SignUpInput = z.output<typeof signUpSchema>;
export type SignInInput = z.output<typeof signInSchema>;
