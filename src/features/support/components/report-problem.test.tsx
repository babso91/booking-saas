// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const action = vi.hoisted(() => vi.fn());
vi.mock("@/features/support/actions/report-problem", () => ({
  reportProblemAction: action,
}));

import { ReportProblem } from "./report-problem";

const open = () => {
  render(<ReportProblem where="Studio · Infos" />);
  fireEvent.click(
    screen.getByRole("button", { name: "Un souci ? Signaler un problème" }),
  );
};
const write = (value: string) =>
  fireEvent.change(screen.getByLabelText("Ce qui ne va pas"), {
    target: { value },
  });
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));

describe("« Signaler un problème » (point 213)", () => {
  beforeEach(() => action.mockReset());

  it("sends what she wrote, with where she is, and says it is sent", async () => {
    action.mockResolvedValue({ ok: true, data: { sent: true } });
    open();
    expect(
      (screen.getByRole("button", { name: "Envoyer" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    write("  La photo ne se charge pas  ");
    send();
    await screen.findByText(/Merci, c’est envoyé/);
    expect(action).toHaveBeenCalledWith({
      message: "La photo ne se charge pas",
      where: "Studio · Infos",
    });
  });

  it("refused, it says why and keeps what she wrote", async () => {
    action.mockResolvedValue({ ok: false, error: { code: "rate_limited" } });
    open();
    write("Rien ne s’enregistre");
    send();
    await screen.findByText("Un instant");
    expect(
      (screen.getByLabelText("Ce qui ne va pas") as HTMLTextAreaElement).value,
    ).toBe("Rien ne s’enregistre");
  });

  it("a field refused is said under it", async () => {
    action.mockResolvedValue({
      ok: false,
      error: {
        code: "validation_error",
        fieldErrors: { message: ["Écris au moins 3 caractères."] },
      },
    });
    open();
    write("abc");
    send();
    await waitFor(() =>
      expect(
        screen.getByLabelText("Ce qui ne va pas").getAttribute("aria-invalid"),
      ).toBe("true"),
    );
    expect(screen.getByText("Écris au moins 3 caractères.")).toBeTruthy();
  });
});
