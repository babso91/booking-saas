// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderConfigOf } from "@/features/experience/engine/from-site";
import { sampleSite } from "@/features/experience/fixtures/sample-sites";
import { ClientTermProvider } from "@/features/experience/studio/wording";
import { CLIENTE } from "@/features/wording/model";

import { ShareSite } from "./share-site";

const config = renderConfigOf(sampleSite("mila"));
const url = `${window.location.origin}/b/studio-mila`;

function open(published = true, onClose = vi.fn()) {
  render(
    <ShareSite
      slug="studio-mila"
      config={config}
      published={published}
      fontClasses=""
      onClose={onClose}
    />,
  );
  return onClose;
}

function clipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.matchMedia = vi.fn().mockReturnValue({ matches: true });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("« Partager mon site » (Higani 179)", () => {
  it("copies her address; refused, it is selected for her", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    clipboard(write);
    open();
    const copy = screen.getByRole("button", { name: "Copier le lien" });
    fireEvent.click(copy);
    expect(await screen.findByText("Lien copié")).toBeTruthy();
    expect(write).toHaveBeenCalledWith(url);

    write.mockRejectedValue(new Error("denied"));
    fireEvent.click(copy);
    expect(
      await screen.findByText("Adresse sélectionnée : copie-la"),
    ).toBeTruthy();
  });

  it("sends her own words by each app", () => {
    open();
    fireEvent.change(screen.getByLabelText(/Ton message/), {
      target: { value: "À bientôt & merci" },
    });
    const whatsapp = screen.getByRole("link", { name: /WhatsApp/ });
    expect(
      new URL(whatsapp.getAttribute("href")!).searchParams.get("text"),
    ).toBe(`À bientôt & merci\n${url}`);
    for (const name of [/SMS/, /E-mail/, /Facebook/])
      expect(screen.getByRole("link", { name })).toBeTruthy();
  });

  it("says where the link goes on Instagram, on demand", () => {
    open();
    const instagram = screen.getByRole("button", { name: /Instagram/ });
    expect(instagram.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(instagram);
    expect(instagram.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Ajouter un lien externe/)).toBeTruthy();
  });

  it("opens the phone's own sharing when there is one; a change of mind says nothing", async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("", "AbortError"))
      .mockRejectedValueOnce(new Error("broken"));
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share,
    });
    open();
    const button = screen.getByRole("button", { name: "Autres applications" });
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toBe("");
    fireEvent.click(button);
    expect(await screen.findByText(/n’a pas pu s’ouvrir/)).toBeTruthy();
  });

  it("without it, no button; not published, it says what the link shows", () => {
    open(false);
    expect(
      screen.queryByRole("button", { name: "Autres applications" }),
    ).toBeNull();
    expect(screen.getByText(/pas encore publié/)).toBeTruthy();
  });

  it("names her clients as she chose: « clientes » or « clients »", () => {
    open();
    expect(screen.getByText(/Tes clients arrivent/)).toBeTruthy();
    render(
      <ClientTermProvider term={CLIENTE}>
        <ShareSite
          slug="studio-mila"
          config={config}
          published
          fontClasses=""
          onClose={vi.fn()}
        />
      </ClientTermProvider>,
    );
    expect(screen.getByText(/Tes clientes arrivent/)).toBeTruthy();
  });

  it("closes by its button and by Escape", () => {
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { cancelable: true }),
    );
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("downloads her permanent QR code, never one on her changeable address (point 30)", async () => {
    open();
    expect(
      screen.queryByRole("button", { name: /Télécharger le QR code/ }),
    ).toBeNull();

    const fillRect = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect,
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(new Blob(["png"], { type: "image/png" })),
    );
    URL.createObjectURL = vi.fn().mockReturnValue("blob:qr");
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    render(
      <ShareSite
        slug="studio-mila"
        config={config}
        published
        publicCode="ABCDEFGHJK"
        fontClasses=""
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Télécharger le QR code/ }),
    );
    expect(await screen.findByText("QR code téléchargé")).toBeTruthy();
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      "qr-code-studio-mila.png",
    );
    // White paper, then its dark modules.
    expect(fillRect.mock.calls.length).toBeGreaterThan(1);
    vi.restoreAllMocks();
  });
});
