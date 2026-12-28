import { expect, it } from "vitest";

import {
  BASE_PHRASES,
  DEFAULT_LOOK,
  contrast,
  readable,
  renderCustomerEmail,
  type CustomerEmail,
  type CustomerLook,
} from "./customer";

const mail: CustomerEmail = {
  subject: "s",
  preheader: "p",
  business: "Garage du Canal",
  title: "C’est confirmé.",
  intro: ["Bonjour,"],
  moment: { at: "2027-09-01T10:00", service: "Révision" },
  details: [{ label: "Prestation", lines: ["Révision"] }],
  phrase: "confirmation",
  notes: [],
  footer: {},
};
const look: CustomerLook = {
  ...DEFAULT_LOOK,
  showCard: true,
  signature: "Sacha",
  images: { cardGif: "https://h.test/on.gif", still: "https://h.test/off.jpg" },
};

it("stands without any picture, and says the week across two months", () => {
  const html = renderCustomerEmail(mail);
  expect(html).not.toContain("<img");
  expect(html).toContain(BASE_PHRASES.confirmation);
  const days = [...html.matchAll(/line-height:20px;">(\d+)<\/td>/g)];
  expect(days.map((d) => d[1])).toEqual(["30", "31", "1", "2", "3", "4", "5"]);
});

it("the card is a choice, and goes still on a cancellation", () => {
  expect(renderCustomerEmail(mail, look)).toContain("on.gif");
  expect(renderCustomerEmail(mail, { ...look, showCard: false })).not.toContain(
    "<img",
  );
  const off = renderCustomerEmail({ ...mail, cancelled: true }, look);
  expect(off).toContain("off.jpg");
  expect(off).not.toContain("on.gif");
});

it("the professional's phrase is escaped", () => {
  const html = renderCustomerEmail(mail, {
    ...look,
    phrases: { confirmation: "<b>À bientôt</b>" },
  });
  expect(html).toContain("&lt;b&gt;À bientôt");
  expect(html).not.toContain(BASE_PHRASES.confirmation);
});

it("any colour ends up legible", () => {
  for (const on of ["#ffffff", "#ff5fa8", "#808080", "#000000"])
    for (const color of ["#ffffff", "#f5b81f", "#777777", "#1b1917"])
      expect(contrast(readable(color, on), on)).toBeGreaterThanOrEqual(4.5);
});
