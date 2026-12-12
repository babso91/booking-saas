import { beforeAll, describe, expect, it } from "vitest";

import {
  readWording,
  setAddressForm,
  setClientTerm,
} from "@/features/wording/data";

import { getPublicBusiness } from "@/features/businesses/data/public-business";

import {
  anonClient,
  createBusiness,
  createProfessional,
  db,
  type Professional,
  type TestBusiness,
} from "./support/fixtures";

// Formulations (03/12) : « client » ou « cliente » pour l'établissement,
// et la façon dont l'app s'adresse à chaque pro, sur son seul profil.

let owner: Professional;
let practitioner: Professional;
let stranger: Professional;
let business: TestBusiness;

beforeAll(async () => {
  owner = await createProfessional("wording-owner");
  business = await createBusiness(owner.userId);
  practitioner = await createProfessional("wording-pract");
  stranger = await createProfessional("wording-stranger");
  await db.query(
    "insert into public.business_members (business_id, user_id, role) values ($1, $2, 'practitioner')",
    [business.id, practitioner.userId],
  );
});

describe("formulations", () => {
  it("part de « client » et de tournures sans accord pour un nouvel établissement", async () => {
    expect(
      await readWording(owner.client, {
        userId: owner.userId,
        businessId: business.id,
      }),
    ).toEqual({ clientTerm: "client", addressForm: null });
  });

  it("laisse la propriétaire choisir « cliente », lu aussi par la praticienne", async () => {
    expect(await setClientTerm(owner.client, business.id, "cliente")).toBe(
      "cliente",
    );
    expect(
      (
        await readWording(practitioner.client, {
          userId: practitioner.userId,
          businessId: business.id,
        })
      ).clientTerm,
    ).toBe("cliente");
  });

  it("montre « cliente » sur sa fiche publique, sans compte", async () => {
    expect(
      (await getPublicBusiness(anonClient(), business.slug))?.clientTerm,
    ).toBe("cliente");
  });

  it("refuse ce choix à la praticienne et à une inconnue", async () => {
    await expect(
      setClientTerm(practitioner.client, business.id, "client"),
    ).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      setClientTerm(stranger.client, business.id, "client"),
    ).rejects.toMatchObject({
      code: "forbidden",
    });
    const { rows } = await db.query(
      "select client_term from public.business_settings where business_id = $1",
      [business.id],
    );
    expect(rows[0].client_term).toBe("cliente");
  });

  it("garde la forme d'adresse sur le profil de chacun, et seulement le sien", async () => {
    expect(
      await setAddressForm(
        practitioner.client,
        practitioner.userId,
        "masculine",
      ),
    ).toBe("masculine");
    expect(
      await setAddressForm(practitioner.client, practitioner.userId, null),
    ).toBeNull();
    await expect(
      setAddressForm(stranger.client, owner.userId, "feminine"),
    ).rejects.toBeDefined();
    const { rows } = await db.query(
      "select address_form from public.profiles where id = $1",
      [owner.userId],
    );
    expect(rows[0]?.address_form ?? null).toBeNull();
  });

  it("refuse une valeur hors liste en base", async () => {
    await expect(
      db.query(
        "update public.business_settings set client_term = 'clientèle' where business_id = $1",
        [business.id],
      ),
    ).rejects.toThrow();
  });
});
