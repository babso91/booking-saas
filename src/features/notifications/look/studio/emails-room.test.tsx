// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { EMAIL_LOOK } from "../fixture";
import { setEmailLookSchema } from "../schemas";
import { EmailsRoom } from "./emails-room";
import { makePictures } from "./pictures";

const { actions } = vi.hoisted(() => ({
  actions: {
    getEmailLookAction: vi.fn(),
    setEmailLookAction: vi.fn(),
    sendEmailImage: vi.fn(),
    emailImageUrl: (id: string) => `/api/email-images/${id}`,
  },
}));
// The drawing itself is looked at in a browser: jsdom has no canvas.
vi.mock("./live-carton", () => ({ createLiveCarton: () => null }));
vi.mock("./pictures", () => ({ makePictures: vi.fn() }));
vi.mock("./mail-frame", () => ({
  LIVE: "data:,carte",
  MailFrame: ({ html }: { html: string }) => (
    <output>
      {new DOMParser().parseFromString(html, "text/html").body.textContent}
    </output>
  ),
}));
vi.mock("./look-actions", () => ({ useEmailLookActions: () => actions }));
vi.mock("@/features/loyalty/client/loyalty-actions", () => ({
  useLoyaltyActions: () => loyalty,
}));
const loyalty = {
  getLoyaltyCardAction: async () => ({
    ok: true,
    data: { look: null, version: 0 },
  }),
  loyaltyLogoUrl: (id: string) => id,
};

HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
window.matchMedia ??= () =>
  ({ matches: true, addEventListener() {}, removeEventListener() {} }) as never;
HTMLCanvasElement.prototype.getContext = () => null;
// Nor faces: they never come, so the workshop never starts to draw.
Object.defineProperty(document, "fonts", {
  value: { load: () => new Promise(() => {}) },
});

const show = () =>
  render(
    <EmailsRoom
      business={{ id: "b1", name: "Garage du Canal", slug: "garage-du-canal" }}
      today="2027-03-10"
    />,
  );
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const lastSave = () =>
  setEmailLookSchema.parse(actions.setEmailLookAction.mock.lastCall![0]);

const picture = new Blob(["x"], { type: "image/png" });
const id = "4f4b1a52-8f0c-4a7e-9c55-0d6f4b7f0a11";
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(makePictures).mockResolvedValue({ motif: picture });
  actions.sendEmailImage.mockResolvedValue({ ok: true, data: { id } });
  actions.setEmailLookAction.mockImplementation(async ({ look }) => ({
    ok: true,
    data: { look, version: 8 },
  }));
});

it("starts from the base email, and saves hers with its pictures", async () => {
  actions.getEmailLookAction.mockResolvedValue({
    ok: true,
    data: { look: null, version: 0 },
  });
  show();
  await screen.findByText("Le modèle de base");
  await press("Personnaliser mes e-mails");
  await press("Papier");
  fireEvent.click(screen.getByRole("tab", { name: "Tes mots" }));
  const words = screen.getByRole("textbox", { name: /Ta phrase/ });
  fireEvent.change(words, { target: { value: "Passez par garage.fr" } });
  await press("Enregistrer");
  // Refused before a picture is made: a mail app would make it a link.
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Pas d’adresse web",
  );
  expect(makePictures).not.toHaveBeenCalled();
  fireEvent.change(words, { target: { value: "  Bonne route !  " } });
  await press("Enregistrer");
  await screen.findByText(/C’est enregistré/);
  expect(lastSave()).toMatchObject({
    expectedVersion: 0,
    look: {
      card: { matter: "papier", name: null, logo: null },
      phrases: { confirmation: "Bonne route !", reminder: null },
      images: { motif: id, cardGif: null },
    },
  });
});

it("keeps the pictures when only a phrase changes, and survives a conflict", async () => {
  const look = {
    ...EMAIL_LOOK,
    images: { ...EMAIL_LOOK.images, cardGif: id },
  };
  actions.getEmailLookAction.mockResolvedValue({
    ok: true,
    data: { look, version: 7 },
  });
  actions.setEmailLookAction.mockResolvedValueOnce({
    ok: false,
    error: { code: "version_conflict", message: "" },
  });
  show();
  await press("Modifier mes e-mails");
  fireEvent.click(await screen.findByRole("tab", { name: "Tes mots" }));
  await press("Phrase de base");
  actions.getEmailLookAction.mockResolvedValue({
    ok: true,
    data: { look, version: 9 },
  });
  await press("Enregistrer");
  await screen.findByText(/changés ailleurs/);
  await press("Enregistrer");
  await waitFor(() =>
    expect(lastSave()).toMatchObject({
      expectedVersion: 9,
      look: { phrases: { confirmation: null }, images: { cardGif: id } },
    }),
  );
  expect(makePictures).not.toHaveBeenCalled();
});

it("changes nothing when a picture does not leave", async () => {
  actions.getEmailLookAction.mockResolvedValue({
    ok: true,
    data: { look: null, version: 0 },
  });
  actions.sendEmailImage.mockResolvedValue({
    ok: false,
    error: { code: "network" },
  });
  show();
  await press("Personnaliser mes e-mails");
  await press("Enregistrer");
  await screen.findByText(/n’est pas partie/);
  expect(actions.setEmailLookAction).not.toHaveBeenCalled();
});
