// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { router } from "../../../../tests/support/next-router";
import { LoginForm } from "./login-form";

const signInAction = vi.fn();
const requestPasswordResetAction = vi.fn();

vi.mock(
  "next/navigation",
  async () =>
    (await import("../../../../tests/support/next-router")).nextNavigationMock,
);
vi.mock("@/features/auth/actions/auth", () => ({
  signInAction: (input: unknown) => signInAction(input),
  requestPasswordResetAction: (input: unknown) =>
    requestPasswordResetAction(input),
}));

async function submit(email = "Mila@Studio.fr", password = "correct-horse") {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Mot de passe"), password);
  await user.click(screen.getByRole("button", { name: /se connecter/i }));
}

describe("LoginForm", () => {
  beforeEach(() => {
    signInAction.mockReset();
    router.replace.mockReset();
  });

  it.each(["/app", "/onboarding"] as const)(
    "sends a valid sign-in to the destination chosen by the server (%s)",
    async (next) => {
      signInAction.mockResolvedValue({ ok: true, data: { next } });
      render(<LoginForm />);
      await submit();

      expect(signInAction).toHaveBeenCalledWith({
        email: "mila@studio.fr",
        password: "correct-horse",
      });
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith(next));
    },
  );

  it("passes her invitation to the server with her sign-in", async () => {
    signInAction.mockResolvedValue({
      ok: true,
      data: { next: "/onboarding", invitation: "accepted" },
    });
    render(<LoginForm invitationToken="inv_abc" />);
    await submit();

    expect(signInAction).toHaveBeenCalledWith({
      email: "mila@studio.fr",
      password: "correct-horse",
      invitationToken: "inv_abc",
    });
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
    expect(
      screen
        .getByRole("link", { name: "Crée ton espace" })
        .getAttribute("href"),
    ).toBe("/signup?invitation=inv_abc");
  });

  it("renders invalid credentials calmly, without backend text", async () => {
    signInAction.mockResolvedValue({
      ok: false,
      error: {
        code: "invalid_credentials",
        message: "Email ou mot de passe incorrect.",
      },
    });
    render(<LoginForm />);
    await submit();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Identifiants incorrects",
    );
    expect(screen.queryByText("Email ou mot de passe incorrect.")).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("closes the page for a while after five wrong passwords, then opens it", async () => {
    signInAction.mockResolvedValue({
      ok: false,
      error: { code: "invalid_credentials", message: "x" },
    });
    render(<LoginForm />);
    await submit();
    const button = () => screen.getByRole("button", { name: /se connecter/i });
    for (let tries = 2; tries <= 5; tries += 1) {
      expect(screen.queryByText(/fais une pause/)).toBeNull();
      await userEvent.click(button());
      await waitFor(() => expect(signInAction).toHaveBeenCalledTimes(tries));
    }
    expect(await screen.findByText(/fais une pause/)).toBeTruthy();

    const later = Date.now() + 31_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    await waitFor(() =>
      expect(screen.queryByText(/fais une pause/)).toBeNull(),
    );
    clock.mockRestore();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
      "Mila@Studio.fr",
    );
  });

  it("shows the wait the server asks for, and lets her leave a long one", async () => {
    signInAction.mockResolvedValue({
      ok: false,
      error: { code: "rate_limited", message: "x", retryAfterSeconds: 125 },
    });
    render(<LoginForm />);
    await submit();
    expect(await screen.findByText("2 min 05")).toBeTruthy();

    await userEvent.click(screen.getByText("Revenir au formulaire"));
    expect(screen.queryByText(/fais une pause/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
      "Mila@Studio.fr",
    );
  });

  it.each([
    ["email_not_confirmed", "Email à confirmer"],
    ["rate_limited", "Un instant"],
    ["internal", "Petit contretemps"],
  ])("explains %s", async (code, title) => {
    signInAction.mockResolvedValue({
      ok: false,
      error: { code, message: "raw" },
    });
    render(<LoginForm />);
    await submit();
    expect(await screen.findByText(title)).toBeTruthy();
  });

  it("shows a network error with a retry when the request fails", async () => {
    signInAction.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<LoginForm />);
    await submit();

    expect(await screen.findByText("Connexion interrompue")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("sends a link for a forgotten password, never saying whether an account exists", async () => {
    requestPasswordResetAction.mockResolvedValue({
      ok: true,
      data: { status: "sent" },
    });
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.type(screen.getByLabelText("Email"), "Mila@Studio.fr");
    await user.click(screen.getByRole("button", { name: /oublié/ }));
    // Her address follows her.
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
      "Mila@Studio.fr",
    );
    await user.click(screen.getByRole("button", { name: "M’envoyer le lien" }));
    expect(requestPasswordResetAction).toHaveBeenCalledWith({
      email: "mila@studio.fr",
    });
    expect(await screen.findByText(/Si un compte existe pour/)).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: /Renvoyer dans/ })
        .disabled,
    ).toBe(true);

    await user.click(
      screen.getByRole("button", { name: "Revenir à la connexion" }),
    );
    expect(screen.getByRole("button", { name: /se connecter/i })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
      "Mila@Studio.fr",
    );
  });

  it("asks for a valid address before sending anything", async () => {
    requestPasswordResetAction.mockReset();
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: /oublié/ }));
    await user.click(screen.getByRole("button", { name: "M’envoyer le lien" }));
    expect(await screen.findByText("Indique ton email.")).toBeTruthy();
    expect(requestPasswordResetAction).not.toHaveBeenCalled();
  });

  it("validates locally before calling the server", async () => {
    render(<LoginForm />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /se connecter/i }));

    expect(await screen.findByText("Indique ton email.")).toBeTruthy();
    expect(signInAction).not.toHaveBeenCalled();
  });

  it("explains a failed confirmation link (/login?error=auth_callback_failed)", () => {
    render(<LoginForm callbackFailed />);
    expect(screen.getByText("Lien expiré ou déjà utilisé")).toBeTruthy();
  });
});
