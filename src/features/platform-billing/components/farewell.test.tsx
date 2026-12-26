// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { Farewell } from "./farewell";

const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });

it("can be skipped at once, with nothing sent", () => {
  const send = vi.fn();
  const skip = vi.fn();
  render(<Farewell send={send} onSkip={skip} />);
  expect(button("Envoyer").disabled).toBe(true);
  fireEvent.click(button("Passer"));
  expect(skip).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});

it("keeps her words when the answer did not leave, then thanks her", async () => {
  const send = vi.fn().mockRejectedValueOnce(new Error("lost"));
  send.mockResolvedValueOnce(true);
  render(<Farewell send={send} onSkip={() => {}} />);
  fireEvent.click(screen.getByRole("radio", { name: "C’est trop cher" }));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "  Trop pour moi  " },
  });
  fireEvent.click(button("Envoyer"));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "ça ne change rien",
  );
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe(
    "  Trop pour moi  ",
  );
  fireEvent.click(button("Envoyer"));
  expect(
    await screen.findByRole("heading", { name: /On sèche nos larmes/ }),
  ).toBeTruthy();
  expect(send).toHaveBeenLastCalledWith({
    reason: "price",
    note: "Trop pour moi",
  });
});
