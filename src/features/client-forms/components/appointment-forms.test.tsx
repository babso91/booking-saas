// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { sampleForms } from "@/features/dashboard/fixtures/sample-forms";
import { sampleWeek } from "@/features/dashboard/fixtures/sample-week";

import { FormsActionsContext, type FormsActions } from "../forms-actions";
import { AppointmentForms } from "./appointment-forms";

const visit = (name: string) =>
  sampleWeek.appointments.find(({ client }) => client.displayName === name)!;
const no = (code: string) =>
  vi.fn(async () => ({ ok: false as const, error: { code, message: "" } }));

function open(
  change: Record<string, unknown> = {},
  { name = "Nadia Haddad", ahead = true } = {},
) {
  const { actions } = sampleForms(true);
  const spied = Object.fromEntries(
    Object.entries({ ...actions, ...change }).map(([key, call]) => [
      key,
      vi.fn(call as (input: unknown) => unknown),
    ]),
  ) as unknown as Record<keyof FormsActions, ReturnType<typeof vi.fn>>;
  const shown = render(
    <FormsActionsContext value={spied as unknown as FormsActions}>
      <AppointmentForms
        appointment={visit(name)}
        timeZone="Europe/Paris"
        businessName="Atelier Maëlys"
        ahead={ahead}
      />
    </FormsActionsContext>,
  );
  return { spied, ...shown };
}
const button = (name: string | RegExp) =>
  screen.findByRole("button", { name }, { timeout: 3000 });
const pick = async () => {
  fireEvent.click(await button("Envoyer un questionnaire"));
  fireEvent.click(await button(/Vos cheveux/));
};

describe("asking something before a visit", () => {
  it("opens the client's space for the address shown, sends, then gives the message", async () => {
    const { spied } = open();
    await pick();
    expect(await screen.findByText("nadia.haddad@exemple.fr")).toBeTruthy();
    expect(spied.setClientHubAccessAction).not.toHaveBeenCalled();
    expect(spied.assignVisitFormAction).not.toHaveBeenCalled();

    fireEvent.click(await button("Ouvrir son espace et envoyer"));
    expect(
      await screen.findByText("En attente de sa réponse", undefined, {
        timeout: 3000,
      }),
    ).toBeTruthy();
    expect(spied.setClientHubAccessAction.mock.calls).toEqual([
      [
        {
          clientId: visit("Nadia Haddad").client.id,
          granted: true,
          expectedEmail: "nadia.haddad@exemple.fr",
        },
      ],
    ]);
    const sms = await screen.findByRole(
      "link",
      { name: "SMS" },
      { timeout: 3000 },
    );
    const message = decodeURIComponent(sms.getAttribute("href")!);
    expect(message).toContain("Bonjour Nadia,");
    expect(message).toContain("Atelier Maëlys");
    expect(message).toMatch(
      new RegExp(`/espace/[0-9a-f-]+/rendez-vous/${visit("Nadia Haddad").id}$`),
    );
  });

  it("never opens again a space she closed, nor one without an address", async () => {
    const closed = open({
      getClientHubAccessAction: async () => ({
        ok: true,
        data: {
          clientId: "c",
          granted: false,
          email: null,
          grantedAt: null,
          withdrawn: true,
        },
      }),
    });
    await pick();
    await screen.findByText(/Tu as fermé l’espace/);
    expect(
      screen.queryByRole("button", { name: /Ouvrir son espace/ }),
    ).toBeNull();
    expect(closed.spied.setClientHubAccessAction).not.toHaveBeenCalled();
    closed.unmount();

    const { getClientRecordAction } = sampleForms(true).actions;
    open({
      getClientRecordAction: async (input: unknown) => {
        const result = await getClientRecordAction(input);
        return result.ok
          ? { ...result, data: { ...result.data, email: null } }
          : result;
      },
    });
    await pick();
    await screen.findByText(/Il manque son adresse e-mail/);
    expect(screen.getByRole("link", { name: "Ouvrir sa fiche" })).toBeTruthy();
  });

  it("an answer lost on the way is asked again with the same request", async () => {
    const lost = vi.fn(async (input: unknown) => {
      void input;
      throw new TypeError("Failed to fetch");
    });
    const { spied } = open({ assignVisitFormAction: lost });
    await pick();
    fireEvent.click(await button("Ouvrir son espace et envoyer"));
    await waitFor(() =>
      expect(spied.assignVisitFormAction).toHaveBeenCalledTimes(1),
    );
    await pick();
    await waitFor(
      () => expect(spied.assignVisitFormAction).toHaveBeenCalledTimes(2),
      { timeout: 3000 },
    );
    const [first, second] = lost.mock.calls.map(
      ([input]) => (input as { requestId: string }).requestId,
    );
    expect(second).toBe(first);
  });

  it("the answers are read as given, then marked read", async () => {
    const { spied } = open({}, { name: "Jade Fournier" });
    expect(await screen.findByText("Réponse reçue, à lire")).toBeTruthy();
    fireEvent.click(await button("Lire les réponses"));
    expect(screen.getByText("Équilibrée")).toBeTruthy();
    expect(
      screen.getByText("Les épaules surtout, pas les pieds."),
    ).toBeTruthy();
    expect(screen.getByText(/Coché le 27 oct\. 2026 à 14:05/)).toBeTruthy();
    fireEvent.click(await button("C’est lu"));
    expect(
      await screen.findByText("Réponse lue", undefined, { timeout: 3000 }),
    ).toBeTruthy();
    expect(spied.reviewVisitFormAction.mock.calls[0]![0]).toMatchObject({
      expectedVersion: 2,
    });
  });

  it("says nothing to a teammate, and nothing can be sent once it has begun", async () => {
    const denied = open({ readVisitFormsAction: no("permission_denied") });
    await waitFor(() =>
      expect(denied.spied.readVisitFormsAction).toHaveBeenCalled(),
    );
    await Promise.resolve();
    expect(denied.container.textContent).toBe("");
    denied.unmount();

    const begun = open({}, { ahead: false });
    await new Promise((done) => setTimeout(done, 500));
    expect(begun.container.textContent).toBe("");
  });

  it("a read that fails is said quietly and can be asked again", async () => {
    const { spied } = open({ readVisitFormsAction: no("internal") });
    fireEvent.click(await button("Les relire"));
    await waitFor(() =>
      expect(spied.readVisitFormsAction).toHaveBeenCalledTimes(2),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
