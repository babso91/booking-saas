import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireReadyBusiness } from "@/features/auth/data/guards";
import { areaIdentityOf } from "@/features/dashboard/area-identity";
import { AppShell } from "@/features/agenda/components/app-shell";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { receiptSettings } from "@/features/client-receipts/settings";
import { ReceiptSettingsForm } from "@/features/client-receipts/settings-form";

export const metadata = { title: "Factures clients" };

export default async function InvoicesPage({
  searchParams,
}: PageProps<"/app/clients/factures">) {
  const { user, business } = await requireReadyBusiness();
  if (business.role !== "owner") notFound();
  const query = z
    .object({
      client: z.uuid().optional(),
      page: z.coerce.number().int().min(1).max(100000).default(1),
    })
    .safeParse(await searchParams);
  if (!query.success) notFound();
  const { client: clientId, page } = query.data;
  const db = await createServerSupabaseClient();
  const { data, error } = await db.rpc("receipt_settings", {
    p_business_id: business.id,
    p_client_id: clientId,
  });
  if (error?.code === "42501") notFound();
  const settings = receiptSettings.safeParse(data);
  const history =
    clientId && settings.success
      ? await db.rpc("receipt_history", {
          p_business_id: business.id,
          p_client_id: clientId,
          p_offset: (page - 1) * 10,
        })
      : null;
  const date = new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeZone: business.timezone,
  });
  const historyHref = (index: number) => ({
    pathname: "/app/clients/factures",
    query: { client: clientId, page: index },
    hash: "documents",
  });
  return (
    <AppShell
      identity={areaIdentityOf({ user, business })}
      business={{ name: business.name, slug: business.slug }}
      current="clients"
      detailKey={"factures-" + (clientId ?? "entreprise")}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-5 pb-36 text-ink sm:px-7">
          <Link
            href={clientId ? `/app/clients/${clientId}` : "/app/clients"}
            className="inline-flex min-h-11 items-center self-start text-sm font-medium underline underline-offset-4"
          >
            {clientId ? "Retour à la fiche" : "Retour au répertoire"}
          </Link>
          <h1 className="font-display text-[36px] leading-tight">
            {clientId ? "Coordonnées de facturation" : "Factures clients"}
          </h1>
          {error || !settings.success ? (
            <p role="alert">
              Impossible de lire la configuration. Recharge la page avant de
              faire un changement.
            </p>
          ) : (
            <>
              {history && (
                <section
                  aria-labelledby="documents"
                  className="rounded-3xl border border-line bg-paper-raised p-5"
                >
                  <h2 id="documents" className="mb-2 text-lg font-semibold">
                    Documents PDF
                  </h2>
                  {history.error ? (
                    <p role="alert">
                      Impossible de lire les documents. Réessaie dans un
                      instant.
                    </p>
                  ) : history.data.length === 0 ? (
                    <p className="text-sm text-ink-soft">
                      Aucun document sur cette page.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {history.data.slice(0, 10).map((doc) => {
                        const title = doc.serial
                          ? "Facture F-" + String(doc.serial).padStart(6, "0")
                          : doc.kind === "deposit"
                            ? "Versement"
                            : "Attestation";
                        return (
                          <li
                            key={doc.document_id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2"
                          >
                            <div>
                              <p className="font-medium">{title}</p>
                              <p className="text-sm text-ink-soft">
                                {date.format(new Date(doc.issued_at))}
                              </p>
                            </div>
                            {doc.state === "ready" ? (
                              <a
                                className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
                                href={`/api/client-receipts?appointment=${doc.appointment_id}&kind=${doc.kind}&id=${doc.document_id}`}
                                aria-label={
                                  "Télécharger le PDF · " +
                                  title +
                                  " du " +
                                  date.format(new Date(doc.issued_at))
                                }
                              >
                                Télécharger le PDF
                              </a>
                            ) : (
                              <span className="text-sm">
                                {doc.state === "review"
                                  ? "Génération à vérifier"
                                  : "En préparation"}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="flex justify-between gap-4 text-sm underline underline-offset-4">
                    {page > 1 && (
                      <Link
                        className="inline-flex min-h-11 items-center"
                        href={historyHref(page - 1)}
                      >
                        Plus récents
                      </Link>
                    )}
                    {history.data && history.data.length > 10 && (
                      <Link
                        className="inline-flex min-h-11 items-center"
                        href={historyHref(page + 1)}
                      >
                        Plus anciens
                      </Link>
                    )}
                  </div>
                </section>
              )}
              <ReceiptSettingsForm
                key={clientId ?? "entreprise"}
                initial={settings.data}
                clientId={clientId}
                membershipId={business.membershipId}
              />
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
