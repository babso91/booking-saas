// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { setReminderChannelAction } from "../actions";
import { ReminderSettingsEditor } from "./reminder-settings-editor";

vi.mock("../actions", () => ({ setReminderChannelAction: vi.fn() }));
const save = vi.mocked(setReminderChannelAction);
const businessId = "11111111-1111-4111-8111-111111111111";
const channel = (name: string) =>
  screen.getByRole<HTMLInputElement>("switch", { name });

beforeEach(() => {
  save.mockReset();
  render(
    <ReminderSettingsEditor
      businessId={businessId}
      initial={{ email: true, sms: true }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Rappels automatiques" }));
});

it("switches one channel and shows what the server saved", async () => {
  save.mockResolvedValue({
    ok: true,
    data: { emailRemindersEnabled: true, smsRemindersEnabled: false },
  });
  fireEvent.click(channel("Rappel par SMS"));
  await screen.findByText("Rappels par SMS coupés.");
  expect(save).toHaveBeenCalledExactlyOnceWith({
    businessId,
    channel: "sms",
    enabled: false,
  });
  expect(channel("Rappel par SMS").checked).toBe(false);
  expect(channel("Rappel par e-mail").checked).toBe(true);
});

it("goes back and never claims success when the server refuses", async () => {
  save.mockResolvedValue({
    ok: false,
    error: { code: "forbidden", message: "not shown" },
  });
  fireEvent.click(channel("Rappel par e-mail"));
  await screen.findByText(/Le réglage n’a pas pu être enregistré/);
  expect(channel("Rappel par e-mail").checked).toBe(true);
  expect(screen.queryByText(/Rappels par e-mail/)).toBeNull();
});
