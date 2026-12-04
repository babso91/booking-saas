import { z } from "zod";

// Formulations (03/12) : comment ses clients sont nommés (business_settings
// .client_term) et comment l'app s'adresse à la pro (profiles.address_form).
// Pur, partagé par le serveur, les écrans et les e-mails.

export const clientTerms = ["client", "cliente"] as const;
export const addressForms = ["feminine", "masculine", "neutral"] as const;

export type ClientTerm = (typeof clientTerms)[number];
export type AddressForm = (typeof addressForms)[number];

export const clientTermSchema = z.enum(clientTerms);
/** null : pas de choix, tournures sans accord. */
export const addressFormSchema = z.enum(addressForms).nullable();

/** Sans choix enregistré. */
export const DEFAULT_CLIENT_TERM: ClientTerm = "client";

/** « client », « clientes », « Client »… selon le choix de l'établissement. */
export function clientWord(
  term: ClientTerm,
  options: { plural?: boolean; capital?: boolean } = {},
) {
  const word = `${term}${options.plural ? "s" : ""}`;
  return options.capital ? word[0]!.toUpperCase() + word.slice(1) : word;
}

/** L'accord qui suit le genre de ses clients (« une cliente », « un client »). */
export function clientForm(term: ClientTerm): "feminine" | "masculine" {
  return term === "cliente" ? "feminine" : "masculine";
}

/**
 * La forme qui s'accorde : féminine, masculine, ou la tournure sans accord
 * (`n`) quand le choix est neutre ou absent.
 */
export function agree(
  form: AddressForm | null | undefined,
  forms: { f: string; m: string; n: string },
) {
  if (form === "feminine") return forms.f;
  if (form === "masculine") return forms.m;
  return forms.n;
}

export type Wording = {
  clientTerm: ClientTerm;
  addressForm: AddressForm | null;
};
