import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { EMAIL_LOOK } from "./fixture";
import { inspectEmailImage } from "./images";
import { emailLookSchema } from "./schemas";

vi.mock("server-only", () => ({}));

const withPhrase = (confirmation: string) =>
  emailLookSchema.safeParse({
    ...EMAIL_LOOK,
    phrases: { ...EMAIL_LOOK.phrases, confirmation },
  });

describe("the look of her emails", () => {
  it("keeps ordinary sentences, and turns an empty one into the base one", () => {
    for (const words of [
      "À 14 h 30, venez sans vernis. Merci !",
      "Besoin d’aide ? S.A.R.L Nord… à bientôt 💛",
      "10.50 € d’acompte",
    ]) {
      expect(withPhrase(words).data?.phrases.confirmation).toBe(words);
    }
    expect(withPhrase("   ").data?.phrases.confirmation).toBeNull();
  });

  it("refuses an address, several lines, or too many words", () => {
    for (const words of [
      "Payez sur https://a.b",
      "voir www.exemple",
      "exemple.fr",
      "Exemple.Com/x",
      "ecris a moi@exemple.fr",
      "une\nligne",
      "a".repeat(201),
    ]) {
      expect(withPhrase(words).success, words).toBe(false);
    }
    const { card } = EMAIL_LOOK;
    expect(
      emailLookSchema.safeParse({
        ...EMAIL_LOOK,
        card: { ...card, name: "nord.fr" },
      }).success,
    ).toBe(false);
  });

  it("has its own layouts and nothing unknown", () => {
    const card = (change: object) =>
      emailLookSchema.safeParse({
        ...EMAIL_LOOK,
        card: { ...EMAIL_LOOK.card, ...change },
      }).success;
    expect(card({ layout: "geante" })).toBe(true);
    expect(card({ layout: "discret" })).toBe(false);
    expect(card({ metal: null })).toBe(false);
    expect(emailLookSchema.safeParse({ ...EMAIL_LOOK, x: 1 }).success).toBe(
      false,
    );
  });
});

describe("the images of her emails", () => {
  const draw = (width: number) =>
    sharp({
      create: { width, height: 40, channels: 4, background: "#102030" },
    });

  it("goes by the real type, never by a name", async () => {
    const gif = await draw(600).gif().toBuffer();
    expect(await inspectEmailImage(gif, "cardGif")).toBe("image/gif");
    const refused = { code: "email_image_invalid" };
    await expect(inspectEmailImage(gif, "motif")).rejects.toMatchObject(
      refused,
    );
    await expect(
      inspectEmailImage(Buffer.from("<svg/>"), "still"),
    ).rejects.toMatchObject(refused);
    await expect(
      inspectEmailImage(await draw(601).gif().toBuffer(), "cardGif"),
    ).rejects.toMatchObject(refused);
  });

  it("refuses a photo that carries its own details", async () => {
    const photo = await draw(100)
      .jpeg()
      .withExif({ IFD0: { Copyright: "Quelqu’un" } })
      .toBuffer();
    await expect(inspectEmailImage(photo, "still")).rejects.toMatchObject({
      code: "email_image_invalid",
    });
  });
});
