import { currentSessionState } from "@/features/auth/data/guards";
import { renderPdf } from "@/features/client-receipts/pdf";

// A fictitious specimen, outside both the invoice counter and the PDF queue.
export async function GET() {
  const session = await currentSessionState();
  if (session.status !== "ready" || session.business.role !== "owner")
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  const pdf = await renderPdf(
    "example",
    {
      kind: "visit",
      number: 42,
      issued: "2026-12-13T15:15:00Z",
      timezone: "Europe/Paris",
      business: "Atelier Nuance",
      buyer: "Raphaël Noël",
      buyerAddress: "12 rue des Ormes, 69006 Lyon",
      issuer: {
        legal_name: "Atelier Nuance EI",
        address: "15 rue des Dahlias, 69002 Lyon",
        siren: "000000000",
        legal_details: "Entreprise fictive. Spécimen sans valeur comptable.",
        vat_rate: 2000,
        vat_number: "FR00000000000",
      },
      service: "Balayage signature & soin profond",
      startsAt: "2026-12-13T13:00:00Z",
      total: 14500,
      currency: "EUR",
      advance: 3500,
      paidAt: "2026-12-07T14:00:00Z",
      advanceLabel: "acompte",
      live: true,
      package: false,
    },
    { specimen: true },
  );
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'inline; filename="exemple-facture.pdf"',
    },
  });
}
