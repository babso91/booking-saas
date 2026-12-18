"use server";

import { revalidatePath } from "next/cache";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { receiptChange, receiptSettings } from "./settings";

export async function saveReceiptSettings(
  membershipId: string,
  change: unknown,
) {
  const { business } = await requireReadyBusiness();
  if (business.role !== "owner" || business.membershipId !== membershipId)
    return { error: "Ton accès a changé. Recharge la page." };
  const parsed = receiptChange.safeParse(change);
  if (!parsed.success)
    return {
      error:
        "Vérifie les champs et la correspondance entre le SIREN et le numéro de TVA.",
    };
  const data = parsed.data;
  const client = await createServerSupabaseClient();
  const args = {
    p_business_id: business.id,
    ...(data.mode === "buyer" ? { p_client_id: data.clientId } : {}),
  };
  const { error } = await client.rpc("receipt_profile", {
    ...args,
    p_profile:
      data.mode === "disable"
        ? { verified: true, enabled: false }
        : {
            ...data.profile,
            ...(data.mode === "activate" ? { enabled: true } : {}),
          },
  });
  if (error)
    return {
      error:
        "Impossible d’enregistrer ces informations. Vérifie les champs et réessaie.",
    };
  revalidatePath("/app/clients/factures");
  const latest = await client.rpc("receipt_settings", args);
  const settings = receiptSettings.safeParse(latest.data);
  if (!settings.success || latest.error)
    return {
      error:
        "Enregistrement effectué. Recharge la page pour vérifier le réglage.",
    };
  return { settings: settings.data };
}
