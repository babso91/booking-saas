// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { giveFeedbackAction } from "@/features/platform-billing/actions";

import { Farewell } from "./farewell";
import { LeavingQuestion } from "./feedback";
import { TrialFeedback } from "./trial-feedback";

vi.mock("@/features/platform-billing/actions", () => ({
  giveFeedbackAction: vi.fn(async () => ({ ok: true, data: null })),
}));
window.scrollTo = vi.fn() as never;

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
    answer: "price",
    note: "Trop pour moi",
  });
});

it("asks why only right after she stopped it here, and what was missing", async () => {
  const later = render(<LeavingQuestion stopping />);
  expect(screen.queryByRole("heading")).toBeNull();
  later.unmount();

  const page = render(<LeavingQuestion stopping={false} />);
  expect(screen.queryByRole("heading")).toBeNull();
  page.rerender(<LeavingQuestion stopping />);
  fireEvent.click(
    screen.getByRole("radio", { name: "Il me manque quelque chose" }),
  );
  expect(screen.getByLabelText(/Il te manque quoi/)).toBeTruthy();
  fireEvent.click(button("Envoyer"));
  await screen.findByRole("heading", { name: /On sèche nos larmes/ });
  expect(giveFeedbackAction).toHaveBeenCalledWith({
    kind: "leaving",
    answer: "missing",
    note: undefined,
  });
});

it("the trial: one question at a time, starting with what went wrong", async () => {
  const send = vi.fn(async () => true);
  render(<TrialFeedback send={send} />);
  fireEvent.click(button("Pas trop"));
  expect(screen.getByRole("heading").textContent).toContain("pas marché");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Lent" } });
  fireEvent.click(button("Suivant"));
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("");
  fireEvent.click(button("Envoyer"));
  await screen.findByRole("heading", { name: /ça compte/ });
  expect(send).toHaveBeenCalledWith({
    answer: "disliked",
    liked: undefined,
    disliked: "Lent",
  });
});

it("the trial: « pas maintenant » leaves at once and says it", () => {
  const send = vi.fn(async () => true);
  render(<TrialFeedback send={send} />);
  fireEvent.click(button("Pas maintenant"));
  expect(screen.queryByRole("heading")).toBeNull();
  expect(send).toHaveBeenCalledWith({});
});
