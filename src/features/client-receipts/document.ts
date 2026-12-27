import { z } from "zod";

export const snapshot = z.object({
  kind: z.enum(["deposit", "visit"]),
  number: z.int().positive().nullable(),
  issued: z.iso.datetime({ offset: true }),
  timezone: z.string(),
  business: z.string(),
  buyer: z.string().nullable(),
  buyerAddress: z.string().nullable(),
  issuer: z
    .object({
      legal_name: z.string(),
      address: z.string(),
      siren: z.string(),
      legal_details: z.string(),
      vat_rate: z.int().min(0).max(2000),
      vat_number: z.string().nullable(),
    })
    .nullable(),
  service: z.string(),
  startsAt: z.iso.datetime({ offset: true }),
  total: z.int().nonnegative(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  advance: z.int().nonnegative(),
  paidAt: z.iso.datetime({ offset: true }).nullable(),
  advanceLabel: z.enum(["acompte", "arrhes", "total"]).nullable(),
  live: z.boolean().nullable(),
  package: z.boolean(),
});
export type Snapshot = z.infer<typeof snapshot>;
export function describeDocument(s: Snapshot) {
  const deposit = s.kind === "deposit";
  if (s.advance > 0 && (!s.paidAt || !s.advanceLabel || s.advance > s.total))
    throw Error("unverified_advance");
  if (deposit && (s.advance === 0 || s.number !== null))
    throw Error("invalid_deposit");
  const simulated = s.advance > 0 && s.live !== true;
  if (
    s.number !== null &&
    (simulated ||
      !s.issuer ||
      !s.buyer ||
      !s.buyerAddress ||
      s.package ||
      s.currency !== "EUR")
  )
    throw Error("invalid_invoice");
  const currency = (n: number) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: s.currency,
    }).format(n / 100);
  const date = (v: string) =>
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: s.timezone,
      dateStyle: "long",
    }).format(new Date(v));
  const advance = { acompte: "Acompte", arrhes: "Arrhes", total: "Paiement" }[
    s.advanceLabel ?? "acompte"
  ];
  const title = deposit
    ? simulated
      ? "Simulation de versement"
      : "Reçu de versement"
    : s.number
      ? "Facture"
      : "Attestation de prestation";
  const rows: [string, string][] = [];
  const notes: string[] = [];
  if (simulated)
    notes.push("TEST OU MODE INCONNU — Aucun encaissement réel attesté.");
  if (deposit) {
    rows.push(
      ["Prix prévu de la prestation", currency(s.total)],
      [advance + " du " + date(s.paidAt!), currency(s.advance)],
    );
    notes.push(
      "Ce document concerne uniquement le versement indiqué. Il ne vaut pas facture.",
    );
  } else if (s.package) {
    rows.push(["Règlement par carnet", "1 séance"]);
    notes.push("La valeur du carnet est traitée séparément.");
  } else if (s.number !== null && s.issuer) {
    const rate = s.issuer.vat_rate;
    const net = Math.round((s.total * 10000) / (10000 + rate));
    rows.push(
      ["Quantité 1   /   Prix unitaire HT", currency(net)],
      ["Total HT", currency(net)],
      [
        "TVA " + String(rate / 100).replace(".", ",") + " %",
        currency(s.total - net),
      ],
      ["Total TTC", currency(s.total)],
    );
    if (rate === 0) notes.push("TVA non applicable, art. 293 B du CGI.");
    if (s.advance > 0)
      rows.push([
        advance + " du " + date(s.paidAt!),
        "− " + currency(s.advance),
      ]);
    if (s.advance > 0)
      rows.push(["Montant après avance", currency(s.total - s.advance)]);
    notes.push(
      "Échéance le " +
        date(s.issued) +
        ". Les autres paiements ne sont pas déduits ici.",
    );
  } else {
    rows.push(["Prix de la prestation", currency(s.total)]);
    if (s.live && s.advance)
      rows.push([advance + " du " + date(s.paidAt!), currency(s.advance)]);
    notes.push(
      "Ce document confirme la prestation. Il ne vaut ni facture ni preuve de paiement du solde.",
    );
  }
  return {
    title,
    rows,
    notes,
    issueDate: date(s.issued),
    visitDate: date(s.startsAt),
    ref: s.number ? "F-" + String(s.number).padStart(6, "0") : null,
  };
}
