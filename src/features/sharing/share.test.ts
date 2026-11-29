import { describe, expect, it } from "vitest";

import {
  defaultMessage,
  readableAddress,
  shareChannels,
  siteAddress,
  withAddress,
} from "./share";

describe("sharing her site (Higani 179)", () => {
  const url = siteAddress("studio-mila", "https://higani.test");

  it("gives one address, for every way to share", () => {
    expect(url).toBe("https://higani.test/b/studio-mila");
    expect(readableAddress(url)).toBe("higani.test/b/studio-mila");
  });

  it("keeps accents, & and line breaks of her words whole in each app", () => {
    const message = "Beauté & soins ? Réservez :";
    const [whatsapp, sms, email, facebook] = shareChannels({
      url,
      message,
      subject: "Mila & Co",
    });
    const whole = `${message}\n${url}`;
    expect(new URL(whatsapp.href).searchParams.get("text")).toBe(whole);
    expect(decodeURIComponent(sms.href.split("body=")[1]!)).toBe(whole);
    const mail = new URL(email.href).searchParams;
    expect(mail.get("subject")).toBe("Mila & Co");
    expect(mail.get("body")).toBe(whole);
    expect(new URL(facebook.href).searchParams.get("u")).toBe(url);
  });

  it("sends the address alone when she wrote nothing", () => {
    expect(withAddress("  ", url)).toBe(url);
    expect(defaultMessage("Mila")).toBe("Réservez en ligne chez Mila :");
  });
});
