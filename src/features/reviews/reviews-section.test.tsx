// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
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

it("with one, or unreadable (said, with a retry), it shows", () => {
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
  // A failed read is said as such, never as « no review ».
  render(<ReviewsSection slug="mila" initial={null} />);
  expect(title()).toBeTruthy();
  expect(screen.getByText("Les avis n’ont pas pu être chargés.")).toBeTruthy();
  expect(screen.queryByText("Aucun avis pour le moment.")).toBeNull();
});

it("folded as she chose: her first three, the others unfolded in place, « Replier » at hand (Higani 21)", () => {
  const reviews = Array.from({ length: 8 }, (_, at) => ({
    stars: 5,
    comment: `Avis ${at + 1}`,
    date: "2026-11-01",
  }));
  render(
    <ReviewsSection
      slug="mila"
      readOnly
      folded
      initial={{ count: 8, average: 5, reviews }}
    />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Voir les 8 avis" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(8);
  fireEvent.click(screen.getByRole("button", { name: /Replier les avis/ }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});
