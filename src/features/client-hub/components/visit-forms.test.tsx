// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { starts } from "@/features/client-forms/starts";
import type { ClientFormDto } from "@/features/client-forms/types";

import { B1, business, fail, fakeApi, ok, profile } from "../testing/fake-api";
import { HubRoot } from "./hub-shell";
import { VisitForms } from "./visit-forms";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const { draft } = starts.find(({ trade }) => trade === "Dépannage")!;
const form: ClientFormDto = {
  appointmentId: "a1",
  assignmentId: "f1",
  templateVersionId: "v1",
  title: draft.title,
  businessName: "Studio Mila",
  intro: draft.intro,
  status: "assigned",
  expiresAt: null,
  canSubmit: true,
  review: "professional",
  fields: draft.fields,
  receipt: null,
};
const receipt = ok({
  receiptId: "r1",
  status: "submitted",
  submittedAt: "2026-12-24T10:00:00Z",
});
let api: ReturnType<typeof fakeApi>;
let list: ClientFormDto[];

beforeEach(() => {
  list = [form];
  api = fakeApi()
    .on(
      "GET",
      /\/me$/,
      ok(profile("camille@exemple.fr", [business(B1, "Studio Mila")])),
    )
    .servedFor(() => "account:camille@exemple.fr")
    .on("GET", new RegExp(`${B1}/forms$`), () => ok(list))
    .install();
});

const open = () =>
  render(
    <HubRoot>
      <VisitForms businessId={B1} appointmentId="a1" />
    </HubRoot>,
  );
const start = async () => {
  open();
  fireEvent.click(
    await screen.findByRole("button", { name: "Répondre aux 4 questions" }),
  );
};
const send = () =>
  fireEvent.click(screen.getByRole("button", { name: "Envoyer mes réponses" }));
const fill = () => {
  fireEvent.change(screen.getByLabelText(/Que se passe-t-il/), {
    target: { value: "Une fuite sous l’évier" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "Non" }));
  fireEvent.click(screen.getByRole("checkbox"));
};
const sent = () => api.to(/\/submission$/, "POST");

describe("answering before a visit", () => {
  it("asks for what is missing, then sends the very sentence that was agreed to", async () => {
    api.on("POST", /\/forms\/f1\/submission$/, receipt);
    await start();
    send();
    expect(screen.getAllByText(/^Merci de/)).toHaveLength(3);
    expect(sent()).toHaveLength(0);
    fill();
    send();
    expect(await screen.findByText(/Studio Mila a vos réponses/)).toBeTruthy();
    expect(sent()[0]!.body).toMatchObject({
      templateVersionId: "v1",
      answers: [
        { fieldId: "souci", value: "Une fuite sous l’évier" },
        { fieldId: "coupe", value: false },
        {
          fieldId: "accord",
          value: true,
          attestedText: draft.fields.at(-1)!.attestationText,
        },
      ],
    });
  });

  it("lost on the way: the answers stay and leave again as the same request", async () => {
    let calls = 0;
    api.on("POST", /\/submission$/, () =>
      ++calls === 1 ? "network" : receipt,
    );
    await start();
    fill();
    send();
    expect(
      await screen.findByText("Vos réponses ne sont pas parties"),
    ).toBeTruthy();
    send();
    expect(await screen.findByText(/a vos réponses/)).toBeTruthy();
    expect(sent()).toHaveLength(2);
    expect(sent()[1]!.body).toEqual(sent()[0]!.body);
  });

  it("withdrawn meanwhile: it is read again and leaves", async () => {
    api.on("POST", /\/submission$/, () => {
      list = [{ ...form, status: "revoked", canSubmit: false }];
      return fail("form_revoked", 409);
    });
    await start();
    fill();
    send();
    await waitFor(() =>
      expect(screen.queryByText("Avant l’intervention")).toBeNull(),
    );
  });

  it("shows only this visit's, and an answered one without its questions", async () => {
    list = [
      { ...form, assignmentId: "f2", appointmentId: "a2", title: "Autre" },
      {
        ...form,
        status: "submitted",
        canSubmit: false,
        receipt: { receiptId: "r1", submittedAt: "2026-12-24T10:00:00Z" },
      },
    ];
    open();
    expect(await screen.findByText(/a vos réponses/)).toBeTruthy();
    expect(screen.queryByText("Autre")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
