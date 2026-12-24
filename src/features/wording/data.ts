import "server-only";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  CLIENT,
  type AddressForm,
  type ClientTerm,
  type Wording,
} from "./model";

const TERM = "client_term, client_term_plural, client_term_feminine";
const termOf = (row: {
  client_term: string;
  client_term_plural: string;
  client_term_feminine: boolean;
}): ClientTerm => ({
  one: row.client_term,
  many: row.client_term_plural,
  feminine: row.client_term_feminine,
});

/** Le mot choisi pour les personnes qui réservent ; « client » sans choix. */
export async function readClientTerm(
  client: AppSupabaseClient,
  businessId: string,
): Promise<ClientTerm> {
  const { data, error } = await client
    .from("business_settings")
    .select(TERM)
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) throw databaseException(error);
  return data ? termOf(data) : CLIENT;
}

/** Le pluriel, sur ses pages publiques, sans compte. */
export async function readPublicClientsWord(
  client: AppSupabaseClient,
  slug: string,
) {
  const { data, error } = await client.rpc("get_public_clients_word", {
    p_slug: slug,
  });
  if (error) throw databaseException(error);
  return data ?? CLIENT.many;
}

/** Ses deux choix de formulation, sous RLS ; les défauts quand rien n'est lu. */
export async function readWording(
  client: AppSupabaseClient,
  context: { userId: string; businessId: string },
): Promise<Wording> {
  const [clientTerm, profile] = await Promise.all([
    readClientTerm(client, context.businessId),
    client
      .from("profiles")
      .select("address_form")
      .eq("id", context.userId)
      .maybeSingle(),
  ]);
  if (profile.error) throw databaseException(profile.error);
  return {
    clientTerm,
    addressForm: (profile.data?.address_form as AddressForm | null) ?? null,
  };
}

/** Le mot, pour tout l'établissement. */
export async function setClientTerm(
  client: AppSupabaseClient,
  businessId: string,
  term: ClientTerm,
): Promise<ClientTerm> {
  const { data, error } = await client
    .from("business_settings")
    .update({
      client_term: term.one,
      client_term_plural: term.many,
      client_term_feminine: term.feminine,
    })
    .eq("business_id", businessId)
    .select(TERM)
    .maybeSingle();
  if (error) throw databaseException(error);
  if (!data) throw new AppException("forbidden");
  return termOf(data);
}

/** Comment l'app s'adresse à elle ou à lui ; son profil seulement. */
export async function setAddressForm(
  client: AppSupabaseClient,
  userId: string,
  form: AddressForm | null,
): Promise<AddressForm | null> {
  const { data, error } = await client
    .from("profiles")
    .upsert({ id: userId, address_form: form }, { onConflict: "id" })
    .select("address_form")
    .single();
  if (error) throw databaseException(error);
  return data.address_form as AddressForm | null;
}
