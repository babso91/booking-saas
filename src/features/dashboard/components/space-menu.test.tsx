// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SpaceMenu } from "./space-menu";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/app/money",
}));

it("stays open, the tapped room lit, until that room is there", () => {
  const onClose = vi.fn();
  const menu = (current: "money" | "payments") => (
    <div onClickCapture={(event) => event.preventDefault()}>
      <SpaceMenu
        open
        onClose={onClose}
        business={{ name: "Studio Test", slug: "studio-test" }}
        current={current}
      />
    </div>
  );
  const { rerender } = render(menu("money"));
  const payments = screen.getByRole("link", { name: "Paiement en ligne" });
  fireEvent.click(payments);
  expect(onClose).not.toHaveBeenCalled();
  expect(payments.dataset.going).toBe("");
  rerender(menu("payments"));
  expect(onClose).toHaveBeenCalledOnce();
  expect(payments.dataset.going).toBeUndefined();
  // The room she is already in: nothing to wait for.
  fireEvent.click(payments);
  expect(onClose).toHaveBeenCalledTimes(2);
});
