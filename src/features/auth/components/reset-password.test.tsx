// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { router } from "../../../../tests/support/next-router";
import { ResetPassword } from "./reset-password";

vi.mock(
  "next/navigation",
  async () =>
    (await import("../../../../tests/support/next-router")).nextNavigationMock,
);

const action = vi.fn();
const PASSWORD = "a-brand-new-password";

async function choose() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Nouveau mot de passe"), PASSWORD);
  await user.click(screen.getByRole("button", { name: /Enregistrer/ }));
}

describe("ResetPassword", () => {
  beforeEach(() => {
    action.mockReset();
    router.replace.mockReset();
    window.history.replaceState(null, "", "/nouveau-mot-de-passe");
  });

  it("takes the token out of the address, spends it only with her password, and again on a retry", async () => {
    window.location.hash = "token_hash=abc123";
    action.mockResolvedValueOnce({
      ok: false,
      error: { code: "session_revocation_failed", message: "x" },
    });
    action.mockResolvedValueOnce({ ok: true, data: { next: "/app" } });
    render(<ResetPassword proven={false} action={action} />);

    expect(window.location.hash).toBe("");
    expect(action).not.toHaveBeenCalled();
    await choose();
    expect(await screen.findByRole("alert")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Enregistrer/ }));
    expect(action.mock.calls).toEqual([
      [{ password: PASSWORD, tokenHash: "abc123" }],
      [{ password: PASSWORD, tokenHash: "abc123" }],
    ]);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app"));
  });

  it("needs no token when the link opened her session", async () => {
    action.mockResolvedValue({ ok: true, data: { next: "/onboarding" } });
    render(<ResetPassword proven action={action} />);
    await choose();
    expect(action).toHaveBeenCalledWith({ password: PASSWORD });
  });

  it("offers a new link when this one is no good", async () => {
    const { unmount } = render(
      <ResetPassword proven={false} action={action} />,
    );
    const another = () =>
      screen
        .getByRole("link", { name: "Recevoir un nouveau lien" })
        .getAttribute("href");
    expect(another()).toBe("/login?oubli=1");
    unmount();

    action.mockResolvedValue({
      ok: false,
      error: { code: "reset_link_invalid", message: "x" },
    });
    render(<ResetPassword proven action={action} />);
    await choose();
    await waitFor(() => expect(another()).toBe("/login?oubli=1"));
  });
});
