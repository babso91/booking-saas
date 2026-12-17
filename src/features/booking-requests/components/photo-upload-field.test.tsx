// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PhotoUploadField } from "./photo-upload-field";

afterEach(cleanup);

describe("PhotoUploadField", () => {
  it("accepts JPEG/PNG/WebP photos up to 4 and rejects unsupported formats", () => {
    const onFilesChange = vi.fn();
    const onBriefChange = vi.fn();

    render(
      <PhotoUploadField
        files={[]}
        onFilesChange={onFilesChange}
        brief=""
        onBriefChange={onBriefChange}
        promptText="Envoyez une photo de la zone à tatouer."
      />,
    );

    const input = screen.getByLabelText(
      /Photos d’inspiration/i,
    ) as HTMLInputElement;
    const validFile = new File(
      [new Uint8Array([0xff, 0xd8, 0xff])],
      "zone.jpg",
      {
        type: "image/jpeg",
      },
    );
    const invalidFile = new File(["<svg/>"], "bad.svg", {
      type: "image/svg+xml",
    });

    fireEvent.change(input, { target: { files: [validFile, invalidFile] } });

    expect(onFilesChange).toHaveBeenCalledWith([validFile]);
    expect(
      screen.getByText(/bad\.svg : format non pris en charge/i),
    ).toBeTruthy();
  });
});
