// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ServicePhotoManager } from "./service-photo-manager";

describe("ServicePhotoManager", () => {
  it("renders services, primary badge and photo count", () => {
    render(
      <ServicePhotoManager
        services={[{ id: "s1", name: "Pose complète gel", active: true }]}
        initialPhotos={[
          {
            id: "p1",
            serviceId: "s1",
            mimeType: "image/webp",
            sizeBytes: 120_000,
            altText: "Pose nude brillante",
            position: 0,
            signedUrl: null,
            createdAt: "2026-12-15T00:00:00Z",
          },
          {
            id: "p2",
            serviceId: "s1",
            mimeType: "image/jpeg",
            sizeBytes: 98_000,
            altText: null,
            position: 1,
            signedUrl: null,
            createdAt: "2026-12-15T00:01:00Z",
          },
        ]}
      />,
    );

    expect(screen.getByText("Pose complète gel")).toBeTruthy();
    expect(screen.getByText("2/3 photos")).toBeTruthy();
    expect(screen.getByText("Principale")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mettre en 1re" })).toBeTruthy();
  });
});
