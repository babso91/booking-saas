// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useEmailLookActions } from "./look-actions";

vi.mock("../actions", () => ({
  getEmailLookAction: vi.fn(),
  setEmailLookAction: vi.fn(),
}));

it("shows a picture just sent from here, any other from its address", async () => {
  URL.createObjectURL = () => "blob:sent";
  vi.stubGlobal("fetch", async () => Response.json({ data: { id: "new" } }));
  const { current } = renderHook(useEmailLookActions).result;
  await current.sendEmailImage("cardGif", new Blob(["GIF89a"]));
  expect(current.emailImageUrl("new")).toBe("blob:sent");
  expect(current.emailImageUrl("older")).toBe("/api/email-images/older");
});
