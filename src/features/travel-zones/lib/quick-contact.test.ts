import { describe, expect, it } from "vitest";

import {
  buildEnRouteMessage,
  buildMapsDirectionsUrl,
  buildReminderMessage,
  buildSmsUri,
  buildWhatsAppUrl,
  normalizePhoneE164,
  normalizePhoneForWhatsApp,
} from "./quick-contact";

describe("phone normalization", () => {
  it("normalizes French local, 0033, and +33 numbers cleanly", () => {
    expect(normalizePhoneE164("06 12 34 56 78")).toBe("+33612345678");
    expect(normalizePhoneE164("0033 6 12 34 56 78")).toBe("+33612345678");
    expect(normalizePhoneE164("+33 7.89.01.23.45")).toBe("+33789012345");
    expect(normalizePhoneForWhatsApp("06 12 34 56 78")).toBe("33612345678");
    expect(normalizePhoneE164("123")).toBeNull();
    expect(normalizePhoneE164(null)).toBeNull();
  });
});

describe("1-tap message & link builders", () => {
  it("builds WhatsApp and SMS En route links with clamped ETA", () => {
    const msg = buildEnRouteMessage({
      clientFirstName: "Julien",
      businessName: "CleanAuto IDF",
      serviceName: "Detailing SUV",
      etaMinutes: 20,
    });
    expect(msg).toContain("Bonjour Julien");
    expect(msg).toContain("CleanAuto IDF");
    expect(msg).toContain("environ 20 min");

    const wa = buildWhatsAppUrl("06 11 22 33 44", msg);
    expect(wa).toMatch(/^https:\/\/wa\.me\/33611223344\?text=/);

    const sms = buildSmsUri("06 11 22 33 44", msg);
    expect(sms).toMatch(/^sms:\+33611223344\?body=/);
  });

  it("builds reminder message with arrival window and Maps directions link", () => {
    const msg = buildReminderMessage({
      clientFirstName: "Élodie",
      businessName: "Toutou Mobile",
      serviceName: "Toilettage Golden",
      dateLabel: "mardi 15 décembre",
      timeLabel: "14h00 – 14h30",
    });
    expect(msg).toContain("mardi 15 décembre à 14h00 – 14h30");

    expect(buildMapsDirectionsUrl("12 Rue de la Paix, 35000 Rennes")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=12%20Rue%20de%20la%20Paix%2C%2035000%20Rennes",
    );
    expect(buildMapsDirectionsUrl("   ")).toBeNull();
  });
});
