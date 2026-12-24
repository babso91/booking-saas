import { z } from "zod";

// Formulations (03/12) : comment les personnes qui réservent sont nommées
// (business_settings.client_term…) et comment l'app s'adresse au ou à la pro
// (profiles.address_form). Pur, partagé par le serveur, les écrans et les e-mails.

/** Le mot, son pluriel et son genre : « élève », « élèves », « un ». */
export type ClientTerm = { one: string; many: string; feminine: boolean };

/** Sans choix enregistré. */
export const CLIENT: ClientTerm = {
  one: "client",
  many: "clients",
  feminine: false,
};
export const CLIENTE: ClientTerm = {
  one: "cliente",
  many: "clientes",
  feminine: true,
};

export const TERM_MAX = 20;
const word = z
  .string()
  .transform((value) => {
    const text = value.normalize("NFC").replace(/\s+/g, " ").trim();
    // « Élève », la majuscule du clavier ; « VIP » reste tel quel.
    return /^\p{Lu}(?!\p{Lu})/u.test(text)
      ? text[0]!.toLowerCase() + text.slice(1)
      : text;
  })
  .pipe(
    z
      .string()
      .min(2)
      .max(TERM_MAX)
      .regex(/^\p{L}[\p{L} ’'-]*$/u),
  );
export const clientTermSchema = z.object({
  one: word,
  many: word,
  feminine: z.boolean(),
});

/** Le pluriel le plus probable, proposé et modifiable. */
export function pluralOf(one: string) {
  if (!one || /[sxz]$/i.test(one)) return one;
  if (/al$/.test(one)) return one.slice(0, -1) + "ux";
  return one + (/(eau|eu)$/.test(one) ? "x" : "s");
}

const capital = (text: string) => (text[0] ?? "").toUpperCase() + text.slice(1);

/** Les tournures dont l'app a besoin, accordées et élidées. */
export function clientWords({ one, many, feminine }: ClientTerm) {
  // shortcut: every « h » elides (« l’habitué »), « le héros » would need a list.
  const elides = /^[aàâeéèêëiîïoôöuùûüœæh]/i.test(one);
  const the = elides ? `l’${one}` : `${feminine ? "la" : "le"} ${one}`;
  return {
    client: one,
    clients: many,
    Client: capital(one),
    Clients: capital(many),
    aClient: `${feminine ? "une" : "un"} ${one}`,
    noClient: `${feminine ? "aucune" : "aucun"} ${one}`,
    NoClient: `${feminine ? "Aucune" : "Aucun"} ${one}`,
    theClient: the,
    TheClient: capital(the),
    yourClient: `${feminine && !elides ? "ta" : "ton"} ${one}`,
    YourClient: `${feminine && !elides ? "Ta" : "Ton"} ${one}`,
    feminine,
  };
}
export type ClientWords = ReturnType<typeof clientWords>;

/** « Avis des élèves » : le titre de ses avis, sauf si le sien est écrit. */
export const reviewsTitle = (clients: string) => `Avis des ${clients}`;

export const addressForms = ["feminine", "masculine", "neutral"] as const;
export type AddressForm = (typeof addressForms)[number];
/** null : pas de choix, tournures sans accord. */
export const addressFormSchema = z.enum(addressForms).nullable();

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
