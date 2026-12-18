import { describe, expect, it } from "vitest";

import { emptyPractical } from "./practical";
import {
  availableContactKinds,
  chosenContacts,
  contactChannels,
  instagramHandle,
  linkHref,
  shownLinks,
} from "./reach";

describe("linkHref: only what reads as an address is linked (point 3)", () => {
  it.each([
    ["instagram", "@studio.mila", "https://www.instagram.com/studio.mila"],
    ["instagram", "studio.mila", "https://www.instagram.com/studio.mila"],
    ["tiktok", "@mila", "https://www.tiktok.com/@mila"],
    ["youtube", "mila", "https://www.youtube.com/@mila"],
    ["facebook", "studiomila", "https://www.facebook.com/studiomila"],
    [
      "instagram",
      "https://instagram.com/studio.mila",
      "https://instagram.com/studio.mila",
    ],
    ["website", "www.studio-mila.fr", "https://www.studio-mila.fr/"],
    ["website", "studio-mila.fr/tarifs", "https://studio-mila.fr/tarifs"],
    ["linkedin", "http://linkedin.com/in/mila", "http://linkedin.com/in/mila"],
  ] as const)("%s « %s »", (network, url, href) => {
    expect(linkHref({ network, url })).toBe(href);
  });

  it.each([
    ["website", ""],
    ["website", "   "],
    ["website", "monsite"],
    ["linkedin", "mila"],
    ["other", "javascript:alert(1)"],
    ["other", "data:text/html,bonjour"],
    ["website", "mailto:contact@mila.fr"],
    ["instagram", "mon compte insta"],
  ] as const)("%s « %s » is not linked", (network, url) => {
    expect(linkHref({ network, url })).toBeNull();
  });

  it("her links on her page: in her order, named, the unreadable ones left out", () => {
    expect(
      shownLinks([
        { network: "tiktok", url: "@mila" },
        { network: "website", url: "pas un lien" },
        { network: "other", url: "https://boutique.mila.fr", label: "" },
        { network: "other", url: "https://exemple.fr/x", label: "Ma boutique" },
      ]),
    ).toEqual([
      { href: "https://www.tiktok.com/@mila", label: "TikTok" },
      { href: "https://boutique.mila.fr/", label: "boutique.mila.fr" },
      { href: "https://exemple.fr/x", label: "Ma boutique" },
    ]);
    expect(shownLinks(undefined)).toEqual([]);
  });
});

describe("contactChannels: the ways she chose to be reached (point 4)", () => {
  it("call, WhatsApp, write: only those she filled in", () => {
    expect(
      contactChannels({
        ...emptyPractical,
        phone: "04 78 00 00 00",
        whatsapp: "+33 6 12 34 56 78",
        email: "contact@mila.fr",
      }).map(({ kind, label, href }) => [kind, label, href]),
    ).toEqual([
      ["phone", "Appeler", "tel:0478000000"],
      ["whatsapp", "WhatsApp", "https://wa.me/33612345678"],
      ["email", "Écrire", "mailto:contact@mila.fr"],
    ]);
    expect(
      contactChannels({ ...emptyPractical, email: "contact@mila.fr" }).map(
        (channel) => channel.kind,
      ),
    ).toEqual(["email"]);
    expect(contactChannels(undefined)).toEqual([]);
  });

  it("a WhatsApp number without its country code is not linked", () => {
    expect(
      contactChannels({ ...emptyPractical, whatsapp: "06 12 34 56 78" }),
    ).toEqual([]);
  });
});

describe("« Me contacter »: her channels, in her order (her client's request)", () => {
  const practical = {
    ...emptyPractical,
    phone: "04 78 00 00 00",
    whatsapp: "+33 6 12 34 56 78",
    email: "contact@mila.fr",
  };
  const links = [{ network: "instagram", url: "@studio.mila" }] as const;

  it("each channel's exact link, in the order she chose", () => {
    expect(
      chosenContacts({
        practical,
        links: [...links],
        contact: ["instagram", "email", "whatsapp", "phone"],
      }).map(({ kind, href, text }) => [kind, href, text]),
    ).toEqual([
      ["instagram", "https://ig.me/m/studio.mila", "@studio.mila"],
      ["email", "mailto:contact@mila.fr", "contact@mila.fr"],
      ["whatsapp", "https://wa.me/33612345678", "+33 6 12 34 56 78"],
      ["phone", "tel:0478000000", "04 78 00 00 00"],
    ]);
  });

  it.each([
    ["@studio.mila", "studio.mila"],
    ["studio_mila", "studio_mila"],
    ["https://www.instagram.com/studio.mila/", "studio.mila"],
    ["instagram.com/studio.mila", "studio.mila"],
  ])("her Instagram « %s » is messaged as %s", (url, handle) => {
    expect(instagramHandle([{ network: "instagram", url }])).toBe(handle);
  });

  it.each([
    "mon compte insta",
    "studio-mila",
    "a".repeat(31),
    "https://www.instagram.com/p/C123abc/",
    "https://www.instagram.com/",
    "https://evil.example/studio.mila",
    "",
  ])("no message link for « %s »", (url) => {
    expect(instagramHandle([{ network: "instagram", url }])).toBeNull();
    expect(
      chosenContacts({
        practical: emptyPractical,
        links: [{ network: "instagram", url }],
        contact: ["instagram"],
      }),
    ).toEqual([]);
  });

  it("her profile link stays as it was", () => {
    expect(shownLinks([...links])).toEqual([
      { href: "https://www.instagram.com/studio.mila", label: "Instagram" },
    ]);
  });

  it("no empty button: nothing chosen, or nothing chosen still filled in", () => {
    expect(chosenContacts({ practical, links: [...links] })).toEqual([]);
    expect(
      chosenContacts({
        practical: { ...emptyPractical, whatsapp: "06 12 34 56 78" },
        contact: ["whatsapp", "phone", "email", "instagram"],
      }),
    ).toEqual([]);
    expect(chosenContacts({ contact: ["phone"] })).toEqual([]);
  });

  it("what her studio can offer: the channels she filled in", () => {
    expect([...availableContactKinds(practical, [...links])].sort()).toEqual([
      "email",
      "instagram",
      "phone",
      "whatsapp",
    ]);
    expect([...availableContactKinds(undefined, undefined)]).toEqual([]);
  });
});
