// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { setRequireClientPhoneAction } from "../actions";
import { ClientPhoneEditor } from "./client-phone-editor";

vi.mock("../actions", () => ({ setRequireClientPhoneAction: vi.fn() }));
const save = vi.mocked(setRequireClientPhoneAction);
const toggle = () =>
  screen.getByRole<HTMLInputElement>("switch", { name: "Demander le numéro" });

beforeEach(() => {
  save.mockReset();
  render(<ClientPhoneEditor initial={false} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Téléphone à la réservation" }),
  );
});

it("asks for the number once the server saved it", async () => {
  save.mockResolvedValue({ ok: true, data: { required: true } });
  fireEvent.click(toggle());
  await screen.findByText("Le numéro est maintenant demandé en ligne.");
  expect(save).toHaveBeenCalledExactlyOnceWith({ required: true });
  expect(toggle().checked).toBe(true);
});

it("goes back when the server refuses", async () => {
  save.mockResolvedValue({
    ok: false,
    error: { code: "forbidden", message: "not shown" },
  });
  fireEvent.click(toggle());
  await screen.findByText(/Le réglage n’a pas pu être enregistré/);
  expect(toggle().checked).toBe(false);
});
