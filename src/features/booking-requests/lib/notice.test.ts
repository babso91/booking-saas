import { describe, expect, it } from "vitest";

import { renderRequestNotice, type RequestNotice } from "./notice";

const APP = "https://app.example.test";
const notice = (extra: Partial<RequestNotice> = {}): RequestNotice => ({
  kind: "received",
  business_name: "Atelier <Encre>",
  slug: "atelier-encre",
  timezone: "Europe/Paris",
  service_name: "Projet sur mesure",
  starts_at: "2027-01-05T23:30:00Z",
  expires_at: "2027-01-04T10:00:00Z",
  duration_minutes: 90,
  price_cents: 12050,
  currency: "EUR",
  travel_fee_cents: null,
  first_name: "Inès",
  last_name: "Martin",
  decline_reason: null,
  ...extra,
});

describe("the emails of a booking request", () => {
  it("received: not an appointment yet, at the establishment's time", () => {
    const mail = renderRequestNotice(notice(), APP);
    expect(mail.text).toContain("Ce n’est pas encore un rendez-vous");
    expect(mail.text).toContain("mercredi 6 janvier 2027");
    expect(mail.text).toContain("lundi 4 janvier 2027");
    expect(mail.text).toMatch(/120,50\s€/);
    expect(mail.html).not.toContain("<Encre>");
    expect(mail.text).not.toContain("déplacement");
    const visit = renderRequestNotice(notice({ travel_fee_cents: 500 }), APP);
    expect(visit.text).toMatch(/120,50\s€ \+ 5,00\s€ de déplacement/);
  });

  it("to answer: leads the professional to the requests", () => {
    const mail = renderRequestNotice(notice({ kind: "to_answer" }), APP);
    expect(mail.subject).toBe("Inès Martin attend ta réponse");
    expect(mail.text).toContain(`${APP}/app/requests`);
  });

  it("declined: her words, escaped, and another time to choose", () => {
    const mail = renderRequestNotice(
      notice({ kind: "declined", decline_reason: "Complet <b>ce mois</b>" }),
      APP,
    );
    expect(mail.text).toContain("Complet <b>ce mois</b>");
    expect(mail.html).not.toContain("<b>ce mois</b>");
    expect(mail.text).toContain(`${APP}/b/atelier-encre`);
  });

  it("unanswered: says plainly there is no appointment", () => {
    const mail = renderRequestNotice(notice({ kind: "expired" }), APP);
    expect(mail.text).toContain("vous n’avez pas de rendez-vous");
  });
});
