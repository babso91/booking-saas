// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { ContactKind } from "@/features/sites/links";

import { ContactFields } from "./contact-fields";

// « Me contacter »: the channels she chooses in her studio's « Infos ».

let saved: ContactKind[] = [];
function Harness({
  initial = [],
  available = ["instagram", "whatsapp", "phone", "email"],
}: {
  initial?: ContactKind[];
  available?: ContactKind[];
}) {
  const [contact, setContact] = useState(initial);
  return (
    <ContactFields
      value={contact}
      available={new Set(available)}
      onChange={(next) => {
        saved = next;
        setContact(next);
      }}
    />
  );
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("ContactFields", () => {
  it("she picks her channels, the first is the button, and orders them", () => {
    render(<Harness />);
    click("Ajouter WhatsApp");
    click("Ajouter Messages Instagram");
    expect(saved).toEqual(["whatsapp", "instagram"]);
    expect(screen.getAllByText("Principal")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Monter WhatsApp" }),
    ).toHaveProperty("disabled", true);
    click("Monter Messages Instagram");
    expect(saved).toEqual(["instagram", "whatsapp"]);
    click("Retirer Messages Instagram");
    expect(saved).toEqual(["whatsapp"]);
  });

  it("a channel she has not filled in cannot be added, and says why", () => {
    render(<Harness available={["phone"]} />);
    expect(
      screen.getByRole("button", { name: "Ajouter WhatsApp" }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByText(/Ajoute ton numéro WhatsApp avec l’indicatif/),
    ).toBeTruthy();
  });

  it("a chosen channel she emptied since is flagged, not dropped", () => {
    render(<Harness initial={["email"]} available={[]} />);
    expect(
      screen.getByText(/Ajoute ton e-mail, plus haut\. Sans lui/),
    ).toBeTruthy();
  });
});
