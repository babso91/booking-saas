// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import {
  ClientActionsContext,
  type ClientActions,
} from "@/features/crm/client/client-actions";

import { PhoneSuggestion } from "./phone-suggestion";

vi.mock("@/features/crm/client/client-actions", async () => {
  const { createContext, useContext } = await import("react");
  const Context = createContext<unknown>(null);
  return {
    ClientActionsContext: Context,
    useClientActions: () => useContext(Context),
  };
});

const clientId = "20000000-0000-4000-8000-000000000001";
const given = {
  phone: "06 39 98 07 21",
  givenAt: "2026-12-12T20:12:00.000Z",
  source: "appointment" as const,
  sourceId: "30000000-0000-4000-8000-000000000001",
  startsAt: "2026-12-20T09:00:00.000Z",
};
const record = { id: clientId, phone: null, version: 4 };
const actions = {
  getClientPhoneSuggestionAction: vi.fn(),
  getClientRecordAction: vi.fn(),
  acceptClientPhoneSuggestionAction: vi.fn(),
  dismissClientPhoneSuggestionAction: vi.fn(),
};
const accepted = vi.fn();
const show = (props?: Partial<ComponentProps<typeof PhoneSuggestion>>) =>
  render(
    <ClientActionsContext value={actions as unknown as ClientActions}>
      <PhoneSuggestion
        clientId={clientId}
        phone={null}
        timezone="Europe/Paris"
        onAccepted={accepted}
        {...props}
      />
    </ClientActionsContext>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  actions.getClientPhoneSuggestionAction.mockResolvedValue({
    ok: true,
    data: given,
  });
  actions.getClientRecordAction.mockResolvedValue({ ok: true, data: record });
});

it("adds the number under the record's current version", async () => {
  const saved = { ...record, phone: given.phone, version: 5 };
  actions.acceptClientPhoneSuggestionAction.mockResolvedValue({
    ok: true,
    data: saved,
  });
  show();
  fireEvent.click(
    await screen.findByRole("button", { name: "Ajouter à la fiche" }),
  );
  await waitFor(() => expect(accepted).toHaveBeenCalledWith(saved));
  expect(
    actions.acceptClientPhoneSuggestionAction,
  ).toHaveBeenCalledExactlyOnceWith({
    clientId,
    sourceId: given.sourceId,
    expectedVersion: 4,
  });
  expect(screen.queryByText(given.phone)).toBeNull();
});

it("says which number it would replace", async () => {
  show({ phone: "06 39 98 00 00" });
  await screen.findByRole("button", { name: "Remplacer sur la fiche" });
  expect(screen.getByText("06 39 98 00 00")).toBeTruthy();
});

it("ignores a number without touching the record", async () => {
  actions.dismissClientPhoneSuggestionAction.mockResolvedValue({
    ok: true,
    data: { dismissed: true },
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Ignorer" }));
  await screen.findByText("Ce numéro ne sera plus proposé.");
  expect(accepted).not.toHaveBeenCalled();
  expect(screen.queryByText(given.phone)).toBeNull();
});

it("reads the proposal again when it was answered elsewhere", async () => {
  actions.acceptClientPhoneSuggestionAction.mockResolvedValue({
    ok: false,
    error: { code: "phone_suggestion_stale", message: "stale" },
  });
  show();
  const button = await screen.findByRole("button", {
    name: "Ajouter à la fiche",
  });
  actions.getClientPhoneSuggestionAction.mockResolvedValue({
    ok: true,
    data: null,
  });
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByText(given.phone)).toBeNull());
  expect(accepted).not.toHaveBeenCalled();
});

it("shows nothing when there is nothing to propose", async () => {
  actions.getClientPhoneSuggestionAction.mockResolvedValue({
    ok: false,
    error: { code: "network", message: "offline" },
  });
  show();
  await waitFor(() =>
    expect(actions.getClientPhoneSuggestionAction).toHaveBeenCalled(),
  );
  expect(screen.queryByRole("button")).toBeNull();
});
