import "server-only";

import { AppException } from "@/lib/errors";
import { databaseException } from "@/lib/supabase/errors";
import type { AppSupabaseClient } from "@/lib/supabase/types";

import {
  DEFAULT_CLIENT_TERM,
  type AddressForm,
  type ClientTerm,
  type Wording,
} from "./model";

/** Ses deux choix de formulation, sous RLS ; les défauts quand rien n'est lu. */
export async function readWording(
  client: AppSupabaseClient,
  context: { userId: string; businessId: string },
): Promise<Wording> {
  const [settings, profile] = await Promise.all([
    client
      .from("business_settings")
      .select("client_term")
      .eq("business_id", context.businessId)
      .maybeSingle(),
    client
      .from("profiles")
      .select("address_form")
      .eq("id", context.userId)
      .maybeSingle(),
  ]);
  if (settings.error) throw databaseException(settings.error);
  if (profile.error) throw databaseException(profile.error);
  return {
    clientTerm:
      (settings.data?.client_term as ClientTerm | undefined) ??
      DEFAULT_CLIENT_TERM,
    addressForm: (profile.data?.address_form as AddressForm | null) ?? null,
  };
}

/** Le nom de ses clients, pour tout l'établissement. */
export async function setClientTerm(
  client: AppSupabaseClient,
  businessId: string,
  term: ClientTerm,
): Promise<ClientTerm> {
  const { data, error } = await client
    .from("business_settings")
    .update({ client_term: term })
    .eq("business_id", businessId)
    .select("client_term")
    .maybeSingle();
  if (error) throw databaseException(error);
  if (!data) throw new AppException("forbidden");
  return data.client_term as ClientTerm;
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
