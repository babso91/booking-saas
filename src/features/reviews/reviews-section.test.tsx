// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ReviewsSection } from "./reviews-section";

const none = { count: 0, average: null, reviews: [] };
const title = () =>
  screen.queryByRole("heading", { name: "Avis des clientes" });

afterEach(() => window.history.replaceState(null, "", "/"));

it("without a review, nothing; a client who comes to leave the first one sees it (Higani 23)", () => {
  render(<ReviewsSection slug="mila" initial={none} />);
  expect(title()).toBeNull();
  act(() => {
    window.history.replaceState(null, "", "/#avis");
    window.dispatchEvent(new Event("hashchange"));
  });
  expect(title()).toBeTruthy();
});

it("with one, or unread (a retry), it shows", () => {
  const { unmount } = render(
    <ReviewsSection
      slug="mila"
      initial={{
        count: 1,
        average: 5,
        reviews: [{ stars: 5, comment: "", date: "2026-11-01" }],
      }}
    />,
  );
  expect(title()).toBeTruthy();
  unmount();
  render(<ReviewsSection slug="mila" initial={null} />);
  expect(title()).toBeTruthy();
});
